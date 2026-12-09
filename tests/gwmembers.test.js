// Unit tests for js/gwmembers.js (DEVLOG #120): the members over several wars.
const test = require('node:test');
const assert = require('node:assert');
const GW = require('../js/guildwar.js');
const MB = require('../js/gwmembers.js');

let n = 0;
const rec = (type, data) => ({ id: `${type}-${++n}`, type, updatedAt: '2026-12-01T00:00:00Z', ...data });
function world() {
  const recs = ['Ann', 'Bob', 'Cid', 'Dee'].map((name) => rec('member', { name }));
  const war = (id, startedAt) => recs.push({ ...rec('war', { enemyGuild: 'Foes ' + id, startedAt, status: 'done' }), id });
  war('w1', '2026-11-01'); war('w2', '2026-11-08'); war('w3', '2026-11-15'); war('w4', '2026-11-22'); war('w0', '2026-10-01');
  let k = 0;
  const atk = (warId, by, results) => {
    const token = 'k' + ++k;
    results.forEach((result, i) => recs.push(rec('attack', { warId, targetId: 't', team: i + 1, by, heroes: ['a', 'b', 'c'], result, token, at: '2026-11-01T10:00:00Z' })));
  };
  for (const w of ['w1', 'w2', 'w3']) {
    for (let i = 0; i < 3; i++) atk(w, 'Ann', ['win', 'win']); // every attack, all won
    atk(w, 'Bob', ['win', 'loss']); // one of three
    for (let i = 0; i < 3; i++) atk(w, 'Dee', ['loss', 'loss']);
  }
  atk('w4', 'Bob', ['win', 'win']); // a thin war: 1 of 12 attacks logged
  atk('w3', 'Gone', ['win', 'win']); // not a member any more
  recs.push(rec('defense', { warId: 'w1', member: 'Cid', team: 1, attacker: 'E', attackerHeroes: ['x', 'y', 'z'], result: 'held', at: '2026-11-01T12:00:00Z' }));
  return GW.buildState(recs);
}

test('wars with records, newest first; a thin war is shown but not counted as unused attacks', () => {
  const r = MB.build(world());
  assert.deepStrictEqual(r.wars.map((w) => [w.id, w.used, w.total, w.thin]), [['w4', 1, 12, true], ['w3', 8, 12, false], ['w2', 7, 12, false], ['w1', 7, 12, false]]);
  const by = new Map(r.members.map((m) => [m.name, m]));
  assert.deepStrictEqual([by.get('Ann').used, by.get('Ann').unused, by.get('Ann').possible, by.get('Ann').wins, by.get('Ann').flag], [9, 0, 9, 18, 'strong']);
  assert.deepStrictEqual([by.get('Bob').used, by.get('Bob').unused, by.get('Bob').possible, by.get('Bob').flag], [4, 6, 9, 'unused']);
  assert.deepStrictEqual([by.get('Cid').used, by.get('Cid').idleWars, by.get('Cid').held, by.get('Cid').flag], [0, 3, 1, 'idle']);
  assert.strictEqual(by.get('Dee').flag, null);
  assert.strictEqual(by.has('Gone'), false);
  assert.deepStrictEqual(by.get('Bob').perWar.map((p) => p.used), [1, 1, 1, 1]);
  assert.strictEqual(r.members[0].name, 'Ann');
});

test('the lines name who is idle, who leaves attacks, who is strong; the text; `last`', () => {
  const r = MB.build(world());
  assert.deepStrictEqual(r.lines, [
    '4 wars with records, 1 of them thin (few attacks logged: not counted as unused attacks).',
    'No attack logged in any counted war: Cid.',
    'Often leave attacks unused: Bob (6 of 9).',
    'Use every attack and win most rounds: Ann (18-0).',
  ]);
  const t = MB.text(r);
  assert.match(t, /^Guild War members over the last 4 wars/);
  assert.match(t, /Bob: attacks 4, unused 6 of 9, rounds 5-3, defense held 0 \/ lost 0/);
  assert.strictEqual(MB.build(world(), { last: 2 }).wars.length, 2);
  assert.deepStrictEqual(MB.build(GW.buildState([rec('member', { name: 'Ann' })])).lines, []);
});
