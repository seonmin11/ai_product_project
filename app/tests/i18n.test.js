// 영어 모드: 화면에 나오는 한국어 문장에 모두 영어 문장이 있는지, 자리 표시({0})가 맞는지 (2026-12-24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { EN } from '../js/en.js';
import { CATEGORIES } from '../js/config.js';
import * as guide from '../js/guide-data.js';
import { T, tr, longDate } from '../js/i18n.js';

const HANGUL = /[가-힣]/;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const missing = (list) => [...new Set(list)].filter((s) => HANGUL.test(s) && !(s in EN));

test('index.html에 적힌 문장', () => {
  const html = read('../index.html').replace(/<!--[\s\S]*?-->/g, '').replace(/<(\w+)[^>]*data-keep[^>]*>[\s\S]*?<\/\1>/g, '');
  const body = html.slice(html.indexOf('<body>'));
  const un = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const texts = [...body.matchAll(/>([^<]+)</g), ...body.matchAll(/(?:placeholder|aria-label|alt)="([^"]*)"/g)].map((m) => un(m[1]));
  assert.deepEqual(missing([...texts, /<title>(.*)<\/title>/.exec(html)[1]]), []);
});
test('js 파일의 tr() 문장', () => {
  const keys = [];
  for (const f of readdirSync(new URL('../js/', import.meta.url))) {
    if (['en.js', 'i18n.js'].includes(f)) continue;
    for (const m of read(`../js/${f}`).matchAll(/\btr\((?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) keys.push((m[1] ?? m[2]).replace(/\\'/g, "'"));
  }
  assert.ok(keys.length > 150);
  assert.deepEqual(missing(keys), []);
});
test('카테고리와 가이드 자료', () => {
  const g = [...guide.GUIDE_TYPES.flatMap((t) => [t.period, t.note, ...t.evidence.flatMap((e) => [e.type, e.value, e.org])]),
    ...guide.SPOIL_SIGNS.flatMap((s) => [s.title, s.desc, s.note || '']), ...guide.SPOIL_SOURCES.map((s) => s.org), guide.BACTERIA_STUDY.org, ...guide.KEEP_TIPS];
  assert.deepEqual(missing([...CATEGORIES, ...g]), []);
});
test('{0} 자리 표시가 양쪽에 똑같이 있어요', () => {
  const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort();
  for (const [ko, en] of Object.entries(EN)) assert.deepEqual(holes(en), holes(ko), ko);
});
test('고르지 않으면 한국어예요', () => {
  assert.equal(tr('저장'), '저장');
  assert.equal(T`사진 ${2}장 인식하기`, '사진 2장 인식하기');
  assert.equal(longDate('2027-06-24'), '2027년 6월 24일');
});
