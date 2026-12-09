// Unit tests for js/gwplan.js (DEVLOG #114): scouting progress, my attacks without a hero twice, the text to paste.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/gwplan.js');

const T = (player, tower, t1, t2, extra = {}) => ({ id: player, player, tower, teams: [{ heroes: t1 }, { heroes: t2 }], ...extra });
const S = (target, c1 = false, c2 = false) => ({ target, cleared: c1 && c2, teams: [{ cleared: c1 }, { cleared: c2 }] });

test('progress: scouted, partly, unscouted, cleared, per fortress', () => {
  const st = [
    S(T('A', 'Stinger', ['a', 'b', 'c'], ['d', 'e', 'f'])),
    S(T('B', 'Stinger', ['a', 'b', 'c'], [])),
    S(T('C', 'Vortex', [], []), true, true),
    S(T('D', 'Vortex', ['a', 'b', 'c'], ['d', 'e', 'f']), true, true),
  ];
  const p = P.progress(st);
  assert.deepStrictEqual({ total: p.total, scouted: p.scouted, partly: p.partly, unscouted: p.unscouted, cleared: p.cleared, standing: p.standing }, { total: 4, scouted: 2, partly: 1, unscouted: 1, cleared: 2, standing: 2 });
  assert.deepStrictEqual(p.byFort, [{ fort: 'Stinger', total: 2, scouted: 1, cleared: 0 }, { fort: 'Vortex', total: 2, scouted: 1, cleared: 2 }]);
});

// ideas: the best 3 heroes not excluded, by a fixed worth; the target's `easy` is added to the score
const WORTH = { h1: 9, h2: 8, h3: 7, h4: 6, h5: 5, h6: 4, h7: 3, h8: 2, h9: 1, h10: 1, h11: 1, h12: 1, h13: 1 };
const ideas = (t, standing, exclude) => {
  const pool = Object.keys(WORTH).filter((c) => !exclude.has(c));
  const teams = [];
  for (const d of standing) {
    if (!d) { teams.push(null); continue; }
    const team = pool.splice(0, 3);
    teams.push(team.length === 3 ? { team, score: team.reduce((a, c) => a + WORTH[c], 0) + (t.easy || 0), reasons: [] } : null);
  }
  return { teams };
};

test('myAttacks: the best defense first, no hero twice, heroes used before left out', () => {
  const st = [
    S(T('Hard', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 0 })),
    S(T('Easy', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 50 })),
    S(T('Done', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 99 }), true, true),
    S(T('NotScouted', 'S', ['a', 'b', 'c'], [], { easy: 99 })),
  ];
  const plan = P.myAttacks(st, { left: 3, used: ['h1'], ideas });
  assert.deepStrictEqual(plan.map((x) => x.target.player), ['Easy', 'Hard']); // cleared and half-scouted ones are not planned
  const all = plan.flatMap((x) => x.teams.flatMap((t) => t.attack));
  assert.strictEqual(new Set(all).size, all.length, 'no hero twice');
  assert.ok(!all.includes('h1'), 'a hero used earlier this war is not planned again');
  assert.deepStrictEqual(plan[0].teams.map((t) => t.attack), [['h2', 'h3', 'h4'], ['h5', 'h6', 'h7']]);
  assert.deepStrictEqual(plan[1].teams.map((t) => t.attack), [['h8', 'h9', 'h10'], ['h11', 'h12', 'h13']]);
});

