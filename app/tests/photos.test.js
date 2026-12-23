// 사진이 아닌 파일은 고르는 즉시 빼요 (2026-12-23)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPhotoType, pickPhotos } from '../js/photos.js';

const f = (name, type) => ({ name, type });

test('사진 형식만 받아요', () => {
  for (const x of [f('a.jpg', 'image/jpeg'), f('a.png', 'image/png'), f('a.webp', 'image/webp'), f('a.heic', 'image/heic'), f('A.JPG', '')]) assert.equal(isPhotoType(x), true, x.name);
  for (const x of [f('a.pdf', 'application/pdf'), f('a.txt', 'text/plain'), f('a.mp4', 'video/mp4'), f('a.gif', 'image/gif'), f('a.svg', 'image/svg+xml'), f('a.pdf', ''), f('a', '')]) assert.equal(isPhotoType(x), false, x.name);
});
test('사진이 아니거나 열 수 없는 파일만 빼고 순서를 지켜요', async () => {
  const files = [f('1.jpg', 'image/jpeg'), f('2.pdf', 'application/pdf'), f('깨짐.jpg', 'image/jpeg'), f('3.png', 'image/png')];
  const got = await pickPhotos(files, async (x) => x.name !== '깨짐.jpg');
  assert.deepEqual(got.map((x) => x.name), ['1.jpg', '3.png']);
});
