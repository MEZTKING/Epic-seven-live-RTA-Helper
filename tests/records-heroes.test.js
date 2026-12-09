// js/records.js: a looked-up player's numbers per hero (DEVLOG #127): heroRates, againstHeroes, and both in summary.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/records.js');

// player A's games (made up): A plays h1 a lot, h2 twice; on the other side x1 often, x2 once
const g = (a, b, aWin, aBan = null, bBan = null) => ({ seq: String(Math.random()), date: '2026-11-01T10:00:00Z', aFirst: true, aWin, a: { picks: a, ban: aBan, prebans: [], builds: {}, energy: {} }, b: { picks: b, ban: bBan, prebans: [], builds: {}, energy: {} } });
const ROWS = [
  g(['h1', 'h2', 'h3', 'h4', 'h5'], ['x1', 'x2', 'x3', 'x4', 'x5'], true, 'h5', 'x5'),
  g(['h1', 'h2', 'h3', 'h4', 'h6'], ['x1', 'x3', 'x6', 'x4', 'x7'], false, 'h2', 'x1'),
  g(['h1', 'h3', 'h7', 'h4', 'h6'], ['x1', 'x6', 'x3', 'x4', 'x7'], true),
  g(['h1', 'h3', 'h7', 'h8', 'h6'], ['x1', 'x6', 'x3', 'x8', 'x7'], true),
];

test('heroRates: games and wins with each hero that played (a banned hero did not)', () => {
  const r = R.heroRates(ROWS);
  const by = Object.fromEntries(r.map((x) => [x.code, x]));
  assert.deepEqual(by.h1, { code: 'h1', games: 4, wins: 3 });
  assert.deepEqual(by.h2, { code: 'h2', games: 1, wins: 1 }, 'banned in the second game');
  assert.equal(by.h5, undefined, 'only played banned');
  assert.equal(r[0].code, 'h1');
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].games >= r[i].games, 'most games first');
  assert.deepEqual(R.heroRates([]), []);
});

test('againstHeroes: their record against the heroes on the other side; only the owned ones when asked', () => {
  const all = R.againstHeroes(ROWS);
  const by = Object.fromEntries(all.map((x) => [x.code, x]));
  assert.deepEqual(by.x1, { code: 'x1', games: 3, theirWins: 3 }, 'banned once: 3 games, A won them all');
  assert.deepEqual(by.x7, { code: 'x7', games: 3, theirWins: 2 });
  assert.equal(by.x5, undefined);
  const owned = R.againstHeroes(ROWS, new Set(['x7', 'x2', 'zz']));
  assert.deepEqual(owned.map((x) => x.code), ['x7', 'x2']);
  assert.deepEqual(R.againstHeroes(ROWS, ['x2']), [{ code: 'x2', games: 1, theirWins: 1 }]);
});

test('summary carries both lists', () => {
  const s = R.summary(ROWS);
  assert.deepEqual(s.heroes, R.heroRates(ROWS));
  assert.deepEqual(s.against, R.againstHeroes(ROWS));
});