test('myAttacks: one team left standing needs one team; assigned to me first, to others not at all; attacks left', () => {
  const st = [
    S(T('HalfDown', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 1 }), true, false),
    S(T('Mine', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 0, assignedTo: 'Ann' })),
    S(T('Theirs', 'S', ['a', 'b', 'c'], ['d', 'e', 'f'], { easy: 99, assignedTo: 'Bob' })),
  ];
  const plan = P.myAttacks(st, { left: 2, used: [], ideas, me: 'ann' });
  assert.deepStrictEqual(plan.map((x) => x.target.player), ['Mine', 'HalfDown']);
  assert.deepStrictEqual(plan[1].teams.map((t) => t.no), [2]);
  assert.strictEqual(P.myAttacks(st, { left: 1, used: [], ideas, me: 'ann' }).length, 1);
  assert.deepStrictEqual(P.myAttacks(st, { left: 0, ideas }), []);
  // not enough heroes left for both teams: that defense is not planned
  const few = (t, standing, exclude) => ideas(t, standing, new Set([...exclude, 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10', 'h11', 'h12', 'h13']));
  assert.deepStrictEqual(P.myAttacks(st, { left: 3, used: [], ideas: few, me: 'ann' }).map((x) => x.target.player), ['HalfDown']);
});

test('text: by fortress, cleared marks, assigned member, unknown teams as "?"', () => {
  const st = [
    S(T('B', 'Vortex', ['c1', 'c2', 'c3'], [], { assignedTo: 'Ann' })),
    S(T('A', 'Stinger', ['c1', 'c2', 'c3'], ['c4', 'c5', 'c6'], { keep: true }), true, true),
  ];
  const txt = P.text(st, { enemyGuild: 'Foes', forts: ['Stinger', 'Vortex'], nameOf: (c) => c.toUpperCase() });
  assert.deepStrictEqual(txt.split('\n'), ['Guild War vs Foes: enemy defenses', '', 'Stinger', '✓ A (keep) | R1 ✓: C1, C2, C3 | R2 ✓: C4, C5, C6', '', 'Vortex', '• B → Ann | R1: C1, C2, C3 | R2: ?']);
});

// DEVLOG #126: the plan on the game
test('card: my next attacks with the team per round, the sources; none left; nothing planned', () => {
  const plan = [
    { target: { player: 'RivalOne', tower: 'Stinger' }, teams: [{ no: 1, attack: ['a', 'b', 'c'] }, { no: 2, attack: ['d', 'e', 'f'] }] },
    { target: { player: 'RivalTwo', tower: 'Vortex', keep: true }, teams: [{ no: 2, attack: ['g', 'h', 'i'] }] },
    { target: { player: 'RivalThree' }, teams: [{ no: 1, attack: ['j', 'k', 'l'] }] },
    { target: { player: 'RivalFour' }, teams: [{ no: 1, attack: ['m', 'n', 'o'] }] },
  ];
  const c = P.card(plan, { left: 4, nameOf: (x) => x.toUpperCase(), basis: ['top players', 'guild records'] });
  assert.strictEqual(c.title, 'My next attacks · 4 left');
  assert.deepStrictEqual(c.lines, ['1. RivalOne · Stinger', '   Round 1: A, B, C', '   Round 2: D, E, F', '2. RivalTwo · Vortex (keep)', '   Round 2: G, H, I', '3. RivalThree', '   Round 1: J, K, L', 'From your heroes · top players, guild records']);
  assert.strictEqual(P.card(plan, { left: 1, max: 1 }).lines.length, 3);
  assert.match(P.card(plan, { left: 0 }).title, /no attacks left/);
  assert.match(P.card([], { left: 2 }).lines[0], /Nothing planned yet/);
});

test('gate: on Guild War screens only (screen detector, readers, their beat), off elsewhere', () => {
  let st = P.GATE0;
  const step = (type, data, now) => (st = P.gateStep(st, type, data, now));
  assert.strictEqual(P.gateOn(st, 0), false);
  // a Guild War reader: on, for 20 s without another sign
  step('guild:fortress', { fort: 'Stinger' }, 1000);
  assert.strictEqual(P.gateOn(st, 5000), true);
  assert.strictEqual(P.gateOn(st, 22000), false);
  // the overview / map readers' beat keeps it on
  step('guild:here', { screen: 'gw-map' }, 20000);
  assert.strictEqual(P.gateOn(st, 35000), true);
  // the map was left: off 6 s later unless something else comes
  step('guild:fortress', { away: true }, 36000);
  assert.strictEqual(P.gateOn(st, 38000), true);
  assert.strictEqual(P.gateOn(st, 43000), false);
  step('guild:name-read', { text: 'RivalOne' }, 44000);
  assert.strictEqual(P.gateOn(st, 45000), true);
  // another module's screen: off at once (the RTA reader's "idle" says nothing)
  step('rta:stage', { stage: 'idle' }, 46000);
  assert.strictEqual(P.gateOn(st, 46000), true);
  step('rta:stage', { stage: 'pick' }, 47000);
  assert.strictEqual(P.gateOn(st, 47000), false);
  step('guild:forts', { side: 'enemy' }, 48000);
  step('gear:item', {}, 49000);
  assert.strictEqual(P.gateOn(st, 49000), false);
  // the screen detector: a taught Guild War screen holds without a time limit; another screen ends it
  step('screen:changed', { screen: 'gw-overview' }, 50000);
  assert.strictEqual(P.gateOn(st, 500000), true);
  step('vision:status', { watching: true, screen: 'gw-overview' }, 500000);
  step('vision:status', { watching: true, screen: null }, 600000); // (a status without a screen changes nothing)
  assert.strictEqual(P.gateOn(st, 900000), true);
  // a page opened while a Guild War screen is on: the watcher's status says which
  assert.strictEqual(P.gateOn(P.gateStep(P.GATE0, 'vision:status', { watching: true, screen: 'gw-map' }, 1), 99999), true);
  assert.strictEqual(P.gateOn(P.gateStep(st, 'vision:status', { watching: false, screen: 'gw-map' }, 1), 2), false);
  step('screen:changed', { screen: 'rta-lobby' }, 900000);
  assert.strictEqual(P.gateOn(st, 900000), false);
  // a quick snap's picture says nothing about the game now
  step('guild:fortress', { fort: 'Stinger', snap: 3 }, 901000);
  assert.strictEqual(P.gateOn(st, 901000), false);
  // the standby page (no war) and the watcher stopping: off
  step('guild:defense', { teams: [] }, 902000);
  assert.strictEqual(P.gateOn(st, 902000), true);
  step('guild:standby', {}, 903000);
  assert.strictEqual(P.gateOn(st, 903000), false);
  step('guild:defense', { teams: [] }, 904000);
  step('vision:stopped', {}, 905000);
  assert.strictEqual(P.gateOn(st, 905000), false);
});
