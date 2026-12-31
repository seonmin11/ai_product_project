// 화장대 관리 Agent의 실행: 사용자가 승인한 일만 하고, 저장된 결과를 다시 불러와 확인해요. AI는 쓰지 않아요.
import { computeExpiry, getDefaultPao } from './expiry.js';

// '새로 샀어요': 같은 제품 정보로 새 제품을 만들어요. opened: 개봉일, null이면 미개봉
// 이전 제품의 사용기한은 새 제품과 달라서 옮기지 않아요. 계산할 정보가 없으면 basis_state가 need_input이에요
export function sameProduct(p, opened, id) {
  const own = p.pao_months != null && p.pao_source !== 'default';
  const pao = own ? p.pao_months : getDefaultPao(p.category);
  const item = {
    id, brand: p.brand || null, product_name: p.product_name, category: p.category, obf_barcode: p.obf_barcode || null,
    expiry_date: null, expiry_precision: null, manual_expiry: null, opened_date: opened,
    pao_months: pao, pao_source: pao == null ? null : own ? p.pao_source || 'manual' : 'default',
    needs_check: [], notified_d7: false, notified_d0: false, created_at: new Date().toISOString(),
  };
  const r = computeExpiry(item);
  return { ...item, computed_expiry: r.date, basis: r.basis, basis_state: r.state };
}

// jobs: [{ id, item? }] item이 있으면 새로 등록한 뒤 이전 제품(id)을 버려요.
// db: { save(item), trash(ids), load() } 
// 결과: { state: { [id]: 'done' | 'half' | 'fail' | 'unsure' }, products: 확인한 목록 또는 null }
//  - half: 새 제품은 등록했지만 이전 제품이 그대로 있음, unsure: 실행했지만 결과를 확인하지 못함
export async function execute(jobs, db) {
  const saved = new Set(), sent = new Set();
  for (const j of jobs) {
    if (!j.item) continue;
    try { await db.save(j.item); saved.add(j.id); } catch { /* 등록하지 못하면 이전 제품도 그대로 둬요 */ }
  }
  const ids = jobs.filter((j) => !j.item || saved.has(j.id)).map((j) => j.id);
  if (ids.length) { try { await db.trash(ids); for (const id of ids) sent.add(id); } catch { /* 아래에서 실제 상태로 판단해요 */ } }
  let products = null;
  try { products = await db.load(); } catch { /* 확인 실패 */ }
  const now = products && new Set(products.map((p) => p.id));
  const state = {};
  for (const { id, item } of jobs) {
    if (!now) { state[id] = sent.has(id) ? 'unsure' : saved.has(id) ? 'half' : 'fail'; continue; }
    const gone = !now.has(id), added = !item || now.has(item.id);
    state[id] = gone && added ? 'done' : item && added ? 'half' : 'fail';
  }
  return { state, products };
}
