// Unit tests for js/gwreport.js (DEVLOG #115): the end-of-war report from one war's records.
const test = require('node:test');
const assert = require('node:assert');
const GW = require('../js/guildwar.js');
const RP = require('../js/gwreport.js');

let n = 0;
const rec = (type, data) => ({ id: `${type}-${++n}`, type, updatedAt: '2026-12-01T00:00:00Z', ...data });
function world() {
  const recs = [
    rec('member', { name: 'Ann', defense: [{ heroes: ['d1', 'd2', 'd3'] }, { heroes: ['d4', 'd5', 'd6'] }] }),
    rec('member', { name: 'Bob' }),
    rec('member', { name: 'Cid' }),
    { ...rec('war', { enemyGuild: 'Foes', season: 'S1', startedAt: '2026-12-01', status: 'done' }), id: 'w1' },
    { ...rec('war', { enemyGuild: 'Old', startedAt: '2026-11-01', status: 'done' }), id: 'w0' },
    { ...rec('target', { warId: 'w1', player: 'E1', tower: 'Stinger', teams: [{ heroes: ['e1', 'e2', 'e3'] }, { heroes: ['e4', 'e5', 'e6'] }] }), id: 't1' },
    { ...rec('target', { warId: 'w1', player: 'E2', tower: 'Vortex', teams: [{ heroes: ['e1', 'e2', 'e3'] }, { heroes: ['e7', 'e8', 'e9'] }] }), id: 't2' },
  ];
  const atk = (by, targetId, team, heroes, result, token) => recs.push(rec('attack', { warId: 'w1', targetId, team, by, heroes, result, token, at: '2026-12-01T10:00:00Z' }));
  atk('Ann', 't1', 1, ['a1', 'a2', 'a3'], 'win', 'k1');
  atk('Ann', 't1', 2, ['a4', 'a5', 'a6'], 'win', 'k1');
  atk('Ann', 't2', 1, ['a1', 'a2', 'a3'], 'win', 'k2');
  atk('Ann', 't2', 2, ['a7', 'a8', 'a9'], 'loss', 'k2');
  atk('Bob', 't2', 2, ['b1', 'b2', 'b3'], 'loss', 'k3');
  recs.push(rec('attack', { warId: 'w0', targetId: 'tx', team: 1, by: 'Cid', heroes: ['x', 'y', 'z'], result: 'win', at: '2026-11-01T10:00:00Z' })); // another war
  const def = (member, team, attacker, attackerHeroes, result, heroes) => recs.push(rec('defense', { warId: 'w1', member, team, attacker, attackerHeroes, result, heroes, at: '2026-12-01T12:00:00Z' }));
  def('Ann', 1, 'E1', ['x1', 'x2', 'x3'], 'lost');
  def('Ann', 1, 'E2', ['x1', 'x2', 'x3'], 'lost');
  def('Ann', 1, 'E3', ['x1', 'x4', 'x5'], 'lost');
  def('Ann', 1, 'E4', ['x6', 'x7', 'x8'], 'lost');
  def('Bob', 2, 'E1', ['x6', 'x7', 'x8'], 'held', ['p1', 'p2', 'p3']);
  def('Bob', 2, 'E2', ['x6', 'x7', 'x9'], 'held', ['p1', 'p2', 'p3']);
  def('Bob', 2, 'E3', ['x1', 'x2', 'x3'], 'held', ['p1', 'p2', 'p3']);
  return GW.buildState(recs);
}

test('totals, members and attacks left: this war only', () => {
  const r = RP.build(world(), 'w1');
  assert.deepStrictEqual(r.war, { enemyGuild: 'Foes', season: 'S1', startedAt: '2026-12-01', status: 'done' });
  assert.deepStrictEqual(r.attack, { tokensUsed: 3, tokensTotal: 9, rounds: 5, wins: 3, losses: 2, defenders: 2, cleared: 1, teamsCleared: 3, teamsTotal: 4 });
  assert.deepStrictEqual(r.defense, { rounds: 7, held: 3, lost: 4 });
  assert.deepStrictEqual(r.members.map((m) => [m.name, m.used, m.left, m.wins, m.losses, m.held, m.lost]), [['Ann', 2, 1, 3, 1, 0, 4], ['Bob', 1, 2, 0, 1, 3, 0], ['Cid', 0, 3, 0, 0, 0, 0]]);
  assert.deepStrictEqual(r.unused, [{ name: 'Cid', left: 3 }, { name: 'Bob', left: 2 }, { name: 'Ann', left: 1 }]);
  assert.strictEqual(RP.build(world(), 'nope'), null);
});

