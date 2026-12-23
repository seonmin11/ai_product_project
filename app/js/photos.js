// 고른 파일이 사진인지 확인해요. 사진이 아니면 목록에 넣지 않아요 (2026-12-23)
export const PHOTO_ONLY_MSG = '사진 파일(JPG, PNG, WebP)만 올릴 수 있어요.';

// HEIC(아이폰 사진)는 기기가 열 수 있으면 받아요. 서버에는 항상 JPEG로 바꿔서 보내요 (js/recognize.js)
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

// 형식만 보고 판단. 형식 정보가 비어 있는 기기에서는 파일 이름의 확장자를 봐요
export function isPhotoType(file) {
  return file.type ? TYPES.includes(file.type.toLowerCase()) : EXT.test(file.name || '');
}

// 이름만 사진인 파일(예: 메모.txt → 메모.jpg)도 걸러지게 실제로 열어 봐요
async function canOpen(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (bmp) { bmp.close?.(); return true; }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((res) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = url; });
  } finally { URL.revokeObjectURL(url); }
}

// 사진만 골라서 순서대로 돌려줘요
export async function pickPhotos(files, open = canOpen) {
  const ok = await Promise.all(files.map(async (f) => isPhotoType(f) && await open(f)));
  return files.filter((_, i) => ok[i]);
}
