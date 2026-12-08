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
