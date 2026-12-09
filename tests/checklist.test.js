// Unit tests for js/checklist.js (DEVLOG #122): the home page's set-up checklist.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/checklist.js');
const from = (o) => (k) => (k in o ? o[k] : null);

test('nothing set up: everything is missing; the web page only has the guild steps', () => {
  const c = C.build(from({}), { desktop: true, capture: { chosen: false, mode: 'screen' } });
  assert.deepStrictEqual(c.items.map((i) => [i.id, i.done]), [['window', false], ['gear', false], ['top', false], ['me', false], ['guild', false], ['share', false], ['name', false]]);
  assert.deepStrictEqual([c.done, c.total, c.missing], [0, 7, 5]);
  assert.deepStrictEqual(C.build(from({}), { desktop: false }).items.map((i) => i.id), ['guild', 'share', 'name']);
});

test('each step is done from what is stored', () => {
  const store = {
    'rta-helper-v2': { fribbels: { heroes: [{}] } },
    'e7-records': { top: { games: 1200 }, me: { name: 'x' } },
    'e7-guild-conn': { guildCode: 'abc', myName: 'Me' },
  };
  const c = C.build(from(store), { desktop: true, capture: { chosen: true, mode: 'window', name: 'Epic Seven' } });
  assert.deepStrictEqual(c.items.filter((i) => !i.done).map((i) => i.id), ['share']);
  assert.strictEqual(c.missing, 0, 'sharing is optional');
  // the whole screen picked is not the game window
  assert.strictEqual(C.build(from(store), { capture: { chosen: true, mode: 'screen' } }).items[0].done, false);
  assert.strictEqual(C.build(from({ 'rta-gear-v1': { items: [{}] } }), {}).items[1].done, true);
});
