// Unit tests for js/practice.js (DEVLOG #123): draft practice on the made-up world of tests/_world.js
// (c1001 strong · c1002 + c1003 strong together · c1004 beats c1005).
const test = require('node:test');
const assert = require('node:assert');
const TM = require('../js/topmodel.js');
const P = require('../js/practice.js');
const { world } = require('./_world.js');

const E = new TM.Engine(TM.build(world(9000), { tune: false }));
const row = { aFirst: false, aWin: true, a: { picks: ['c1002', 'c1003', 'c1011', 'c1012', 'c1013'], ban: 'c1002', prebans: ['c1030', 'c1031'] }, b: { picks: ['c1016', 'c1017', 'c1018', 'c1019', 'c1020'], ban: 'c1016', prebans: ['c1032'] } };

test('a draft from a top player\'s game and from my own match; incomplete ones are refused', () => {
  const d = P.fromRow(row);
  assert.deepStrictEqual([d.meFirst, d.won, d.iBanned, d.theyBanned, d.from, d.taken], [false, true, 'c1016', 'c1002', 'top', ['c1030', 'c1031', 'c1032']]);
  assert.strictEqual(P.fromRow({ ...row, aFirst: null }), null);
  assert.strictEqual(P.fromRow({ ...row, a: { picks: ['c1'] } }), null);
  const m = P.fromMatch({ firstPick: 'me', result: 'loss', myPicks: row.a.picks, oppPicks: row.b.picks, myPrebans: ['c1030'], oppPrebans: [], iBanned: 'c1017', teamsFrom: 'draft' });
  assert.deepStrictEqual([m.meFirst, m.won, m.iBanned, m.from], [true, false, 'c1017', 'mine']);
  assert.strictEqual(P.fromMatch({ firstPick: 'me', myPicks: row.a.picks, oppPicks: row.b.picks, teamsFrom: 'cr bar' }), null);
});

test('the board before each pick: second pick sees 1, 1, 3, 3, 5 enemy heroes; first pick 0, 2, 2, 4, 4', () => {
  const d = P.fromRow(row);
  assert.deepStrictEqual([0, 1, 2, 3, 4].map((i) => P.board(d, i).seen.length), [1, 1, 3, 3, 5]);
  assert.deepStrictEqual([0, 1, 2, 3, 4].map((i) => P.board({ ...d, meFirst: true }, i).seen.length), [0, 2, 2, 4, 4]);
  assert.deepStrictEqual(P.board(d, 2), { slot: 3, before: ['c1002', 'c1003'], seen: ['c1016', 'c1017', 'c1018'], actual: 'c1011' });
  assert.ok(P.gone(d, 2).has('c1030') && P.gone(d, 2).has('c1002') && !P.gone(d, 2).has('c1011'));
});

test('points: the player\'s pick or the model\'s first choice 2, the model\'s best three 1, anything else 0', () => {
  const d = P.fromRow(row);
  const same = P.judgePick(d, 1, 'c1003', E); // the partner of c1002: what the player took
  assert.deepStrictEqual([same.points, same.verdict, same.actual], [2, 'same', 'c1003']);
  assert.strictEqual(same.top.length, 3);
  const first = P.judgePick(d, 2, same.top[0].code, E);
  const top = P.judgePick(d, 2, 'x', E).top;
  assert.deepStrictEqual([P.judgePick(d, 2, top[0].code, E).points, P.judgePick(d, 2, top[2].code, E).points], [2, top[2].code === 'c1011' ? 2 : 1]);
  assert.ok(first.points >= 0);
  const off = P.judgePick(d, 2, 'c1020', E); // an enemy pick that is not even on the board yet: weak or unknown
  assert.ok(off.points <= 1);
  assert.deepStrictEqual([P.judgePick(d, 2, 'nobody', E).points, P.judgePick(d, 2, 'nobody', E).verdict], [0, 'unknown']);
  // without a model only the player's own pick counts
  assert.deepStrictEqual([P.judgePick(d, 0, 'c1002', null).points, P.judgePick(d, 0, 'c1001', null).points], [2, 0]);
});

test('the ban: the player\'s ban or the model\'s best 2, the model\'s second 1', () => {
  const d = P.fromRow(row);
  const b = P.judgeBan(d, 'c1016', E);
  assert.deepStrictEqual([b.points, b.verdict, b.actual], [2, 'same', 'c1016']);
  const best = P.judgeBan(d, 'zzz', E).best;
  assert.ok(d.enemy.includes(best));
  assert.strictEqual(P.judgeBan(d, best, E).points, 2);
  assert.strictEqual(P.judgeBan(d, 'zzz', E).points, 0);
  assert.strictEqual(P.MAX, 12);
});
