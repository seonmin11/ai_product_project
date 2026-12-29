// 휴대폰의 뒤로 가기: 앱 안에서 이전 화면으로 돌아가는지 (2026-12-29)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNav } from '../js/nav.js';

// 브라우저 기록 흉내: 이동은 나중에 끝나고 popstate로 알려 줘요
function setup(start = null) {
  const list = [start]; let i = 0, nav;
  const hist = {
    get state() { return list[i]; },
    pushState(s) { list.length = i + 1; list.push(s); i++; },
    go(n) { setTimeout(() => { if (list[i + n] !== undefined) { i += n; nav.popstate(); } }); },
  };
  const seen = { ask: false, asked: 0 };
  nav = createNav({ hist, roots: ['items', 'browse'], wait: 30, onBack: () => { if (seen.ask) { seen.asked++; return false; } nav.back(); } });
  const tick = () => new Promise((r) => setTimeout(r, 10));
  return { nav, hist, seen, at: () => i, back: async () => { hist.go(-1); await tick(); }, tick };
}

test('뒤로 가기로 한 화면씩 돌아가요', async () => {
  const s = setup();
  s.nav.reset('items'); s.nav.to('capture'); s.nav.to('edit');
  assert.equal(s.at(), 2);
  await s.back(); assert.equal(s.nav.top(), 'capture');
  await s.back(); assert.equal(s.nav.top(), 'items');
  assert.equal(s.at(), 0);
});
test('안내문을 띄운 동안에는 화면이 그대로예요', async () => {
  const s = setup();
  s.nav.reset('items'); s.nav.to('edit'); s.seen.ask = true;
  await s.back(); await s.back();
  assert.deepEqual([s.nav.top(), s.at(), s.seen.asked], ['edit', 1, 2]);
});
test('저장하고 목록으로 가면 지난 등록 화면은 기록에서 빠져요', async () => {
  const s = setup();
  s.nav.reset('items'); s.nav.to('capture'); s.nav.to('edit'); s.nav.to('items');
  await s.tick(); assert.equal(s.at(), 0);
  s.hist.go(1); await s.tick(); await s.tick(); // 앞으로 가기
  assert.deepEqual([s.nav.top(), s.at()], ['items', 0]);
});
test('기록을 옮기는 중에 새 화면을 열어도 깊이가 맞아요', async () => {
  const s = setup();
  s.nav.reset('items'); s.nav.to('capture'); s.nav.to('edit'); s.nav.to('items'); s.nav.to('trash');
  await s.tick();
  assert.deepEqual([s.nav.top(), s.at()], ['trash', 1]);
});
test('등록 화면에서 검색하고 돌아오면 등록 화면이에요', async () => {
  const s = setup();
  s.nav.reset('browse'); s.nav.to('capture'); s.nav.push('browse'); s.nav.to('product');
  assert.equal(s.at(), 3);
  await s.back(); assert.deepEqual([s.nav.top(), s.nav.under()], ['browse', 'capture']);
  await s.back(); assert.equal(s.nav.top(), 'capture');
});
