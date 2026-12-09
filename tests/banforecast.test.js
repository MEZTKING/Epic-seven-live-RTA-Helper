// Ban forecast (js/banforecast.js, DEVLOG #127) on the made-up world of tests/_world.js:
// c1001 strong · c1002 + c1003 strong together · c1004 beats c1005. In that world the bans are random (one of the
// four bannable heroes); a second copy plants "each side bans the hero whose loss hurts the other most" 70% of the time.
const test = require('node:test');
const assert = require('node:assert');
const TM = require('../js/topmodel.js');
const BF = require('../js/banforecast.js');
const { world, rng } = require('./_world.js');

const rows = world(9000);
const E = new TM.Engine(TM.build(rows, { tune: false }));
const R = rng(5);
const planted = rows.map((r) => {
  const ban = (own, other, first) => (R() < 0.7 ? BF.options(E, own.picks, other.picks, first).sort((a, b) => b.loss - a.loss)[0].code : own.picks[[0, 1, 3, 4][Math.floor(R() * 4)]]);
  return { ...r, a: { ...r.a, ban: ban(r.a, r.b, r.aFirst) }, b: { ...r.b, ban: ban(r.b, r.a, !r.aFirst) } };
});
const MINE = ['c1002', 'c1011', 'c1003', 'c1012', 'c1001']; // c1003 is the third pick: it cannot be banned
const THEIRS = ['c1016', 'c1017', 'c1018', 'c1019', 'c1020'];
const sum = (a) => a.reduce((s, x) => s + x, 0);

test('options: the third pick is left out; the strong hero costs most to lose', () => {
  const o = BF.options(E, MINE, THEIRS, true);
  assert.deepStrictEqual(o.map((x) => x.code).sort(), ['c1001', 'c1002', 'c1011', 'c1012']);
  const top = [...o].sort((a, b) => b.loss - a.loss)[0];
  assert.ok(['c1001', 'c1002'].includes(top.code), JSON.stringify(o));
  for (const x of o) assert.ok(x.wrIf > 0 && x.wrIf < 1);
  // the bigger the loss, the lower the win chance that is left
  const s = [...o].sort((a, b) => b.loss - a.loss);
  assert.ok(s[0].wrIf < s[3].wrIf);
  assert.deepStrictEqual(BF.options(null, MINE, THEIRS, true), []);
});

test('calibrate: random bans give no weight to the model; planted bans give a clear one', () => {
  const flat = BF.calibrate(E, rows);
  assert.ok(flat && flat.n >= 4000, JSON.stringify(flat));
  assert.ok(flat.beta < 0.5, JSON.stringify(flat));
  assert.ok(Math.abs(flat.logLoss - flat.logLoss0) < 0.01, 'no better than an even split');
  const fit = BF.calibrate(E, planted);
  assert.ok(fit.beta > 1.5, JSON.stringify(fit));
  assert.ok(fit.top1 > 0.6 && fit.top1Base === 0.25, JSON.stringify(fit));
  assert.ok(fit.logLoss < fit.logLoss0 - 0.2);
  // too few games: no fit
  assert.strictEqual(BF.calibrate(E, rows.slice(0, 50)), null);
  assert.strictEqual(BF.calibrate(null, rows), null);
});

test('chances with a fit, a ranking without one', () => {
  const fit = BF.calibrate(E, planted);
  const c = BF.chances(E, MINE, THEIRS, true, fit);
  assert.strictEqual(c.kind, 'chance');
  assert.strictEqual(c.rows.length, 4);
  assert.ok(Math.abs(sum(c.rows.map((r) => r.p)) - 1) < 1e-9);
  assert.ok(['c1001', 'c1002'].includes(c.rows[0].code) && c.rows[0].p > 0.4, JSON.stringify(c.rows));
  const r = BF.chances(E, MINE, THEIRS, true, null);
  assert.strictEqual(r.kind, 'ranking');
  assert.ok(r.rows.every((x) => x.p === null));
  assert.deepStrictEqual(r.rows.map((x) => x.rank), [1, 2, 3, 4]);
});

test('banHabits: what a player banned when the hero stood on the other side (never the third pick)', () => {
  const row = (b, ban) => ({ a: { picks: ['c1', 'c2', 'c3', 'c4', 'c5'], ban: 'c1' }, b: { picks: b, ban } });
  const h = BF.banHabits([
    row(['x1', 'x2', 'x3', 'x4', 'x5'], 'x1'),
    row(['x1', 'x6', 'x2', 'x4', 'x5'], 'x1'),
    row(['x2', 'x1', 'x3', 'x4', 'x5'], 'x2'),
    row(['x3', 'x1', 'x2', 'x4', 'x5'], null), // their ban not known: not counted
  ]);
  const by = Object.fromEntries(h.map((x) => [x.code, x]));
  assert.deepStrictEqual(by.x1, { code: 'x1', seen: 3, banned: 2 });
  assert.deepStrictEqual(by.x2, { code: 'x2', seen: 2, banned: 1 }, 'x2 was the third pick once (cannot be banned)');
  assert.strictEqual(by.x3, undefined, 'x3 only stood at the third place');
  assert.strictEqual(h[0].code, 'x1');
});

