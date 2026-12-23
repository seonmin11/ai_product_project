// 개봉 전·후 기간 참고 안내 문구
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shelfNote } from '../js/guide.js';

test('종류별 개봉 후 기간을 보여 줘요', () => {
  assert.match(shelfNote('클렌저'), /제조일로부터 36개월 · 개봉 후 12개월/);
  assert.match(shelfNote('마스카라'), /개봉 후 3개월/);
});

test("'기타'나 고르지 않은 종류에는 개봉 후 개월 수를 적지 않아요", () => {
  for (const c of ['기타', '', undefined]) assert.match(shelfNote(c), /개봉 후 기간은 용기 표시를 확인/);
});
