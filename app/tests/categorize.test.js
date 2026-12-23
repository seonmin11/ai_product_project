import test from 'node:test';
import assert from 'node:assert/strict';
import { guessCategory } from '../js/categorize.js';

test('다른 단어 속 tint·lip은 립으로 보지 않음', () => {
  assert.equal(guessCategory('colorgram tintin dory cotton blusher'), '파우더·섀도');
  assert.equal(guessCategory('Eclipse Powder'), '파우더·섀도');
  assert.equal(guessCategory('Lipid Cream'), '로션·크림');
});

test('진짜 립 제품은 그대로 립', () => {
  for (const n of ['Juicy Lasting Tint', 'Lip Balm', 'LipTint 01', 'water tint', 'Velvet Lipstick', 'Lip-Tint', '쥬시 래스팅 틴트', '립밤'])
    assert.equal(guessCategory(n), '립', n);
});
