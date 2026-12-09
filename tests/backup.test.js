// Unit tests for js/backup.js (DEVLOG #121): one backup of everything kept on this PC.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../js/backup.js');

const entries = [
  ['rta-helper-v2', JSON.stringify({ version: 2, matches: [{}, {}], notes: { c1: {} }, presets: [], fribbels: { heroes: [] } })],
  ['rta-gear-v1', JSON.stringify({ items: [{}, {}, {}], scanned: [{}] })],
  ['e7-arena', JSON.stringify({ fights: [{}] })],
  ['e7-guild-conn', JSON.stringify({ guildCode: 'abc', myName: 'Me' })],
  ['rta-guild-abc', '[]'],
  ['e7-face-examples', JSON.stringify({ on: true, examples: [{}, {}] })],
  ['e7-vision-log', '[1,2,3]'], // a log: not kept
  ['e7-cecilia-hero-ras', '{}'], // downloaded again
  ['e7-gw-results', '[]'], // a queue
  ['someone-elses-key', 'x'],
  ['e7-gear-tab', 'items'],
];

test('only the owner\'s own data is packed: no logs, caches, queues or foreign keys', () => {
  const b = B.pack(entries, { at: '2026-12-09T00:00:00Z', appVersion: '1.2.3' });
  assert.deepStrictEqual(Object.keys(b.keys).sort(), ['e7-arena', 'e7-face-examples', 'e7-gear-tab', 'e7-guild-conn', 'rta-gear-v1', 'rta-guild-abc', 'rta-helper-v2']);
  assert.deepStrictEqual([b.app, b.format, b.at, b.appVersion], ['orbis-lens', 1, '2026-12-09T00:00:00Z', '1.2.3']);
  assert.strictEqual(b.keys['rta-gear-v1'], entries[1][1], 'stored text kept as it is');
});

test('what is in it, in words', () => {
  assert.deepStrictEqual(B.summary(B.pack(entries)), [
    'RTA: 2 matches, notes on 1 heroes, 0 team presets, your roster',
    'Gear: 3 items from gear.txt, 1 read from the game',
    'Arena: 1 fights',
    'Guild War: your guild\'s sharing settings (you are Me)',
    'Guild War: the records kept on this PC (1 guild)',
    'Taught hero faces: 2',
    '7 settings and data sets in all',
  ]);
});

test('reading a file back: wrong files are refused with a reason; unwanted keys in a file are dropped', () => {
  const text = JSON.stringify(B.pack(entries));
  const p = B.parse(text);
  assert.strictEqual(p.ok, true);
  assert.strictEqual(Object.keys(p.backup.keys).length, 7);
  assert.match(B.parse('not json').error, /not a backup file/);
  assert.match(B.parse(JSON.stringify({ version: 2, matches: [] })).error, /RTA-only export/);
  assert.match(B.parse(JSON.stringify({ app: 'other', keys: {} })).error, /not an Orbis Lens backup/);
  assert.match(B.parse(JSON.stringify({ app: 'orbis-lens', format: 2, keys: { 'e7-arena': '{}' } })).error, /newer version/);
  assert.match(B.parse(JSON.stringify({ app: 'orbis-lens', format: 1, keys: { 'evil-key': 'x', 'e7-vision-log': '[]' } })).error, /empty/);
  const planted = B.parse(JSON.stringify({ app: 'orbis-lens', format: 1, keys: { 'e7-arena': '{}', 'evil-key': 'x', 'e7-x': 5 } }));
  assert.deepStrictEqual(Object.keys(planted.backup.keys), ['e7-arena']);
});

test('the plan: what is replaced, what is added, what stays as it is', () => {
  const b = B.pack([['e7-arena', '{}'], ['rta-gear-v1', '{}']]);
  assert.deepStrictEqual(B.plan(b, ['e7-arena', 'rta-helper-v2', 'e7-vision-log', 'other']), { replace: ['e7-arena'], add: ['rta-gear-v1'], untouched: ['rta-helper-v2'] });
});
