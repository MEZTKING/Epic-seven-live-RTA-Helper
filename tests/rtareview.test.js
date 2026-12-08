// After-match review (js/rtareview.js, DEVLOG #116) on the made-up world of tests/_world.js:
// c1001 strong · c1002 + c1003 strong together · c1004 beats c1005.
const test = require('node:test');
const assert = require('node:assert');
const TM = require('../js/topmodel.js');
const RV = require('../js/rtareview.js');
const { world } = require('./_world.js');

const E = new TM.Engine(TM.build(world(9000), { tune: false }));
const match = (o) => ({ result: 'loss', firstPick: 'me', myPrebans: ['c1030', 'c1031'], oppPrebans: ['c1032', 'c1033'], teamsFrom: 'draft', ...o });

test('no model, or no teams: no review', () => {
  assert.strictEqual(RV.review(match({ myPicks: ['c1011'], oppPicks: [] }), E), null);
  assert.strictEqual(RV.review(match({ myPicks: ['c1011', 'c1012', 'c1013', 'c1014', 'c1015'], oppPicks: ['c1016', 'c1017', 'c1018', 'c1019', 'c1020'] }), null), null);
});

test('a pick that left the strong hero and the pair on the table is costly, with what was better', () => {
  // I hold c1002 and then take fillers although c1003 (its pair) and c1001 (strong) are free and mine
  const m = match({ myPicks: ['c1002', 'c1011', 'c1012', 'c1013', 'c1014'], oppPicks: ['c1016', 'c1017', 'c1018', 'c1019', 'c1020'], iBanned: 'c1016', theyBanned: 'c1002' });
  const owned = new Set(['c1001', 'c1002', 'c1003', 'c1011', 'c1012', 'c1013', 'c1014']);
  const r = RV.review(m, E, { owned });
  assert.strictEqual(r.ordered, true);
  assert.strictEqual(r.picks.length, 5);
  const p2 = r.picks[1];
  assert.strictEqual(p2.verdict, 'costly', JSON.stringify(p2));
  assert.ok(p2.better.some((b) => b.code === 'c1003' || b.code === 'c1001'), JSON.stringify(p2.better));
  assert.ok(p2.better.every((b) => owned.has(b.code)), 'only heroes I own are offered');
  assert.ok(p2.cost > 0 && p2.rank > 1);
  assert.ok(r.costTotal >= p2.cost);
  assert.ok(r.worst && r.worst.cost >= 2.5);
  // heroes I picked later are not offered as "better" at an earlier pick
  assert.ok(!r.picks[1].better.some((b) => ['c1012', 'c1013', 'c1014'].includes(b.code)));
});

test('the best picks are called best; an enemy answer after my pick is named', () => {
  // second pick: they open c1011, I take c1005, then they take c1004 (which beats c1005)
  const m = match({ firstPick: 'opp', myPicks: ['c1005', 'c1001', 'c1002', 'c1003', 'c1012'], oppPicks: ['c1011', 'c1004', 'c1017', 'c1018', 'c1019'], iBanned: 'c1004', theyBanned: 'c1001' });
  const r = RV.review(m, E);
  assert.ok(r.picks[0].answeredBy.some((a) => a.code === 'c1004' && a.pp < 0), JSON.stringify(r.picks[0]));
  assert.strictEqual(r.picks[3].code, 'c1003');
  assert.strictEqual(r.picks[3].verdict, 'best', JSON.stringify(r.picks[3])); // completes the pair
  assert.deepStrictEqual(r.picks.map((p) => p.slot), [1, 2, 3, 4, 5]);
  // picked INTO a counter already on the board: they hold c1004 when I take c1005 last
  const m2 = match({ firstPick: 'opp', myPicks: ['c1011', 'c1001', 'c1002', 'c1003', 'c1005'], oppPicks: ['c1004', 'c1016', 'c1017', 'c1018', 'c1019'] });
  const r2 = RV.review(m2, E);
  assert.ok(r2.picks[4].into.some((a) => a.code === 'c1004'), JSON.stringify(r2.picks[4]));
  assert.deepStrictEqual(r2.picks[4].answeredBy, []);
});

test('the ban: the best ban against mine, and their ban against the expected one', () => {
  const m = match({ myPicks: ['c1005', 'c1011', 'c1012', 'c1013', 'c1014'], oppPicks: ['c1004', 'c1001', 'c1017', 'c1018', 'c1019'], iBanned: 'c1019', theyBanned: 'c1011' });
  const r = RV.review(m, E);
  assert.ok(r.ban && r.ban.code === 'c1019');
  assert.ok(['c1001', 'c1004'].includes(r.ban.best.code), JSON.stringify(r.ban));
  assert.ok(r.ban.cost > 0 && r.ban.rank > 1);
  assert.strictEqual(r.theirBan.code, 'c1011');
  assert.ok(r.theirBan.expected);
  const good = RV.review({ ...m, iBanned: r.ban.best.code }, E);
  assert.strictEqual(good.ban.verdict, 'best');
  assert.strictEqual(good.ban.cost, 0);
  assert.ok(good.wrPlayed > r.wrPlayed, 'the better ban gives the better expected win chance');
});

test('the verdict and the lines: ahead, behind, even; teams from the CR bar are not judged pick by pick', () => {
  const strong = ['c1001', 'c1002', 'c1003', 'c1004', 'c1012'];
  const weak = ['c1005', 'c1016', 'c1017', 'c1018', 'c1019'];
  const a = RV.review(match({ myPicks: strong, oppPicks: weak, iBanned: 'c1016', theyBanned: 'c1012', result: 'loss' }), E);
  assert.strictEqual(a.verdict, 'draft-ahead');
  assert.match(a.lines[1], /lost in the battle/);
  const b = RV.review(match({ myPicks: weak, oppPicks: strong, iBanned: 'c1012', theyBanned: 'c1016', result: 'loss' }), E);
  assert.strictEqual(b.verdict, 'draft-behind');
  assert.match(b.lines[1], /behind before the first turn/);
  assert.match(a.lines[0], /^After the draft and bans the model gave you \d+%/);
  const c = RV.review(match({ myPicks: strong, oppPicks: weak, teamsFrom: 'cr bar', result: 'win' }), E);
  assert.strictEqual(c.ordered, false);
  assert.deepStrictEqual(c.picks, []);
  assert.ok(c.lines.some((l) => /pick order of this match is not known/.test(l)));
  // four heroes a side (a ban not read): still an overall number
  const d = RV.review(match({ myPicks: strong.slice(0, 4), oppPicks: weak.slice(0, 4), result: 'win' }), E);
  assert.ok(d && d.wrPlayed > 0.5 && d.picks.length === 0 && d.ban === null);
});
