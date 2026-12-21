// 브라우저가 쓸 Supabase 공개 설정을 환경변수에서 읽어 돌려줘요.
// SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (공개 키만! sb_secret_ / service_role 키는 절대 넣지 마세요)
export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: '허용되지 않은 요청이에요' });
  const env = process.env;
  // 이름은 둘 다 받아요: SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY, 또는 이미 넣어 둔 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return res.status(200).json({ ok: false, error: 'Supabase 설정(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)이 없어요' });
  if (key.startsWith('sb_secret_') || /service_role/.test(safeRole(key))) {
    return res.status(200).json({ ok: false, error: '비밀 키가 들어가 있어요. 공개 키(sb_publishable_...)로 바꿔 주세요' });
  }
  res.setHeader('Cache-Control', 'no-store');
  // 웹 푸시 공개 키 (공개해도 되는 값). 비밀 키 VAPID_PRIVATE_KEY는 여기서 절대 보내지 않아요
  const vapidPublicKey = (env.VAPID_PUBLIC_KEY || '').trim() || null;
  return res.status(200).json({ ok: true, supabaseUrl: url, supabaseKey: key, vapidPublicKey });
}
// 예전 형식(JWT) 키라면 역할을 읽어 봐요
function safeRole(k) { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role || ''; } catch { return ''; } }
