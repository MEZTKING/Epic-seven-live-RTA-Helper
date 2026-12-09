// Browser end-to-end test (Playwright). Run all with: bash tests/check-all.sh
// DEVLOG #115: the end-of-war report. A war with one enemy defender, attacks logged in the app (round 1: one loss, two
// wins with the same team; round 2: lost) and attacks on my own defense (lost three times, all by one enemy), then:
//  1) "War report": totals, advice, members, our defenses, our best attack team, what stopped us, what still stands
//  2) "Copy as text": the report for the guild's chat
//  3) "Mark finished" opens the report by itself, without "so far"
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
const { autoAsk, ask } = require('./_ask.js');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  const errs = [];
  const A = await ctx.newPage();
  A.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  A.on('dialog', (d) => d.accept());
  await A.goto(BASE + 'guild.html');
  await A.evaluate(() => localStorage.clear());
  await A.reload();
  const txt = async (s) => (await A.textContent(s)).replace(/\s+/g, ' ').trim();
  await A.click('.tab[data-tab=setup]');
  await A.fill('#my-name', 'Ann');
  await A.press('#my-name', 'Tab');
  await A.fill('#guild-name', 'Moonlight');
  await A.click('#guild-create');
  await A.waitForFunction(() => /Moonlight.*you are Ann/.test(document.querySelector('#conn-status').textContent), null, { timeout: 15000 }).catch(() => {});
  await A.click('.tab[data-tab=war]');
  await ask(A, ['Foes Guild', 'Season 9']);
  await A.click('#war-new');
  await A.waitForFunction(() => window.GuildApp.state.wars.length === 1, null, { timeout: 15000 }).catch(() => {});
  await A.click('#target-add');
  await A.fill('#target-form [name=player]', 'RivalOne');
  await A.fill('#target-form [name=tower]', 'Stinger Fortress');
  const fs = A.locator('#team-editors .gw-fs');
  const teams = [['Landy', 'Seaside Bellona', 'Tamarinne'], ['Belian', 'Luna', 'Krau']];
  for (const [i, t] of teams.entries()) for (let k = 0; k < 3; k++) await fs.nth(i).locator('.h3').nth(k).fill(t[k]);
  await A.click('#target-form button[type=submit]');
  await A.waitForSelector('#target-dialog', { state: 'hidden', timeout: 15000 }).catch(() => {});
  const attack = async (teamNo, heroes, res) => {
    await A.click(`#targets [data-attack][data-team="${teamNo}"]`);
    for (let k = 0; k < 3; k++) await A.locator('#atk-heroes .h3').nth(k).fill(heroes[k]);
    await A.click(`#attack-form [data-res=${res}]`);
    await A.waitForSelector('#attack-dialog', { state: 'hidden', timeout: 15000 }).catch(() => {});
  };
  await attack(1, ['Ravi', 'Ken', 'Aria'], 'loss');
  await attack(2, ['Ravi', 'Ken', 'Aria'], 'loss');
  await attack(2, ['Ravi', 'Ken', 'Aria'], 'loss');
  await attack(1, ['Arbiter Vildred', 'Ruele of Light', 'Lilias'], 'win');
  // my defense, attacked three times by one enemy
  await A.click('.tab[data-tab=members]');
  for (let k = 0; k < 3; k++) await A.locator('#mydef-1 .h3').nth(k).fill(['Belian', 'Ruele of Light', 'Ravi'][k]);
  await A.click('#mydef-save');
  for (let i = 0; i < 3; i++) {
    await A.fill('#dl-attacker', 'RivalOne');
    await A.click('[data-dl=lost]');
    await A.waitForFunction((n) => window.GuildApp.state.defenses.length === n, i + 1, { timeout: 15000 }).catch(() => {});
  }
  // 1) the report
  await A.click('.tab[data-tab=war]');
  await A.click('#war-report-btn');
  console.log('title:', await txt('#hist-title'));
  console.log('totals:', (await A.$$eval('#war-report .cards .card', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))).join(' | '));
  console.log('advice:', JSON.stringify(await A.$$eval('#war-report .gw-advice li', (els) => els.map((e) => e.textContent))));
  const tables = await A.$$eval('#war-report h4', (hs) => hs.map((h) => `${h.firstChild.textContent.trim()}: ${h.nextElementSibling && h.nextElementSibling.tagName === 'TABLE' ? [...h.nextElementSibling.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' / ')).join(' ; ') : (h.nextElementSibling ? h.nextElementSibling.textContent.replace(/\s+/g, ' ').trim() : '')}`));
  for (const t of tables.slice(1)) console.log(' ', t.slice(0, 230));
  // 2) as text
  await A.click('#report-copy');
  await A.waitForTimeout(200);
  const text = await A.evaluate(() => window.__gwReportText || '');
  console.log('text:', JSON.stringify(text.split('\n').slice(0, 3)), '· lines', text.split('\n').length, '· has "For the next war":', text.includes('For the next war'));
  await A.click('#hist-close');
  // 3) marking the war finished shows it
  await A.click('#war-done');
  await A.waitForSelector('#hist-dialog[open]', { timeout: 15000 }).catch(() => {});
  console.log('after "Mark finished":', await A.evaluate(() => document.querySelector('#hist-dialog').open), '·', await txt('#hist-title'));
  // 4) the members over the last wars (DEVLOG #120)
  await A.click('#hist-close').catch(() => {});
  await A.click('.tab[data-tab=members]');
  const mw = await A.evaluate(() => ({
    shown: !document.querySelector('#members-wars').classList.contains('hidden'),
    title: document.querySelector('#members-wars h3').textContent.trim(),
    lines: [...document.querySelectorAll('#members-wars > ul li')].map((l) => l.textContent),
    rows: [...document.querySelectorAll('#members-wars tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')),
  }));
  console.log('members over the wars:', mw.shown, '·', mw.title, '·', JSON.stringify(mw.lines));
  for (const r of mw.rows) console.log('  ', r);
  await A.click('#members-wars-copy');
  await A.waitForTimeout(200);
  console.log('  as text:', JSON.stringify((await A.evaluate(() => window.__gwMembersText || '')).split('\n').slice(0, 2)));
  console.log('errors:', errs);
  await b.close();
})();
