// Unit tests for js/pvescreen.js (DEVLOG #130): what the text reader gives on the PvE screens, made usable.
// The texts are the ones read on the owner's real Advent screens (tests/fixtures/screens/pve-advent-*.jpg).
const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/pvescreen.js');
const KNOWN = ['Hunt', 'Limited event', 'Advent', 'Dimensional Exploration', 'Otherworldly Breach'];

test('the content name from the screen title (the "?" button and stray letters dropped)', () => {
  assert.strictEqual(S.contentName('Advent (2', KNOWN), 'Advent');
  assert.strictEqual(S.contentName('Advent NE', KNOWN), 'Advent');
  assert.strictEqual(S.contentName('Advert', KNOWN), 'Advent'); // one letter misread
  assert.strictEqual(S.contentName('Dimensional Explor', KNOWN), 'Dimensional Exploration'); // cut off
  assert.strictEqual(S.contentName('Side Story ?', KNOWN), 'Side Story'); // not in the list: kept as read
  assert.strictEqual(S.contentName('| 7 ,', KNOWN), '');
});

test('difficulties and their costs, and the one a team screen is for', () => {
  const lv = S.levels(['Hard v', 'Hell v', 'Epic Hell v'], ['25', '40', '50']);
  assert.deepStrictEqual(lv, [{ name: 'Hard', cost: 25 }, { name: 'Hell', cost: 40 }, { name: 'Epic Hell', cost: 50 }]);
  assert.strictEqual(S.number('40/76'), 40);
  assert.strictEqual(S.levelFor(lv, S.number('40/76')), 'Hell');
  assert.strictEqual(S.levelFor(lv, 30), '');
  assert.strictEqual(S.levelFor([{ name: 'A', cost: 40 }, { name: 'B', cost: 40 }], 40), ''); // not one
  assert.deepStrictEqual(S.levels(['', 'Hell', '~'], ['', 'x', '']), [{ name: 'Hell', cost: null }]);
  assert.strictEqual(S.bossName('Dazzled Magnar'), 'Dazzled Magnar');
});

test('teams: sure heroes taken, faint places empty, an unsure hero counted', () => {
  const p = (code, sure, score = 0.9) => ({ code, sure, score });
  const r = S.teams([[p('a', true), p('b', true), null, p('x', false, 0.55)], [p('c', true), p('y', false, 0.72), null, null]]);
  assert.deepStrictEqual(r.teams, [['a', 'b'], ['c']]);
  assert.strictEqual(r.unsure, 1);
});

test('the boss and difficulty for a team screen come from the last difficulty screen of that content', () => {
  const now = Date.parse('2026-12-09T10:00:00Z');
  const stage = { content: 'Advent', boss: 'Dazzled Magnar', levels: [{ name: 'Hell', cost: 40 }, { name: 'Epic Hell', cost: 50 }], at: now - 3600e3 };
  assert.deepStrictEqual(S.stageInfo(stage, { content: 'advent', cost: 50 }, undefined, now), { boss: 'Dazzled Magnar', level: 'Epic Hell' });
  assert.deepStrictEqual(S.stageInfo(stage, { content: 'Hunt', cost: 50 }, undefined, now), { boss: '', level: '' });
  assert.deepStrictEqual(S.stageInfo({ ...stage, at: now - 13 * 3600e3 }, { content: 'Advent', cost: 50 }, undefined, now), { boss: '', level: '' });
  assert.deepStrictEqual(S.stageInfo(null, { content: 'Advent', cost: 50 }), { boss: '', level: '' });
});
