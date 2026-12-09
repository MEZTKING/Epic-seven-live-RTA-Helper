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
  assert.deepStrictEqual(r, { ok: false, missing: ['d'], short: [{ code: 'a', stat: 'speed', need: 200, have: 190 }], unknown: ['c'] });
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

// DEVLOG #128: more stat targets per hero, my stats from the gear.txt builds, the link to Auto-gear on the Gear page
test('more targets per hero: only positive numbers are kept; an old store (speed only) still works', () => {
  const s = P.empty();
  P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['a', 'b', 'c'], targets: { a: { speed: '200', chc: '85.4', chd: 'x', eff: -5, efr: 0, hp: '15000', bogus: 9 }, b: { eff: '120' }, c: { chc: '' } } }, T0);
  assert.deepStrictEqual(s.setups[0].targets, { a: { speed: 200, chc: 85, hp: 15000 }, b: { eff: 120 } });
  assert.deepStrictEqual(P.STATS.map((x) => x.ag), ['spd', 'chc', 'chd', 'eff', 'efr', 'hp']);
  const old = { contents: [{ id: 'hunt', name: 'Hunt', stages: [] }], setups: [{ id: 's1', contentId: 'hunt', heroes: ['a', 'b'], targets: { a: { speed: 180, note: 'first' }, b: { speed: 'fast' }, zz: { speed: 1 } } }] };
  assert.deepStrictEqual(P.normalize(old).setups[0].targets, { a: { speed: 180, note: 'first' } });
  assert.deepStrictEqual(P.normalize({ ...old, setups: [{ ...old.setups[0], targets: 'broken' }] }).setups[0].targets, {});
});

test('can I field it with stats: each target below mine is short, a stat that is not known is never guessed', () => {
  const s = P.empty();
  P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['a', 'b', 'c'], targets: { a: { speed: 200, chc: 80, hp: 20000 }, b: { eff: 100, efr: 0 }, c: { efr: 50 } } }, T0);
  const setup = s.setups[0];
  const stats = new Map([['a', { spd: 210, chc: 70, chd: 250, eff: 0, efr: 20, hp: 21000 }], ['b', { spd: 150, chc: 15, chd: 150, eff: 0, efr: 0, hp: 9000 }]]);
  const r = P.ready(setup, { owned: new Set(['a', 'b', 'c']), speeds: new Map([['a', 190]]), stats });
  assert.deepStrictEqual(r.short, [{ code: 'a', stat: 'speed', need: 200, have: 190 }, { code: 'a', stat: 'chc', need: 80, have: 70 }, { code: 'b', stat: 'eff', need: 100, have: 0 }]);
  assert.deepStrictEqual([r.ok, r.unknown], [false, ['c']]);
  assert.strictEqual(P.mine('a', 'speed', { stats }), 210, 'speed from the build when no speed was typed');
  assert.strictEqual(P.mine('b', 'eff', { stats }), 0, '0 % effectiveness is a value');
  assert.strictEqual(P.mine('c', 'hp', { stats }), null);
  assert.strictEqual(P.mine('a', 'hp', { stats: new Map([['a', { hp: 0 }]]) }), null, 'no health is not known');
  const ok = P.ready(setup, { owned: new Set(['a', 'b', 'c']), stats: new Map([['a', { spd: 220, chc: 90, hp: 25000 }], ['b', { eff: 130 }], ['c', { efr: 60 }]]) });
  assert.deepStrictEqual([ok.ok, ok.short, ok.unknown], [true, [], []]);
});

test('my heroes from the RTA store: owned, speed (typed speed wins) and full stats from a gear.txt build', () => {
  const base = { c1: { spd: 100, hp: 10000, atk: 1000, def: 500, chc: 0.15, chd: 1.5, eff: 0, efr: 0 }, c2: { spd: 110, hp: 8000, atk: 900, def: 600, chc: 0.15, chd: 1.5, eff: 0.3, efr: 0 } };
  const item = (set, main, subs) => ({ gear: 'Weapon', set, main, subs });
  const rta = {
    manualOwned: ['c3'],
    fribbels: {
      heroes: [{ code: 'c1' }, { code: 'c2' }],
      builds: {
        c1: { items: [1, 2, 3, 4].map(() => item('SpeedSet', { type: 'Speed', value: 10 }, [{ type: 'CriticalHitChancePercent', value: 10 }])).concat([item('CriticalSet', { type: 'HealthPercent', value: 50 }, []), item('CriticalSet', { type: 'Health', value: 1000 }, [])]) },
        c9: { items: [] }, // a hero with no base stats: nothing known
      },
    },
    mySpeeds: { c2: 180 },
  };
  const m = P.myHeroes(rta, base);
  assert.deepStrictEqual([...m.owned].sort(), ['c1', 'c2', 'c3']);
  assert.deepStrictEqual(m.stats.get('c1'), { spd: 165, chc: 67, chd: 150, eff: 0, efr: 0, hp: 16000 });
  assert.strictEqual(m.speeds.get('c1'), 165);
  assert.strictEqual(m.speeds.get('c2'), 180, 'the speed you typed');
  assert.strictEqual(m.stats.has('c2'), false, 'no gear.txt build: the other stats stay unknown');
  assert.strictEqual(m.stats.has('c9'), false);
  const none = P.myHeroes(null, base);
  assert.deepStrictEqual([none.owned, none.speeds.size, none.stats.size], [null, 0, 0]);
  // the base stats you updated on the RTA page win over the built-in copy
  assert.strictEqual(P.myHeroes({ ...rta, fribbelsData: { stats: { c1: { ...base.c1, hp: 20000 } } } }, base).stats.get('c1').hp, 31000);
});

