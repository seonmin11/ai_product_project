// 제품을 Supabase(products 테이블)에 저장하고 불러와요.
// 행 단위 보안(RLS) 덕분에 로그인한 사람(또는 둘러보기 사용자)은 자기 제품만 읽고 쓸 수 있어요.
// 앱 안의 모양(category 이름, 한글 basis 문장)과 DB 모양(category_id, basis 코드)을 여기서 서로 바꿔요.
import { supabase } from './supabase.js';
import { computeExpiry, setDefaultPao } from './expiry.js';
import { logApiError } from './logger.js';
import { tr, T } from './i18n.js';

// 로그에는 오류 분류만 남기고, 화면에 보여 줄 문구는 그대로 돌려줘요
const fail = (source, msg, error) => { logApiError(source, error); return new Error(tr(msg) + error.message); };

const COLS = 'id, brand, product_name, category_id, expiry_date, expiry_precision, pao_months, pao_source, opened_date, manual_expiry, computed_expiry, basis, needs_check, notified_d7, notified_d0, created_at, obf_barcode';

// ---- 카테고리 이름 ↔ ID, 카테고리 기본 PAO ----
// 기본 PAO의 기준값은 DB categories.default_pao_months 한 곳이에요. 불러오면 expiry.js에 넘겨요.
let catById = null, catByName = null;
async function categories() {
  if (catById) return;
  const { data, error } = await supabase.from('categories').select('id, name, default_pao_months');
  if (error) throw fail('db_load', '카테고리를 불러오지 못했어요: ', error);
  catById = new Map(data.map((c) => [c.id, c.name]));
  catByName = new Map(data.map((c) => [c.name, c.id]));
  setDefaultPao(Object.fromEntries(data.map((c) => [c.name, c.default_pao_months])));
}

// ---- basis(만료일 근거) 한글 문장 → DB 코드 ----
// DB 허용값: printed_expiry, printed_pao, category_pao, manual, pending
export function basisCode(item) {
  if (item.basis_state !== 'ok') return 'pending';
  const b = String(item.basis || '');
  if (b.startsWith('용기 사용기한')) return 'printed_expiry';
  if (b === '직접 입력한 만료일') return 'manual';
  if (b.includes('기본값') || item.pao_source === 'default') return 'category_pao';
  return 'printed_pao';
}

// 앱 → DB
export function toRow(item, catId) {
  return {
    id: item.id,
    brand: item.brand || null,
    product_name: item.product_name || null,
    category_id: catId,
    expiry_date: item.expiry_date || null,
    expiry_precision: item.expiry_date ? (item.expiry_precision || 'day') : null,
    pao_months: item.pao_months ?? null,
    pao_source: item.pao_months == null ? null : (item.pao_source || 'manual'),
    opened_date: item.opened_date || null,
    manual_expiry: item.manual_expiry || null,
    computed_expiry: item.computed_expiry || null,
    basis: basisCode(item),
    needs_check: item.needs_check || [],
    notified_d7: !!item.notified_d7,
    notified_d0: !!item.notified_d0,
    created_at: item.created_at,
    obf_barcode: item.obf_barcode || null, // 둘러보기에서 고른 제품
  };
}

// DB → 앱 (만료일 근거 문장은 같은 규칙으로 다시 계산해요)
export function fromRow(row, catName) {
  const p = {
    id: row.id,
    brand: row.brand || null,
    product_name: row.product_name,
    category: catName || '기타',
    expiry_date: row.expiry_date,
    expiry_precision: row.expiry_precision,
    pao_months: row.pao_months,
    pao_source: row.pao_source,
    opened_date: row.opened_date,
    manual_expiry: row.manual_expiry,
    needs_check: row.needs_check || [],
    notified_d7: row.notified_d7,
    notified_d0: row.notified_d0,
    created_at: row.created_at,
    obf_barcode: row.obf_barcode,
  };
  const r = computeExpiry(p);
  return { ...p, computed_expiry: r.date, basis: r.basis, basis_state: r.state };
}

// ---- 읽기·쓰기 ----
export async function loadProducts() {
  // 서버까지 오가는 시간이 길어서 두 요청을 동시에 보내요. 만료일 계산에 카테고리 기본 PAO가 필요해서 둘 다 받은 뒤에 바꿔요
  const [{ data, error }] = await Promise.all([
    supabase.from('products').select(COLS).eq('status', 'active').order('created_at'),
    categories(),
  ]);
  if (error) throw fail('db_load', '제품 목록을 불러오지 못했어요: ', error);
  return data.map((r) => fromRow(r, catById.get(r.category_id)));
}

// 둘러보기에서 고른 제품의 사진 주소와 브랜드의 한글·영어 이름. 사진은 없어도 되는 정보라 실패하면 빈 목록을 돌려줘요
export async function loadPhotos(codes) {
  try {
    const { data, error } = await supabase.from('obf_products').select('barcode, image_url, brand_ko, brand_en').in('barcode', codes);
    return error ? [] : data;
  } catch { return []; }
}

// keepNotified: 만료일이 그대로인 수정이면 푸시 기록(notified_*)은 DB 값을 그대로 둬요.
//               서버가 방금 남긴 기록을 옛 값으로 덮어쓰면 같은 푸시가 두 번 갈 수 있어요
export async function saveProducts(items, { keepNotified = false } = {}) {
  if (!items.length) return;
  await categories();
  const rows = items.map((it) => {
    const id = catByName.get(it.category) ?? catByName.get('기타');
    if (id == null) throw new Error(T`'${it.category}' 카테고리가 DB에 없어요`);
    const row = toRow(it, id);
    if (keepNotified) { delete row.notified_d7; delete row.notified_d0; }
    return row;
  });
  const { error } = await supabase.from('products').upsert(rows, { onConflict: 'id' });
  if (error) throw fail('db_save', '저장하지 못했어요: ', error);
}
export const saveProduct = (item, opts) => saveProducts([item], opts);

// ---- 휴지통: 지우지 않고 상태만 '버림(discarded)'으로 바꿔요. 삭제한 날짜는 DB가 적어요 (db/trash.sql) ----
export async function trashProducts(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('products').update({ status: 'discarded' }).in('id', ids);
  if (error) throw fail('db_delete', '휴지통으로 옮기지 못했어요: ', error);
}
export async function restoreProducts(ids) {
  await categories();
  const { data, error } = await supabase.from('products').update({ status: 'active' }).in('id', ids).select(COLS);
  if (error) throw fail('db_save', '되돌리지 못했어요: ', error);
  return data.map((r) => fromRow(r, catById.get(r.category_id)));
}
export async function loadTrash() {
  await categories();
  const { data, error } = await supabase.from('products').select(COLS + ', discarded_at').eq('status', 'discarded').order('discarded_at', { ascending: false });
  if (error) throw fail('db_load', '휴지통을 불러오지 못했어요: ', error);
  return data.map((r) => ({ ...fromRow(r, catById.get(r.category_id)), discarded_at: r.discarded_at }));
}
// 완전히 삭제: 휴지통에 있는 제품만 지울 수 있어요. ids: 화면에 보이는 휴지통 제품
export async function purgeProducts(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('products').delete().eq('status', 'discarded').in('id', ids);
  if (error) throw fail('db_delete', '지우지 못했어요: ', error);
}
