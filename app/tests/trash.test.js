// 휴지통 남은 일수
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trashInfo } from '../js/trash.js';

test('삭제한 날부터 30일을 세요', () => {
  assert.equal(trashInfo('2026-12-22T03:00:00Z', '2026-12-24T03:00:00Z').text, '12월 22일 삭제 · 28일 남음');
  assert.equal(trashInfo('2026-12-24T03:00:00Z', '2026-12-24T04:00:00Z').left, 30);
});
test('날짜는 한국시간으로 봐요', () => {
  assert.match(trashInfo('2026-12-23T16:00:00Z', '2026-12-23T17:00:00Z').text, /^12월 24일 삭제 · 30일 남음/);
});
test('30일이 지나고 아직 안 지워졌으면 곧 지워진다고 알려요', () => {
  assert.match(trashInfo('2026-12-01T00:00:00Z', '2027-01-02T00:00:00Z').text, /곧 자동으로 지워져요/);
});
