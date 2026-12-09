// desktop/autobackup.js: the daily backup the desktop app keeps by itself (DEVLOG #125)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../desktop/autobackup.js');

const H = 60 * 60 * 1000;
const now = new Date(2026, 11, 9, 14, 30).getTime(); // 9 Dec 2026, 14:30 on this PC's clock
const backup = (keys = { 'rta-helper-v2': '{"version":2,"matches":[]}' }) => JSON.stringify({ app: 'orbis-lens', format: 1, at: new Date(now).toISOString(), appVersion: '1.0.0', keys });

test('the file name carries the PC\'s own date', () => {
  assert.strictEqual(A.fileName(now), 'orbis-lens-backup-2026-12-09.json');
  assert.strictEqual(A.fileName(new Date(2027, 0, 3, 0, 5).getTime()), 'orbis-lens-backup-2027-01-03.json');
  assert.ok(A.NAME.test(A.fileName(now)));
});

test('due: never made, or the last one is 20 hours old or more', () => {
  assert.strictEqual(A.due(null, now), true);
  assert.strictEqual(A.due('', now), true);
  assert.strictEqual(A.due('not a date', now), true);
  assert.strictEqual(A.due(new Date(now - 2 * H).toISOString(), now), false);
  assert.strictEqual(A.due(new Date(now - 19.9 * H).toISOString(), now), false);
  assert.strictEqual(A.due(new Date(now - 20 * H).toISOString(), now), true);
  assert.strictEqual(A.due(now - 30 * H, now), true, 'a number (ms) works too');
  assert.strictEqual(A.due(now + 5 * 24 * H, now), true, 'the clock was set back: make one now');
  assert.strictEqual(A.due(now - 5 * H, now, 4), true, 'another interval');
});

test('pruneList keeps the newest 10 backups and never names another file', () => {
  const names = [];
  for (let d = 1; d <= 13; d++) names.push(`orbis-lens-backup-2026-11-${String(d).padStart(2, '0')}.json`);
  names.push('notes.txt', 'orbis-lens-backup-2026-11-01.json.part', 'my-orbis-lens-backup-2026-01-01.json', 'orbis-lens-backup-latest.json');
  assert.deepStrictEqual(A.pruneList(names, 10), ['orbis-lens-backup-2026-11-03.json', 'orbis-lens-backup-2026-11-02.json', 'orbis-lens-backup-2026-11-01.json']);
  assert.deepStrictEqual(A.pruneList(names.slice(0, 5), 10), []);
  assert.deepStrictEqual(A.pruneList([], 10), []);
  assert.deepStrictEqual(A.pruneList(['orbis-lens-backup-2026-11-01.json', 'orbis-lens-backup-2026-12-01.json'], 1), ['orbis-lens-backup-2026-11-01.json']);
});

test('check: only an Orbis Lens backup, not too big', () => {
  assert.deepStrictEqual(A.check(backup()), { ok: true });
  assert.strictEqual(A.check('').ok, false);
  assert.strictEqual(A.check(undefined).ok, false);
  assert.strictEqual(A.check({ app: 'orbis-lens' }).ok, false, 'an object, not the text');
  assert.strictEqual(A.check('{oops').ok, false);
  assert.strictEqual(A.check('{"app":"something-else","keys":{}}').ok, false);
  assert.strictEqual(A.check('{"app":"orbis-lens","keys":[]}').ok, false);
  assert.strictEqual(A.check('{"version":2,"matches":[]}').ok, false, 'an RTA-only export');
  assert.strictEqual(A.check(backup(), 50).ok, false, 'over the size limit');
  assert.strictEqual(A.check(backup(), 50).error, 'The backup is too big.');
});

test('save writes today\'s file, replaces today\'s earlier one, prunes to 10, leaves other files alone', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7ab-')), 'backups'); // made by save
  assert.deepStrictEqual(A.list(dir), [], 'no folder yet');
  const r0 = A.save(dir, backup(), { now });
  assert.deepStrictEqual([r0.name, r0.count, r0.removed], ['orbis-lens-backup-2026-12-09.json', 1, []]);
  assert.strictEqual(fs.readFileSync(r0.file, 'utf8'), backup());
  for (let d = 1; d <= 11; d++) fs.writeFileSync(path.join(dir, `orbis-lens-backup-2026-11-${String(d).padStart(2, '0')}.json`), backup());
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'mine');
  const later = backup({ 'e7-arena': '{"fights":[]}' });
  const r = A.save(dir, later, { now: now + 3 * H });
  assert.strictEqual(r.name, 'orbis-lens-backup-2026-12-09.json');
  assert.deepStrictEqual(r.removed.sort(), ['orbis-lens-backup-2026-11-01.json', 'orbis-lens-backup-2026-11-02.json']);
  assert.strictEqual(r.count, 10);
  assert.strictEqual(fs.readFileSync(r.file, 'utf8'), later, 'the same day: the newer one replaces it');
  const files = A.list(dir);
  assert.strictEqual(files[0].name, 'orbis-lens-backup-2026-12-09.json', 'newest first');
  assert.strictEqual(files[9].name, 'orbis-lens-backup-2026-11-03.json');
  assert.ok(files.every((f) => f.size > 0 && f.mtime > 0));
  assert.ok(fs.existsSync(path.join(dir, 'notes.txt')), 'not ours: kept');
  assert.ok(!fs.readdirSync(dir).some((n) => n.endsWith('.part')), 'no half-written file left');
  assert.throws(() => A.save(dir, '{"app":"x"}', { now }), /not an Orbis Lens backup/);
  assert.strictEqual(fs.readFileSync(r.file, 'utf8'), later, 'a refused one changes nothing');
});
