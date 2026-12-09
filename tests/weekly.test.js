// js/weekly.js: "This week" on the home page (DEVLOG #125)
const test = require('node:test');
const assert = require('node:assert');
const W = require('../js/weekly.js');

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-09T12:00:00Z');
const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
const reader = (store) => (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);

const store = {
  'rta-helper-v2': {
    version: 2,
    matches: [
      { result: 'win', date: iso(1), source: 'manual' },
      { result: 'win', date: iso(6.9), source: 'auto' },
      { result: 'loss', date: iso(2) },
      { result: 'win', date: iso(3), fun: true }, // played for fun: not counted
      { result: 'win', date: iso(1), source: 'import:top games' }, // somebody else's data set
      { result: 'loss', date: iso(8) }, // older than a week
      { result: 'win' }, // no date
    ],
  },
  'e7-arena': { fights: [{ result: 'win', at: now - DAY }, { result: 'loss', at: now - 2 * DAY }, { result: 'loss', at: now - 3 * DAY }, { result: 'win', at: now - DAY, fun: true }, { result: 'win', at: now - 10 * DAY }] },
  'e7-guild-conn': { guildCode: 'abc123', guildName: 'Moon', myName: 'Ann' },
  'rta-guild-abc123': [
    { id: 'a1', type: 'attack', by: 'Ann', result: 'win', at: iso(1), updatedAt: iso(1) },
    { id: 'a2', type: 'attack', by: ' ann ', result: 'loss', at: iso(2), updatedAt: iso(2) },
    { id: 'a2', type: 'attack', by: 'ann', result: 'win', at: iso(2), updatedAt: iso(1.5) }, // newer copy of a2
    { id: 'a3', type: 'attack', by: 'Bob', result: 'win', at: iso(1), updatedAt: iso(1) }, // a guildmate
    { id: 'a4', type: 'attack', by: 'Ann', result: 'win', at: iso(1), updatedAt: iso(1), deleted: true },
    { id: 'a5', type: 'attack', by: 'Ann', result: 'loss', at: iso(9), updatedAt: iso(9) },
    { id: 'd1', type: 'defense', member: 'Ann', result: 'held', at: iso(1), updatedAt: iso(1) },
  ],
  'e7-pve': { setups: [{ id: 's1' }], runs: [{ setupId: 's1', result: 'clear', at: iso(0.5) }, { setupId: 's1', result: 'clear', at: iso(4) }, { setupId: 's1', result: 'fail', at: iso(5) }, { setupId: 's1', result: 'clear', at: iso(20) }] },
};

test('the last 7 days, one part per module, each with its source', () => {
  const w = W.build(reader(store), now);
  assert.strictEqual(w.empty, false);
  assert.strictEqual(w.since, now - 7 * DAY);
  assert.deepStrictEqual(w.parts.map((p) => [p.id, p.label, p.won, p.lost, p.text]), [
    ['rta', 'RTA', 2, 1, '2 won, 1 lost'],
    ['arena', 'Arena', 1, 2, '1 won, 2 lost'],
    ['guild', 'Guild War', 2, 0, '2 attacks: 2 won, 0 lost'],
    ['pve', 'PvE', 2, 1, '3 runs: 2 cleared, 1 failed'],
  ]);
  assert.ok(w.parts.every((p) => p.from), 'every part says where it comes from');
  assert.strictEqual(w.guildShared, false);
});

test('parts with nothing this week are left out; nothing at all -> empty', () => {
  const w = W.build(reader({ 'e7-arena': store['e7-arena'], 'rta-helper-v2': { matches: [{ result: 'win', date: iso(30) }] } }), now);
  assert.deepStrictEqual(w.parts.map((p) => p.id), ['arena']);
  const none = W.build(reader({}), now);
  assert.deepStrictEqual([none.empty, none.parts.length, none.guildShared], [true, 0, false]);
  assert.strictEqual(W.build(() => { throw new Error('storage blocked'); }, now).empty, true);
  assert.strictEqual(W.build(reader({ 'rta-helper-v2': { matches: 'x' }, 'e7-arena': { fights: null }, 'e7-pve': [] }), now).empty, true, 'odd data does not break it');
});

test('one attack / one run in words', () => {
  const w = W.build(reader({ 'e7-guild-conn': { guildCode: 'g', myName: 'Ann' }, 'rta-guild-g': [{ id: 'x', type: 'attack', by: 'Ann', result: 'loss', at: iso(1) }], 'e7-pve': { runs: [{ result: 'fail', at: iso(1) }] } }), now);
  assert.deepStrictEqual(w.parts.map((p) => p.text), ['1 attack: 0 won, 1 lost', '1 run: 0 cleared, 1 failed']);
});

test('Guild War: no name set -> not counted; shared live -> only what this PC holds, and it says so', () => {
  assert.ok(!W.build(reader({ ...store, 'e7-guild-conn': { guildCode: 'abc123' } }), now).parts.some((p) => p.id === 'guild'));
  const shared = W.build(reader({ ...store, 'e7-guild-conn': { ...store['e7-guild-conn'], config: { projectId: 'p' } } }), now);
  assert.strictEqual(shared.guildShared, true);
  assert.match(shared.parts.find((p) => p.id === 'guild').from, /online/);
  const sharedNothingHere = W.build(reader({ 'e7-guild-conn': { guildCode: 'abc123', myName: 'Ann', config: { projectId: 'p' } } }), now);
  assert.deepStrictEqual([sharedNothingHere.guildShared, sharedNothingHere.empty], [true, true]);
});

test('arena `at` as text works too; a date in the future is not this week', () => {
  const w = W.build(reader({ 'e7-arena': { fights: [{ result: 'win', at: iso(1) }, { result: 'win', at: now + 3 * DAY }] } }), now);
  assert.deepStrictEqual([w.parts[0].won, w.parts[0].lost], [1, 0]);
});
