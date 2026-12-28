// 오늘의 자외선 지수 API: GET /api/uv?lat=37.6&lon=127.0  (좌표가 없으면 서울)
// 날씨 데이터는 Open-Meteo에서 받아요. 키는 필요 없고, 비상업용은 하루 1만 건까지 무료예요.
// 개인정보: 좌표는 소수 첫째 자리(약 10km)로 줄여서 쓰고, 저장하거나 로그에 남기지 않아요.
const SEOUL = { lat: 37.6, lon: 127.0 };
const RANGE = { lat: [-90, 90], lon: [-180, 180] }; // 전 세계 좌표를 받아요
const TIMEOUT_MS = 5000;

// 자외선지수 단계 (기상청 기준, 세계보건기구 구분과 같은 구간): 0~2 낮음, 3~5 보통, 6~7 높음, 8~10 매우높음, 11 이상 위험
export function uvLevel(uv) {
  if (uv >= 11) return '위험';
  if (uv >= 8) return '매우높음';
  if (uv >= 6) return '높음';
  if (uv >= 3) return '보통';
  return '낮음';
}

// 좌표를 검사해요. 둘 다 없으면 서울, 하나만 있거나 범위를 벗어나면 null
export function readPlace(params) {
  const lat = params.get('lat'), lon = params.get('lon');
  if (lat === null && lon === null) return { ...SEOUL, isDefault: true };
  const ok = (v, [min, max]) => !!v?.trim() && Number(v) >= min && Number(v) <= max;
  if (!ok(lat, RANGE.lat) || !ok(lon, RANGE.lon)) return null;
  return { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10, isDefault: false };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'GET만 허용돼요' });
  const place = readPlace(new URL(req.url, 'http://x').searchParams);
  if (!place) return res.status(400).json({ ok: false, error: '위도는 -90~90, 경도는 -180~180 사이 숫자로 보내 주세요' });

  const q = new URLSearchParams({ latitude: place.lat, longitude: place.lon, daily: 'uv_index_max', timezone: 'auto', forecast_days: 1 }); // auto: 그 지역 시간으로 '오늘'을 정해요
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`Open-Meteo 응답 ${r.status}`);
    const { daily } = await r.json();
    const max = daily?.uv_index_max?.[0];
    if (typeof max !== 'number' || !Number.isFinite(max)) throw new Error('자외선 값이 없어요');
    const uv = Math.round(max);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=1800'); // 같은 지역은 30분 동안 다시 묻지 않아요
    return res.status(200).json({ ok: true, date: daily.time?.[0] ?? null, uv, level: uvLevel(uv), isDefault: place.isDefault });
  } catch (e) {
    const timedOut = e.name === 'TimeoutError';
    console.error('[uv]', timedOut ? 'timeout' : e.message);
    return res.status(timedOut ? 504 : 502).json({ ok: false, error: '자외선 정보를 불러오지 못했어요' });
  }
}
