// The reviews of many matches added up (js/rtasummary.js, DEVLOG #118), on the made-up world of tests/_world.js.
const test = require('node:test');
const assert = require('node:assert');
const TM = require('../js/topmodel.js');
const RV = require('../js/rtareview.js');
const SM = require('../js/rtasummary.js');
const { world } = require('./_world.js');

const E = new TM.Engine(TM.build(world(9000), { tune: false }));
const NOW = Date.parse('2026-12-09T12:00:00Z');
const ago = (d) => new Date(NOW - d * SM.DAY).toISOString();
const match = (o) => ({ result: 'loss', firstPick: 'me', myPrebans: ['c1030', 'c1031'], oppPrebans: ['c1032', 'c1033'], teamsFrom: 'draft', ...o });
const owned = new Set(['c1001', 'c1002', 'c1003', 'c1005', 'c1011', 'c1012', 'c1013', 'c1014']);
const rev = (m) => RV.review(m, E, { owned });
// the same costly draft three times this week (fillers while c1001 / c1003 are free), one of them for fun
const bad = (d, o) => match({ date: ago(d), myPicks: ['c1002', 'c1011', 'c1012', 'c1013', 'c1014'], oppPicks: ['c1016', 'c1017', 'c1018', 'c1019', 'c1020'], iBanned: 'c1016', theyBanned: 'c1002', ...o });
// picked into: they open c1004, I answer with c1005 (which c1004 beats)
const into = (d) => match({ date: ago(d), firstPick: 'opp', myPicks: ['c1005', 'c1001', 'c1002', 'c1003', 'c1012'], oppPicks: ['c1004', 'c1011', 'c1017', 'c1018', 'c1019'], iBanned: 'c1004', theyBanned: 'c1001', result: 'win' });
const all = [bad(1), bad(2), bad(3, { fun: true }), into(1), into(4), bad(10), { date: ago(1), result: 'win', myPicks: ['c1001'], oppPicks: [] }];

test('only the period, never matches played for fun; unreviewable matches are counted as games only', () => {
  const s = SM.summary(all, rev, SM.week(NOW));
  assert.strictEqual(s.games, 5);
  assert.strictEqual(s.reviewed, 4);
  assert.strictEqual(s.wins, 3);
  const prev = SM.summary(all, rev, SM.week(NOW, 1));
  assert.strictEqual(prev.games, 1);
  assert.strictEqual(SM.summary(all, rev).games, 6);
});

test('what keeps happening is named: the costly hero, the hero the model wanted, the hero I pick into', () => {
  const s = SM.summary(all, rev, SM.week(NOW));
  assert.ok(s.costly.length, JSON.stringify(s));
  assert.ok(s.costly.every((h) => h.costly >= 2 && h.picks >= h.costly));
  assert.ok(s.wanted.some((w) => ['c1001', 'c1003'].includes(w.code) && w.n >= 2), JSON.stringify(s.wanted));
  assert.ok(s.into.some((e) => e.code === 'c1004' && e.n === 2 && e.avgPp < 0), JSON.stringify(s.into));
  assert.strictEqual(s.slots.length, 5);
  assert.strictEqual(s.bans.n, 4);
  assert.ok(s.bans.best <= s.bans.n);
  assert.strictEqual(s.draft.ahead.n + s.draft.even.n + s.draft.behind.n, 4);
  assert.ok(s.lostInDraft + s.lostInBattle <= s.losses);
  assert.ok(s.lines[0].startsWith('4 matches reviewed'));
});

test('nothing reviewed: no lines, no lists', () => {
  const s = SM.summary(all, () => null, SM.week(NOW));
  assert.strictEqual(s.reviewed, 0);
  assert.deepStrictEqual(s.lines, []);
  assert.deepStrictEqual(s.costly, []);
});
