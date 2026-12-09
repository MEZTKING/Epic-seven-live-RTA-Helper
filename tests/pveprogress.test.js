// Unit tests for js/pveprogress.js (DEVLOG #131): Expedition and Trial of Constellation as the game showed them.
// The texts are the ones read on the owner's real screens (tests/fixtures/screens/pve-expedition-wide.jpg, …).
const test = require('node:test');
const assert = require('node:assert');
const G = require('../js/pveprogress.js');
const T0 = Date.parse('2026-12-09T10:00:00Z');
const Q = (s) => ({ s, m: 0.5 });

test('names, counts and times from what the text reader gives', () => {
  assert.strictEqual(G.clean('Pain Pursuer * | Moroi'), 'Pain Pursuer Moroi');
  assert.strictEqual(G.clean('. Frustration Swamp i'), 'Frustration Swamp');
  assert.strictEqual(G.clean(': Perdition -'), 'Perdition');
  assert.strictEqual(G.clean('Perdition ar'), 'Perdition');
  assert.strictEqual(G.clean('| 9 ,'), '');
  assert.strictEqual(G.count('Sweep Friends’ Posters 18 time(s)'), 18);
  assert.strictEqual(G.count('Completed: 1,'), 1);
  assert.strictEqual(G.count('—'), null);
  assert.strictEqual(G.duration('Time left until refresh 6h'), 6 * 3600e3);
  assert.strictEqual(G.duration('1d 3h'), 27 * 3600e3);
  assert.strictEqual(G.duration('35m'), 35 * 60e3);
  assert.strictEqual(G.duration('soon'), null);
});

test('Expedition: the posters, sweeps and when it refreshes', () => {
  const p = G.empty();
  const e = G.expedition(p, {
    posters: [
      { area: '. Frustration Swamp ,', bossA: 'Pain Pursuer', bossB: 'Moroi 9', done: 'Completed: 1,', n1: '0', n2: '2' },
      { area: 'Regret Wilds', bossA: 'Hopeless', bossB: 'Symaqus y', done: 'Completed: 2', n1: '0', n2: '2' },
      { area: '', bossA: '', bossB: '| ,', done: '', n1: '', n2: '' }, // nothing usable: left out
    ],
    period: '6h left', sweepFriends: 'Sweep Friends’ Posters 18 time(s)', sweepMine: 'Sweep my Posters 2 time(s)', refresh: 'Time left until refresh 6h',
  }, T0);
  assert.deepStrictEqual(e.posters, [
    { area: 'Frustration Swamp', boss: 'Pain Pursuer Moroi', completed: 1, found: 0, fights: 2 },
    { area: 'Regret Wilds', boss: 'Hopeless Symaqus', completed: 2, found: 0, fights: 2 },
  ]);
  assert.deepStrictEqual([e.sweepFriends, e.sweepMine, e.refreshAt, e.periodLeft], [18, 2, T0 + 6 * 3600e3, '6h']);
  assert.strictEqual(G.expedition(G.empty(), { posters: [] }), null);
  assert.deepStrictEqual(G.normalize(JSON.parse(JSON.stringify(p))).expedition, e);
});

test('Trial of Constellation: one record per difficulty and place; CLEAR, a new boss, names by picture', () => {
  const p = G.empty();
  G.seeBoss(p, { diff: 'Perdition', slot: 3, q: Q('AAA='), pic: 'data:image/jpeg;base64,xx', clear: false }, T0);
  const b = G.seeBoss(p, { diff: ': Perdition -', slot: 0, q: Q('BBB='), clear: true }, T0 + 1000);
  assert.deepStrictEqual([b.diff, b.clear, b.clearAt], ['Perdition', true, T0 + 1000]);
  // seen again CLEAR: still the time it was first seen CLEAR
  assert.strictEqual(G.seeBoss(p, { diff: 'Perdition', slot: 0, clear: true }, T0 + 5000).clearAt, T0 + 1000);
  assert.deepStrictEqual(G.constellation(p).map((r) => [r.diff, r.bosses.map((x) => `${x.slot}:${x.clear}`)]), [['Perdition', ['0:true', '3:false']]]);
  // named: the name stays with the picture
  assert.ok(G.nameBoss(p, 'Perdition', 0, ' Magnar '));
  assert.deepStrictEqual(p.names, [{ name: 'Magnar', q: Q('BBB=') }]);
  assert.strictEqual(G.nameBoss(p, 'Perdition', 4, 'Nobody'), false);
  // another boss at that place (a new cycle): the record starts over, not CLEAR
  const n = G.seeBoss(p, { diff: 'Perdition', slot: 0, q: Q('CCC='), clear: false, other: true }, T0 + 9000);
  assert.deepStrictEqual([n.name, n.clear, n.clearAt, p.bosses.length], ['', false, null, 2]);
  // a name the reader matched by picture is taken
  assert.strictEqual(G.seeBoss(p, { diff: 'Hell', slot: 2, clear: false, name: 'Magnar' }, T0).name, 'Magnar');
  // no difficulty or a bad place: nothing
  assert.strictEqual(G.seeBoss(p, { diff: '', slot: 1 }), null);
  assert.strictEqual(G.seeBoss(p, { diff: 'Hell', slot: 9 }), null);
  // kept through a reload; bad pictures dropped
  const back = G.normalize(JSON.parse(JSON.stringify({ ...p, bosses: [...p.bosses, { diff: 'Hell', slot: 4, pic: 'javascript:alert(1)' }] })));
  assert.strictEqual(back.bosses.length, 4);
  assert.strictEqual(back.bosses[3].pic, '');
});
