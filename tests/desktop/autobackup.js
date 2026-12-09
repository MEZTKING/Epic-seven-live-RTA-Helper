// Packaged desktop app (DEVLOG #125): the daily backup made by itself.
//   xvfb-run -a bash tests/desktop/withwm.sh tests/desktop/autobackup.js <packaged app>
// 1st launch: 11 older backups (and a file of the owner's) in <userData>/backups, no backup made yet. The game watcher
//   makes one ~10 s after start, from what the pages keep; the folder is pruned to the newest 10, the other file stays.
//   The home page shows the line; a second check is not due; a page cannot save something that is not a backup;
//   the checkbox switches it off.
// 2nd launch: switched off, last one 30 h ago -> nothing made.  3rd launch: on, last one 30 h ago -> made at start.
const { _electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'e7ud-'));
  const dir = path.join(userData, 'backups');
  fs.mkdirSync(dir);
  const old = (d) => `orbis-lens-backup-2026-01-${String(d).padStart(2, '0')}.json`;
  for (let d = 1; d <= 11; d++) fs.writeFileSync(path.join(dir, old(d)), JSON.stringify({ app: 'orbis-lens', format: 1, at: `2026-01-${String(d).padStart(2, '0')}T10:00:00Z`, keys: { 'e7-arena': '{"fights":[]}' } }));
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'mine');
  const cfgFile = path.join(userData, 'config.json');
  fs.writeFileSync(cfgFile, JSON.stringify({ capture: { mode: 'screen', id: 'screen:0:0', name: 'Screen 1' } }));
  const errs = [];
  const expect = (ok, what) => {
    if (!ok) errs.push('FAILED: ' + what);
  };
  const p2 = (n) => String(n).padStart(2, '0');
  const d0 = new Date();
  const today = `orbis-lens-backup-${d0.getFullYear()}-${p2(d0.getMonth() + 1)}-${p2(d0.getDate())}.json`;
  const ours = () => fs.readdirSync(dir).filter((n) => /^orbis-lens-backup-/.test(n)).sort();
  const cfg = () => JSON.parse(fs.readFileSync(cfgFile, 'utf8')).autoBackup || null;
  const launch = async () => {
    const app = await _electron.launch({ executablePath: process.argv[2], args: ['--no-sandbox', `--user-data-dir=${userData}`] });
    await new Promise((r) => setTimeout(r, 3000));
    for (const w of app.windows()) w.on('pageerror', (e) => errs.push(w.url().split('/').pop() + ': ' + e.message));
    return app;
  };
  const waitFor = async (fn, ms) => {
    for (let t = 0; t < ms; t += 500) {
      if (fn()) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return fn();
  };

  // ---- 1st launch
  let app = await launch();
  const main = app.windows().find((w) => w.url().endsWith('index.html'));
  await main.evaluate(() => {
    localStorage.setItem('rta-helper-v2', JSON.stringify({ version: 2, matches: [{ result: 'win', date: new Date().toISOString() }] }));
    localStorage.setItem('e7-arena', JSON.stringify({ fights: [{ result: 'win', at: Date.now() }] }));
    localStorage.setItem('e7-vision-log', '[1,2,3]'); // a log: never in a backup
  });
  await main.reload();
  await main.waitForTimeout(800);
  console.log('home before:', await main.isVisible('#autobackup'), '·', await main.textContent('#autobackup-state'));
  const made = await waitFor(() => fs.existsSync(path.join(dir, today)), 20000);
  console.log('made by itself after start:', made);
  expect(made, 'a backup at start');
  const files = ours();
  console.log('backups kept:', files.length, '· oldest two gone:', !files.includes(old(1)) && !files.includes(old(2)), '· the other file kept:', fs.existsSync(path.join(dir, 'notes.txt')));
  expect(files.length === 10 && files.includes(today) && !files.includes(old(2)) && files.includes(old(3)), 'pruned to the newest 10');
  expect(fs.existsSync(path.join(dir, 'notes.txt')), 'notes.txt kept');
  const b = made ? JSON.parse(fs.readFileSync(path.join(dir, today), 'utf8')) : { keys: {} };
  console.log('in the file:', b.app, Object.keys(b.keys).sort().join(' '), '· app version:', !!b.appVersion);
  expect(b.app === 'orbis-lens' && b.keys['rta-helper-v2'] && b.keys['e7-arena'] && !b.keys['e7-vision-log'], 'the file holds the data');
  const c1 = cfg();
  console.log('settings:', JSON.stringify({ on: c1 && c1.on, lastAt: !!(c1 && c1.lastAt) }));
  expect(c1 && c1.on !== false && c1.lastAt, 'lastAt stored');
  await main.reload();
  await main.waitForTimeout(800);
  const line = (await main.textContent('#autobackup-state')).replace(/last one .*? ·/, 'last one <date> ·');
  console.log('home after:', line, '·', (await main.textContent('#autobackup-where')).replace(userData, '<userData>'));
  expect(/^Automatic backup: daily, last one <date> · 10 kept$/.test(line), 'home line');
  const vision = app.windows().find((w) => w.url().includes('vision.html'));
  const again = await vision.evaluate(() => window.E7AutoBackup.run());
  console.log('checked again the same day: saved:', !!again);
  expect(!again, 'not due again');
  // a page can only hand over an Orbis Lens backup, not too big; the name and folder are the app's own
  const refuse = (text) => main.evaluate((t) => window.E7Desktop.autoBackup.save(t).then(() => 'saved', (e) => e.message.replace(/^.*Error: /, '')), text);
  const r1 = await refuse('{"app":"something","keys":{}}');
  const r2 = await refuse('not json');
  const r3 = await main.evaluate(() => window.E7Desktop.autoBackup.save(JSON.stringify({ app: 'orbis-lens', keys: { big: 'x'.repeat(21 * 1024 * 1024) } })).then(() => 'saved', (e) => e.message.replace(/^.*Error: /, '')));
  console.log('refused:', r1, '|', r2, '|', r3);
  expect(r1 !== 'saved' && r2 !== 'saved' && r3 !== 'saved', 'bad saves refused');
  expect(ours().length === 10, 'nothing written by the refused saves');
  await main.uncheck('#autobackup-on');
  await main.waitForTimeout(500);
  console.log('switched off:', await main.textContent('#autobackup-state'), '· setting:', cfg().on);
  expect(cfg().on === false, 'switched off');
  await app.close();

  // ---- 2nd launch: off, last one long ago -> nothing
  fs.unlinkSync(path.join(dir, today));
  fs.writeFileSync(cfgFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')), autoBackup: { on: false, lastAt: new Date(Date.now() - 30 * 3600e3).toISOString() } }));
  app = await launch();
  await new Promise((r) => setTimeout(r, 13000));
  console.log('switched off, last one 30 h ago: made:', fs.existsSync(path.join(dir, today)));
  expect(!fs.existsSync(path.join(dir, today)), 'off is respected');
  await app.close();

  // ---- 3rd launch: on, last one long ago -> made at start
  fs.writeFileSync(cfgFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')), autoBackup: { on: true, lastAt: new Date(Date.now() - 30 * 3600e3).toISOString() } }));
  app = await launch();
  const made3 = await waitFor(() => fs.existsSync(path.join(dir, today)), 20000);
  console.log('on, last one 30 h ago: made at start:', made3, '· kept:', ours().length);
  expect(made3 && ours().length === 10, 'due at start');
  await app.close();
  console.log('errors:', errs);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