test('myBanned and fromCounts: my own matches, pulled towards the even split', () => {
  const m = (myPicks, theyBanned, teamsFrom = 'draft') => ({ myPicks, oppPicks: THEIRS, theyBanned, teamsFrom });
  const list = BF.myBanned([
    m(MINE, 'c1001'), m(MINE, 'c1001'), m(MINE, 'c1002'),
    m(MINE, null), // not known
    m(['c1003', 'c1011', 'c1012', 'c1013', 'c1001'], 'c1003', 'cr bar'), // pick order unknown: every hero counts
  ]);
  const by = Object.fromEntries(list.map((x) => [x.code, x]));
  assert.deepStrictEqual(by.c1001, { code: 'c1001', seen: 4, banned: 2 });
  assert.deepStrictEqual(by.c1003, { code: 'c1003', seen: 1, banned: 1 });
  const f = BF.fromCounts(list, ['c1002', 'c1011', 'c1012', 'c1001']);
  assert.ok(Math.abs(sum(f.map((x) => x.p)) - 1) < 1e-9);
  const p = Object.fromEntries(f.map((x) => [x.code, x.p]));
  assert.ok(p.c1001 > p.c1002 && p.c1002 > p.c1011, JSON.stringify(p));
  assert.ok(p.c1001 < 0.6, 'four games are not trusted fully');
  assert.strictEqual(BF.fromCounts([{ code: 'c1001', seen: 1, banned: 1 }], ['c1001', 'c1002']), null, 'too few games');
});

test('forecast: the three sources side by side, each labelled; what it means for me', () => {
  const fit = BF.calibrate(E, planted);
  const record = { name: 'Rival', bans: [{ code: 'c1012', seen: 6, banned: 4 }, { code: 'c1001', seen: 5, banned: 0 }] };
  const matches = [{ myPicks: MINE, theyBanned: 'c1002', teamsFrom: 'draft' }, { myPicks: MINE, theyBanned: 'c1002', teamsFrom: 'draft' }, { myPicks: MINE, theyBanned: 'c1001', teamsFrom: 'draft' }];
  const f = BF.forecast({ mine: MINE, enemy: THEIRS, meFirst: true, engine: E, fit, record, matches });
  assert.strictEqual(f.guard, 'c1003');
  assert.strictEqual(f.kind, 'chance');
  assert.strictEqual(f.rows.length, 4);
  assert.ok(f.rows.every((r) => r.model && r.record && r.learned), 'each row has every source, apart');
  // the sources are never mixed: the record says c1012, the model says the strong hero
  const rec = [...f.rows].sort((a, b) => b.record.p - a.record.p)[0];
  assert.strictEqual(rec.code, 'c1012');
  assert.notStrictEqual(f.rows[0].code, 'c1012');
  const lrn = [...f.rows].sort((a, b) => b.learned.p - a.learned.p)[0];
  assert.strictEqual(lrn.code, 'c1002');
  const src = new Set(f.lines.map((l) => l.source));
  assert.deepStrictEqual([...src].sort(), ['learned', 'official record', 'top players']);
  const text = f.lines.map((l) => l.text).join(' | ');
  assert.match(text, /Most likely they ban your c100[12] \(\d+%\)/);
  assert.match(text, /If they ban c100[12], your team keeps \d+% win chance by the model/);
  assert.match(text, /Rival banned c1012 in 4 of 6 recorded games .*; if they ban it, you keep \d+%/);
  assert.match(text, /opponents banned c1002 2 of 3 times/);
  // no model: the record decides the order; not 5 v 5: nothing
  const g = BF.forecast({ mine: MINE, enemy: THEIRS, meFirst: true, record });
  assert.strictEqual(g.kind, null);
  assert.strictEqual(g.rows[0].code, 'c1012');
  assert.ok(g.rows.every((r) => r.model === null && r.learned === null));
  assert.strictEqual(BF.forecast({ mine: MINE.slice(0, 4), enemy: THEIRS, engine: E }), null);
  // a ranking when there is no fit
  const h = BF.forecast({ mine: MINE, enemy: THEIRS, meFirst: true, engine: E });
  assert.strictEqual(h.kind, 'ranking');
  assert.match(h.lines[0].text, /A ranking/);
});
