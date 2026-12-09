// Browser end-to-end test (Playwright). Run all with: bash tests/check-all.sh
// DEVLOG #126: "Look up all enemies" on the Guild War tab, against a stand-in for the official record site
// (window.__e7RecordsTest, as tests/e2e/records.e2e.js; one REAL page of games, tests/fixtures/records/battle-list.json,
// names replaced). Every enemy of the war without a fresh record is looked up ONE AT A TIME with a pause, the progress
// is shown ("2 of 5"), it can be stopped and started again (only who is left), and each enemy card gets a short line
// (grade, games, win rate, most picked heroes) from the cache; "more" opens the whole record without a new lookup.
const __path = require('path');
const __fs = require('fs');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
const PAGE = __fs.readFileSync(__path.join(__dirname, '..', 'fixtures', 'records', 'battle-list.json'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await ctx.addInitScript((page) => {
    const body = JSON.parse(page).value.result_body;
    const log = { calls: [], busy: 0, most: 0 };
    window.__e7RecordsLog = log;
    const slow = async (fn) => {
      log.busy++;
      log.most = Math.max(log.most, log.busy);
      await new Promise((r) => setTimeout(r, 120));
      log.busy--;
      return fn();
    };
    window.__e7RecordsTest = {
      // every "Rival" exists on the Global server, except RivalGhost (not on any server)
      find: (world, name) => slow(() => {
        log.calls.push(`find ${name} ${world}`);
        return /^rival/i.test(name) && !/ghost/i.test(name) && world === 'world_global' ? [{ nickNo: 900100 + name.length, name, rank: 70, world }] : [];
      }),
      // (the season list the app asks for once a day at start is answered at once: only the lookups are counted)
      game: (name, p) => (name === 'getSeasonList' ? Promise.resolve({ result_body: [] }) : slow(() => {
        log.calls.push(`${name} ${p.nick_no || ''} ${p.current_page || ''}`.trim());
        if (name === 'getBattleList') return { result_body: p.current_page === 1 ? { ...body, total_count: 10 } : { battle_list: [], total_count: 10 } };
        return {};
      })),
    };
  }, PAGE);
  const errs = [];
  const g = await ctx.newPage();
  g.on('pageerror', (e) => errs.push('guild: ' + e.message));
  g.on('dialog', (d) => d.accept());
  await g.goto(BASE + 'guild.html');
  await g.evaluate(async () => {
    localStorage.clear();
    // one enemy looked up an hour ago already (a fresh record: not looked up again)
    localStorage.setItem('e7-records-players', JSON.stringify({ rivalknown: { name: 'RivalKnown', world: 'world_global', nickNo: 1, grade: 'emperor', summary: { games: 4, wins: 1, picks: [{ code: 'c1001', n: 4, rate: 1 }], prebans: [], firstPicks: [], builds: {}, speed: {}, fastest: [], firstPickRate: null }, at: new Date(Date.now() - 3600e3).toISOString() } }));
    localStorage.setItem('e7-guild-conn', JSON.stringify({ guildCode: 'testlookup1234567', guildName: 'TestHome', myName: 'Ann' }));
    const bk = await window.RTASync.local('testlookup1234567');
    const t = (o) => bk.put({ updatedBy: 'Ann', ...o });
    await t({ id: 'w-now', type: 'war', enemyGuild: 'Test Foes', startedAt: new Date().toISOString(), status: 'active', forts: { enemy: ['Stinger Fortress', 'Darkwood Fortress', 'Vortex Fortress'] } });
    const P = [['RivalOne', 'Stinger Fortress'], ['RivalTwo', 'Stinger Fortress'], ['RivalGhost', 'Darkwood Fortress'], ['RivalKnown', 'Darkwood Fortress'], ['RivalFour', 'Vortex Fortress'], ['RivalFive', 'Vortex Fortress', true]];
    for (const [i, [player, tower, keep]] of P.entries()) await t({ id: `t${i + 1}`, type: 'target', warId: 'w-now', player, tower, keep: !!keep, teams: [{ heroes: ['c1001', 'c1002', 'c1003'] }, { heroes: [] }] });
  });
  await g.reload();
  await g.waitForFunction(() => window.GuildApp && window.GuildApp.state.targets.length === 6, null, { timeout: 15000 }).catch(() => {});
  await g.click('.tab[data-tab=war]');
  // (the button is for the desktop app; a plain browser hides desktop-only controls on the guildmates' page)
  await g.evaluate(() => document.documentElement.classList.remove('web-guild'));
  const row = async () => (await g.textContent('#gw-lookup')).replace(/\s+/g, ' ').trim();
  console.log('before:', await row(), '· shown:', await g.isVisible('#gw-lookup-all'));
  console.log('card of the enemy looked up before:', (await g.textContent('[data-record-out="t4"]')).replace(/\s+/g, ' ').trim());
  // the app's pause between players (1.5 s, on top of the site's own spacing): Stop is pressed in the pause after the first
  console.log('pause between players:', await g.evaluate(() => window.GuildApp.lookupSettings.pause), 'ms');
  await g.click('#gw-lookup-all');
  console.log('running:', await row());
  await g.waitForFunction(() => window.GuildApp.lookupState().done === 1, null, { timeout: 15000 }).catch(() => {});
  console.log('after the first:', await row());
  await g.click('#gw-lookup-stop');
  await g.waitForFunction(() => !window.GuildApp.lookupState().running, null, { timeout: 30000 }).catch(() => {});
  console.log('stopped:', await row());
  const done1 = await g.evaluate(() => window.__e7RecordsLog.calls.filter((c) => /^find/.test(c)).map((c) => c.split(' ')[1]));
  console.log('looked up so far:', JSON.stringify([...new Set(done1)]));
  await g.evaluate(() => (window.GuildApp.lookupSettings.pause = 300)); // (shorter here)
  await g.click('#gw-lookup-all');
  await g.waitForFunction(() => !window.GuildApp.lookupState().running && /Done/.test(document.querySelector('#gw-lookup').textContent), null, { timeout: 60000 }).catch(() => {});
  console.log('again:', await row());
  const log = await g.evaluate(() => ({ order: [...new Set(window.__e7RecordsLog.calls.filter((c) => /^find/.test(c)).map((c) => c.split(' ')[1]))], most: window.__e7RecordsLog.most, finds: window.__e7RecordsLog.calls.filter((c) => /^find/.test(c)).length, pages: window.__e7RecordsLog.calls.filter((c) => /^getBattleList/.test(c)).length }));
  console.log('order:', JSON.stringify(log.order), '· requests at the same time, at most:', log.most, '· name lookups', log.finds, '· pages of games', log.pages);
  const cards = await g.evaluate(() => [...document.querySelectorAll('#targets .gw-card')].map((c) => `${c.querySelector('[data-history]').textContent}: ${(c.querySelector('.gw-record') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim()}`));
  for (const c of cards) console.log('  ', c);
  const n0 = await g.evaluate(() => window.__e7RecordsLog.calls.length);
  await g.click('[data-record-out="t1"] [data-record-more]');
  await g.waitForTimeout(300);
  console.log('"more" on RivalOne:', (await g.textContent('[data-record-out="t1"]')).replace(/\s+/g, ' ').trim().slice(0, 160), '· a new lookup:', (await g.evaluate(() => window.__e7RecordsLog.calls.length)) !== n0);
  console.log('after:', await row());
  console.log('errors:', errs);
  await b.close();
})();
