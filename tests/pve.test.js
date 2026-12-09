// Unit tests for js/pve.js (DEVLOG #124): your own PvE setups and the runs you log for them.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/pve.js');
const T0 = Date.parse('2026-12-09T10:00:00Z');

test('a starting list of content that can be renamed, extended and cut', () => {
  const s = P.empty();
  assert.ok(s.contents.find((c) => c.id === 'hunt').stages.includes('Wyvern'));
  const id = P.addContent(s, '  Side   story ');
  assert.strictEqual(id, 'side-story');
  assert.strictEqual(P.addContent(s, 'Side story'), 'side-story-2');
  assert.strictEqual(P.addContent(s, '  '), null);
  assert.ok(P.renameContent(s, 'advent', 'Advent 2'));
  assert.ok(P.addStage(s, id, 'Stage 10'));
  assert.strictEqual(P.addStage(s, id, 'stage 10'), false, 'the same stage twice');
  assert.ok(P.removeStage(s, id, 'Stage 10'));
  assert.ok(P.removeContent(s, 'side-story-2'));
  assert.strictEqual(P.removeContent(s, 'nope'), false);
});

test('a setup: team, speed targets, note; saving again replaces it; its stage joins the list', () => {
  const s = P.empty();
  const id = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern 13', name: 'One shot', heroes: ['a', 'b', 'c', 'd', 'a'], targets: { a: { speed: '180.4', note: 'fastest' }, b: { speed: 0 }, zz: { speed: 9 } }, note: 'auto' }, T0);
  assert.ok(id);
  assert.deepStrictEqual(s.setups[0].heroes, ['a', 'b', 'c', 'd']);
  assert.deepStrictEqual(s.setups[0].targets, { a: { speed: 180, note: 'fastest' } });
  assert.ok(s.contents.find((c) => c.id === 'hunt').stages.includes('Wyvern 13'));
  P.saveSetup(s, { id, contentId: 'hunt', stage: 'Wyvern 13', name: 'Renamed', heroes: ['a', 'b'] }, T0 + 1);
  assert.deepStrictEqual([s.setups.length, s.setups[0].name], [1, 'Renamed']);
  assert.strictEqual(P.saveSetup(s, { contentId: 'nope', heroes: ['a'] }), null);
  assert.strictEqual(P.saveSetup(s, { contentId: 'hunt', heroes: [] }), null);
});

test('runs are the learned part: record per setup; removing a setup removes its runs', () => {
  const s = P.empty();
  const id = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['a', 'b'] }, T0);
  P.logRun(s, id, 'clear', '', T0 + 1000);
  P.logRun(s, id, 'clear', '', T0 + 2000);
  const bad = P.logRun(s, id, 'fail', 'tank died', T0 + 3000);
  assert.strictEqual(P.logRun(s, 'nope', 'clear'), null);
  assert.strictEqual(P.logRun(s, id, 'maybe'), null);
  const r = P.record(s, id);
  assert.deepStrictEqual([r.clears, r.fails, r.runs, Math.round(r.rate * 100), r.last.result], [2, 1, 3, 67, 'fail']);
  assert.ok(P.removeRun(s, bad));
  assert.strictEqual(P.record(s, id).rate, 1);
  assert.deepStrictEqual(P.summary(s), { contents: 8, setups: 1, runs: 2, clears: 2 });
  P.removeSetup(s, id);
  assert.deepStrictEqual([s.setups.length, s.runs.length], [0, 0]);
  assert.strictEqual(P.record(s, id).rate, null);
});

test('can I field it: heroes I do not own, heroes below their speed target, speeds not known', () => {
  const s = P.empty();
  const id = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['a', 'b', 'c', 'd'], targets: { a: { speed: 200 }, b: { speed: 150 }, c: { speed: 120 }, d: { speed: 300 } } }, T0);
  const setup = s.setups.find((x) => x.id === id);
  const r = P.ready(setup, { owned: new Set(['a', 'b', 'c']), speeds: new Map([['a', 190], ['b', 160]]) });
  assert.deepStrictEqual(r, { ok: false, missing: ['d'], short: [{ code: 'a', need: 200, have: 190 }], unknown: ['c'] });
  assert.strictEqual(P.ready(setup, {}).ok, true, 'nothing known about my roster: not judged');
});

test('the list of a stage: what I can field first, then what clears most; a damaged store is repaired', () => {
  const s = P.empty();
  const a = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['a', 'x'] }, T0);
  const b = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'B', heroes: ['a', 'b'] }, T0);
  const c = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'C', heroes: ['a', 'c'] }, T0);
  P.saveSetup(s, { contentId: 'hunt', stage: 'Golem', name: 'G', heroes: ['a'] }, T0);
  for (let i = 0; i < 3; i++) P.logRun(s, a, 'clear', '', T0 + i);
  P.logRun(s, c, 'clear', '', T0);
  P.logRun(s, b, 'fail', '', T0);
  const owned = new Set(['a', 'b', 'c']);
  assert.deepStrictEqual(P.list(s, 'hunt', 'Wyvern', { owned }).map((x) => x.setup.name), ['C', 'B', 'A']);
  assert.deepStrictEqual(P.list(s, 'hunt', '', { owned }).length, 4);
  const n = P.normalize({ contents: [{ id: 'hunt', name: 'Hunt', stages: ['W', 'W', ''] }, { name: 'no id' }], setups: [{ id: 's1', contentId: 'hunt', heroes: ['a'] }, { id: 's2', contentId: 'gone', heroes: ['a'] }], runs: [{ id: 'r1', setupId: 's1', result: 'clear' }, { id: 'r2', setupId: 's2', result: 'clear' }, { id: 'r3', setupId: 's1', result: 'odd' }] });
  assert.deepStrictEqual([n.contents.length, n.contents[0].stages, n.setups.length, n.runs.length], [1, ['W'], 1, 1]);
  assert.strictEqual(P.normalize(null).contents.length, 8);
});