test('our defenses, who beat us, threats, our attacks, what stopped us, what still stands', () => {
  const r = RP.build(world(), 'w1');
  assert.deepStrictEqual(r.ourDefenses.map((d) => [d.member, d.team, d.held, d.lost, d.heroes]), [['Ann', 1, 0, 4, ['d1', 'd2', 'd3']], ['Bob', 2, 3, 0, ['p1', 'p2', 'p3']]]);
  assert.deepStrictEqual(r.beatUs.map((b) => [b.heroes.join('+'), b.wins, b.games, b.attackers]), [['x1+x4+x5', 1, 1, ['E3']], ['x1+x2+x3', 2, 3, ['E1', 'E2', 'E3']], ['x6+x7+x8', 1, 2, ['E4', 'E1']]].sort((a, b) => b[1] - a[1] || a[2] - b[2]));
  assert.deepStrictEqual(r.threats.map((t) => [t.code, t.wins, t.games]), [['x1', 3, 4], ['x2', 2, 3], ['x3', 2, 3]]);
  assert.deepStrictEqual(r.bestAttacks.map((b) => [b.heroes.join('+'), b.wins, b.games, b.by]), [['a1+a2+a3', 2, 2, ['Ann']], ['a4+a5+a6', 1, 1, ['Ann']]]);
  assert.deepStrictEqual(r.stoppedUs.map((s) => [s.heroes.join('+'), s.losses, s.games, s.players]), [['e7+e8+e9', 2, 2, ['E2']]]);
  assert.deepStrictEqual(r.standing, [{ player: 'E2', tower: 'Vortex', teams: [2] }]);
});

test('advice from clear cases only, with names; the text', () => {
  const nameOf = (c) => c.toUpperCase();
  const r = RP.build(world(), 'w1', { nameOf });
  assert.deepStrictEqual(r.advice, [
    "Ann's round 1 defense (D1, D2, D3) lost 4 of 4: worth changing.",
    "Bob's round 2 defense (P1, P2, P3) held 3 of 3: keep it, others can copy it.",
    'Enemy heroes in the teams that beat us most: X1 (3 of 4), X2 (2 of 3), X3 (2 of 3). Defenses that handle them are worth building.',
    'We lost 2 of 2 attacks against E7, E8, E9: agree on a counter before the next war.',
    'A1, A2, A3 won 2 of 2 attacks: a team to use again.',
    '6 attacks of 9 not logged as used (3 members). Attacks nobody opened in the app are not counted, so check before asking.',
  ]);
  const t = RP.text(r, { nameOf }).split('\n');
  assert.strictEqual(t[0], 'Guild War vs Foes (S1): report');
  assert.strictEqual(t[1], 'Attack: 3-2 in rounds, 1/2 defenders cleared, 3/9 attacks used');
  assert.strictEqual(t[2], 'Defense: held 3, lost 4');
  assert.ok(t.includes('• Ann: 3-1 · 2 used · 0/4'));
  assert.ok(t.includes('• Ann R1: 0-4 · D1, D2, D3'));
  assert.ok(t.includes('For the next war'));
  assert.ok(!t.some((l) => /Cid:/.test(l)), 'a member with nothing logged is not listed among the members');
});

test('an empty war gives a report with nothing in it, not an error', () => {
  const st = GW.buildState([{ id: 'w', type: 'war', enemyGuild: 'X', status: 'active', updatedAt: '1' }]);
  const r = RP.build(st, 'w');
  assert.deepStrictEqual([r.attack.rounds, r.defense.rounds, r.members.length, r.advice.length], [0, 0, 0, 0]);
  assert.strictEqual(RP.text(r).split('\n')[0], 'Guild War vs X: report so far');
});
