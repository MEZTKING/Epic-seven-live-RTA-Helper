// Unit tests for js/gwlookup.js (DEVLOG #126): which enemies still need a record-site lookup, in which order, and the
// short line shown on each enemy card.
const test = require('node:test');
const assert = require('node:assert');
const L = require('../js/gwlookup.js');

const S = (player, tower, extra = {}, cleared = false) => ({ target: { player, tower, ...extra }, cleared });
const NOW = Date.parse('2026-12-09T12:00:00Z');
const ago = (h) => new Date(NOW - h * 3600 * 1000).toISOString();

test('pending: each player once, standing first, fortresses in order, keep last, fresh cache skipped', () => {
  const st = [
    S('RivalKeep', 'Stinger', { keep: true }),
    S('RivalDone', 'Stinger', {}, true),
    S('RivalVortex', 'Vortex'),
    S('RivalOne', 'Stinger'),
    S('rivalone', 'Stinger'), // the same player, other case
    S('RivalCached', 'Stinger'),
    S('RivalOld', 'Darkwood'),
    S('RivalMissing', 'Darkwood'),
    S('', 'Stinger'),
    S('X', 'Stinger'),
  ];
  const cache = { rivalcached: { at: ago(2), summary: { games: 5 } }, rivalold: { at: ago(30), summary: { games: 5 } }, rivalmissing: { at: ago(1), missing: true } };
  const cached = (n) => cache[n.toLowerCase()] || null;
  const got = L.pending(st, { cached, now: NOW, forts: ['Stinger', 'Darkwood', 'Vortex'] });
  assert.deepStrictEqual(got, ['RivalOne', 'RivalKeep', 'RivalOld', 'RivalVortex', 'RivalDone']);
  // a longer age: the old entry counts as looked up
  assert.ok(!L.pending(st, { cached, now: NOW, maxAgeMs: 48 * 3600 * 1000 }).includes('RivalOld'));
  assert.deepStrictEqual(L.pending([], {}), []);
});

test('summary: grade, games, win rate and the most picked heroes; not found; no games', () => {
  const e = { name: 'RivalOne', grade: 'legend', at: ago(1), summary: { games: 20, wins: 13, picks: [{ code: 'c1' }, { code: 'c2' }, { code: 'c3' }, { code: 'c4' }] } };
  const names = { c1: 'Ras', c2: 'Krau', c3: 'Tamarinne' };
  assert.strictEqual(L.summary(e, { nameOf: (c) => names[c] || c }), 'Legend · 20 arena games, 65% won · most picked: Ras, Krau, Tamarinne');
  assert.match(L.summary({ name: 'X', missing: true, at: ago(1) }), /not found/);
  assert.strictEqual(L.summary({ name: 'X', grade: '', summary: { games: 0 } }), 'no arena games on record');
  assert.strictEqual(L.summary(null), '');
  assert.strictEqual(L.progress(3, 12), '3 of 12');
});
