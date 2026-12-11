// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// Serves the repo on http://localhost:8766 (override with E7_BASE). Screenshots -> tests/e2e/out/ (E7_OUT).
const __path = require('path');
const __fs = require('fs');
const OUT = process.env.E7_OUT || __path.join(__dirname, 'out');
__fs.mkdirSync(OUT, { recursive: true });
const FX = __path.join(__dirname, 'fixtures');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
const SP = OUT;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + 'index.html');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('rta-helper-v2', JSON.stringify({ version: 2, matches: [{ result: 'win' }, { result: 'loss' }, { result: 'win' }] })); localStorage.setItem('e7-guild-conn', JSON.stringify({ guildCode: 'abcdefghijkl1234', guildName: 'Moonlight', myName: 'Ann' })); });
  await p.reload();
  console.log('home status:', await p.$$eval('.stat-line', (e) => e.map((x) => x.textContent).join(' | ')));
  await p.screenshot({ path: SP + '/v7-home.png' });
  for (const [mod, file] of [['RTA', 'rta.html'], ['Gear', 'gear.html'], ['Guild War', 'guild.html']]) {
    await p.click(`.modules a:has-text("${mod}")`);
    await p.waitForLoadState();
    const active = await p.$eval('.mod.active', (e) => e.textContent);
    const tabs = await p.$$eval('.topbar .tabs .tab', (e) => e.map((x) => x.textContent.trim()).join(','));
    console.log(file, '| url ok:', p.url().endsWith(file), '| active:', active, '| subtabs:', tabs || '(none)');
    if (file === 'rta.html') { await p.click('.tab[data-tab=speed]'); console.log('  rta tab switch works:', await p.isVisible('#tab-speed')); await p.screenshot({ path: SP + '/v7-rta.png' }); }
    if (file === 'guild.html') {
      // a normal browser = the guildmates' web page (DEVLOG #37): no way to the desktop-only modules, a link to the app
      console.log('  web guild page: home link visible:', await p.isVisible('a.brand'), '| other modules visible:', await p.isVisible('.modules a:has-text("RTA")'), '| desktop app link:', await p.isVisible('.modules a:has-text("Get the desktop app")'));
      await p.goto(BASE + 'index.html');
      continue;
    }
    await p.click('.brand'); await p.waitForLoadState();
    console.log('  brand -> home:', p.url().endsWith('index.html'));
  }
  const m = await ctx.newPage();
  await m.setViewportSize({ width: 390, height: 844 });
  for (const f of ['index.html', 'rta.html', 'gear.html', 'guild.html']) { await m.goto(BASE + f); console.log('mobile', f, 'hscroll:', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)); if (f !== 'gear.html') await m.screenshot({ path: SP + `/v7-m-${f.replace('.html', '')}.png` }); }
  // the set-up checklist (DEVLOG #122) and one backup of everything (DEVLOG #121)
  await p.goto(BASE + 'index.html');
  const check = () => p.evaluate(() => ({ count: document.querySelector('#home-check-count').textContent, items: [...document.querySelectorAll('#home-check-list li')].map((l) => `${l.className}: ${l.querySelector('b').textContent}`) }));
  console.log('set-up list:', JSON.stringify(await check()));
  await p.evaluate(() => {
    localStorage.setItem('e7-records', JSON.stringify({ top: { games: 900 } }));
    localStorage.setItem('e7-arena', JSON.stringify({ fights: [{ result: 'win' }] }));
    localStorage.setItem('e7-vision-log', '[1]');
  });
  await p.reload();
  console.log('  after the top players\' games:', (await check()).items.filter((x) => x.startsWith('done')).join(' · '), '·', (await check()).count);
  await p.click('#home-check-list a[href="rta.html#top"]');
  await p.waitForLoadState();
  await p.waitForTimeout(300);
  console.log('  its link opens the tab:', await p.$eval('.tab.active', (e) => e.textContent.trim()));
  await p.goto(BASE + 'index.html');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#backup-save')]);
  const file = SP + '/backup-test.json';
  await dl.saveAs(file);
  const saved = JSON.parse(__fs.readFileSync(file, 'utf8'));
  console.log('backup saved:', dl.suggestedFilename().replace(/\d{4}-\d\d-\d\d/, '<date>'), '· keys:', Object.keys(saved.keys).sort().join(' '), '·', await p.textContent('#backup-msg'));
  // lose the data, then restore it
  await p.evaluate(() => { localStorage.removeItem('e7-arena'); localStorage.setItem('rta-helper-v2', JSON.stringify({ version: 2, matches: [] })); });
  await p.setInputFiles('#backup-file', file);
  console.log('restore asks first:', await p.$eval('#backup-dialog', (d) => d.open), '·', (await p.$$eval('#backup-what li', (els) => els.map((e) => e.textContent))).join(' | '), '·', (await p.textContent('#backup-what .hint')).slice(0, 90));
  await Promise.all([p.waitForNavigation(), p.click('#backup-go')]);
  console.log('after the restore:', await p.$$eval('#st-rta, #st-arena', (e) => e.map((x) => x.textContent).join(' | ')));
  __fs.writeFileSync(file, '{"version":2,"matches":[]}');
  await p.setInputFiles('#backup-file', file);
  // the file is read asynchronously: wait for the message (read too early under load, DEVLOG #136)
  await p.waitForFunction(() => document.querySelector('#backup-msg').textContent.trim(), null, { timeout: 10000 }).catch(() => {});
  console.log('an RTA-only export is refused:', await p.textContent('#backup-msg'), '· dialog open:', await p.$eval('#backup-dialog', (d) => d.open));
  // this week (DEVLOG #125; js/weekly.js) and the automatic backup (desktop app only: hidden in a normal browser)
  console.log('this week, nothing dated yet: shown:', await p.isVisible('#home-week'), '· automatic backup line shown:', await p.isVisible('#autobackup'));
  await p.evaluate(() => {
    const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
    localStorage.setItem('rta-helper-v2', JSON.stringify({ version: 2, matches: [{ result: 'win', date: ago(1) }, { result: 'loss', date: ago(2) }, { result: 'win', date: ago(3), fun: true }, { result: 'win', date: ago(10) }] }));
    localStorage.setItem('e7-arena', JSON.stringify({ fights: [{ result: 'win', at: Date.now() - 3600000 }] }));
    localStorage.setItem('e7-guild-conn', JSON.stringify({ guildCode: 'abcdefghijkl1234', guildName: 'Moonlight', myName: 'Ann' }));
    localStorage.setItem('rta-guild-abcdefghijkl1234', JSON.stringify([{ id: 'a1', type: 'attack', by: 'Ann', result: 'win', at: ago(1) }, { id: 'a2', type: 'attack', by: 'Bob', result: 'win', at: ago(1) }]));
    localStorage.removeItem('e7-pve');
  });
  await p.reload();
  const week = () => p.$$eval('#home-week-list li', (els) => els.map((e) => e.textContent.trim()).join(' | '));
  console.log('this week:', await week(), '· note shown:', await p.isVisible('#home-week-note'));
  await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('e7-guild-conn')); c.config = { projectId: 'demo' }; localStorage.setItem('e7-guild-conn', JSON.stringify(c)); });
  await p.reload();
  console.log('  guild shared live:', await p.textContent('#home-week-note'));
  await p.screenshot({ path: SP + '/home-week.png' });
  await m.goto(BASE + 'index.html');
  console.log('  mobile hscroll with the week line:', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  console.log('errors:', errs);
  await b.close();
})();
