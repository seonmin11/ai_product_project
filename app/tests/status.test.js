// 곧 만료 표시는 30일 이내, 알림 날은 7일 전과 당일 (선민 2026-12-29)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusOf } from '../js/expiry.js';
import { isDueDay } from '../js/notify.js';

test('30일 이내면 곧 만료', () => {
  const t = '2026-12-01';
  assert.deepEqual(['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'].map((d) => statusOf(d, t).status), ['expired', 'soon', 'soon', 'ok']);
});
test('알림 날은 그대로예요', () => {
  const due = (d) => isDueDay({ computed_expiry: d }, '2026-12-01');
  assert.deepEqual(['2026-12-01', '2026-12-08', '2026-12-31'].map(due), [true, true, false]);
});
