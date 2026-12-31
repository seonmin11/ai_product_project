// 홈 화면의 "오늘의 자외선 + 내 선크림" 안내
// 서버(api/uv.js)에서 자외선 지수를 받고, 이미 불러온 내 제품에서 선크림을 골라 한 문장으로 보여 줘요.
import { fullName } from './brands.js';
import { daysBetween } from './expiry.js';
import { tr, T } from './i18n.js';

const FRESH_MS = 30 * 60 * 1000; // 30분 안에는 다시 불러오지 않아요
let data = null, loadedAt = 0, pending = null;
let myPlace = null; // 앱을 여는 동안만 기억해요 (저장하지 않음)

// 안내할 선크림: 아직 쓸 수 있는 것 중 만료일이 가장 가까운 것 → 만료일을 모르는 것 → 만료된 것
export function pickSunscreen(products, today) {
  const list = products.filter((p) => p.category === '선크림');
  const usable = list.filter((p) => p.computed_expiry && p.computed_expiry >= today).sort((a, b) => a.computed_expiry.localeCompare(b.computed_expiry));
  return usable[0] || list.find((p) => !p.computed_expiry) || list[0] || null;
}

export function sunscreenText(products, today) {
  const p = pickSunscreen(products, today);
  if (!p) return tr('등록한 선크림이 없어요. 쓰는 선크림을 등록해 보세요');
  const name = fullName(p);
  if (!p.computed_expiry) return T`${name}: 아직 만료일을 계산하지 못했어요`;
  const days = daysBetween(today, p.computed_expiry);
  if (days < 0) return T`${name}: 만료됐어요. 새 선크림을 준비해 주세요`;
  if (days === 0) return T`${name}: 오늘까지 쓸 수 있어요`;
  return T`${name}: ${days}일 뒤 만료돼요`;
}

// 한 줄 요약에 붙이는 짧은 안내
export function sunscreenShort(products, today) {
  const p = pickSunscreen(products, today);
  if (!p) return '';
  const name = fullName(p);
  if (!p.computed_expiry) return name;
  const days = daysBetween(today, p.computed_expiry);
  return `${name} ${days < 0 ? tr('만료') : days ? 'D-' + days : 'D-day'}`;
}

async function load(place = myPlace) {
  const q = place ? `?lat=${place.lat}&lon=${place.lon}` : '';
  const r = await fetch('/api/uv' + q, { signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error('uv');
  data = j; loadedAt = Date.now();
}

// 카드를 그려요. 자외선을 못 불러오면 카드만 숨기고 제품 목록은 그대로 둬요
export async function renderUv(getState) {
  const $ = (id) => document.getElementById(id);
  if (!data || Date.now() - loadedAt > FRESH_MS) {
    try { await (pending ??= load().finally(() => { pending = null; })); } catch { data = null; }
  }
  $('uvCard').hidden = !data;
  if (!data) return;
  const { products, today, loggedIn } = getState();
  $('uvNow').textContent = [T`오늘 자외선 ${tr(data.level)} ${data.uv}`, loggedIn ? sunscreenShort(products, today) : ''].filter(Boolean).join(' · ');
  $('uvPlace').textContent = data.isDefault ? tr('서울 기준') : tr('내 위치 기준');
  $('uvMine').textContent = loggedIn ? sunscreenText(products, today) : '';
  $('uvMine').hidden = !loggedIn;
  $('uvLocate').hidden = !data.isDefault || !('geolocation' in navigator);
}

// "내 위치로 보기": 누를 때만 위치를 물어봐요. 약 10km 단위로 줄여서 보내고 저장하지 않아요
export async function useMyPlace(getState) {
  const btn = document.getElementById('uvLocate'), msg = document.getElementById('uvMsg');
  btn.disabled = true; msg.hidden = true;
  try {
    const { coords } = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000, maximumAge: 600000 }));
    const place = { lat: coords.latitude.toFixed(1), lon: coords.longitude.toFixed(1) };
    await load(place);
    myPlace = place;
    await renderUv(getState);
  } catch {
    msg.textContent = tr('내 위치의 자외선을 불러오지 못해 서울 기준으로 보여 드려요');
    msg.hidden = false;
  } finally { btn.disabled = false; }
}