test('the link to Auto-gear on the Gear page: the hero, the setup, the targets as minimums; read back safely', () => {
  const s = P.empty();
  const id = P.saveSetup(s, { contentId: 'hunt', stage: 'Wyvern', name: 'A', heroes: ['c1001', 'c1005'], targets: { c1001: { speed: 160, chc: 50, hp: 15000, note: 'tank' } } }, T0);
  const setup = s.setups[0];
  const link = P.gearLink(setup, 'c1001');
  assert.strictEqual(link, `gear.html#autogear=c1001&pve=${id}&spd=160&chc=50&hp=15000`);
  assert.deepStrictEqual(P.readGearLink(link), { code: 'c1001', setupId: id, min: { spd: 160, chc: 50, hp: 15000 } });
  assert.deepStrictEqual(P.readGearLink('#' + P.gearLink(setup, 'c1005').split('#')[1]), { code: 'c1005', setupId: id, min: {} });
  assert.deepStrictEqual(P.gearMin(setup, 'c1001'), { spd: 160, chc: 50, hp: 15000 });
  assert.strictEqual(P.readGearLink('#items'), null);
  assert.strictEqual(P.readGearLink(''), null);
  assert.strictEqual(P.readGearLink('#autogear=<script>'), null);
  assert.deepStrictEqual(P.readGearLink('#autogear=c1&spd=-3&chc=abc&eff=%E0%A4%A&efr=40').min, { efr: 40 });
});

test('a team read from the game (#130): one setup per boss and difficulty, teams kept, your stage name kept', () => {
  const s = P.empty();
  const read = { content: 'Advent', boss: 'Dazzled Magnar', level: 'Hell', teams: [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']] };
  const r1 = P.fromGame(s, read, T0);
  assert.deepStrictEqual({ created: r1.created, changed: r1.changed }, { created: true, changed: false });
  const u = s.setups[0];
  assert.deepStrictEqual([u.contentId, u.stage, u.from, u.key, u.teams], ['advent', 'Dazzled Magnar · Hell', 'game', 'advent|dazzled magnar|hell', [3, 3, 3]]);
  assert.deepStrictEqual(P.teamsOf(u), read.teams);
  assert.ok(s.contents.find((c) => c.id === 'advent').stages.includes('Dazzled Magnar · Hell'));
  // seen again: counted
  assert.deepStrictEqual(P.fromGame(s, read, T0 + 1000), { id: u.id, created: false, changed: false });
  assert.strictEqual(s.setups[0].seen.n, 2);
  // renamed and edited on the page: still read from the game, teams kept
  P.saveSetup(s, { id: u.id, contentId: 'advent', stage: 'Enraged Blazing Emissary · Hell', name: u.name, heroes: u.heroes, teams: [3, 3, 3], targets: { a: { speed: 200 } } }, T0 + 2000);
  assert.deepStrictEqual([s.setups[0].from, s.setups[0].seen.n, s.setups[0].teams], ['game', 2, [3, 3, 3]]);
  // another team, nothing logged: the setup follows it, with your stage name
  const r3 = P.fromGame(s, { ...read, teams: [['a', 'x'], ['y']] }, T0 + 3000);
  assert.deepStrictEqual([r3.created, r3.changed, s.setups.length, s.setups[0].stage, s.setups[0].teams], [false, true, 1, 'Enraged Blazing Emissary · Hell', [2, 1]]);
  assert.deepStrictEqual(s.setups[0].targets, { a: { speed: 200 } });
  // runs logged for it: a new team starts a new setup and the old one stays as it was
  P.logRun(s, u.id, 'clear', '', T0 + 4000);
  const r4 = P.fromGame(s, read, T0 + 5000);
  assert.deepStrictEqual([r4.created, s.setups.length, s.setups[1].stage], [true, 2, 'Enraged Blazing Emissary · Hell']);
  assert.deepStrictEqual(P.teamsOf(s.setups[0]), [['a', 'x'], ['y']]);
  // a new content from the screen's title; a hero twice or no hero: nothing
  assert.ok(P.fromGame(s, { content: 'Side Story', teams: [['a']] }, T0).created);
  assert.ok(s.contents.some((c) => c.name === 'Side Story'));
  assert.strictEqual(P.fromGame(s, { content: 'Advent', teams: [['a'], ['a']] }), null);
  assert.strictEqual(P.fromGame(s, { content: 'Advent', teams: [[]] }), null);
  // kept through a reload; bad teams dropped by normalize
  const back = P.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepStrictEqual(back.setups.map((x) => x.teams || null), s.setups.map((x) => x.teams || null));
  const bad = P.normalize({ ...JSON.parse(JSON.stringify(s)), setups: [{ ...s.setups[0], teams: [5, 5] }] });
  assert.strictEqual(bad.setups[0].teams, undefined);
});
