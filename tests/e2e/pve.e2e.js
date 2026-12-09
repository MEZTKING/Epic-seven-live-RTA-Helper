// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// The PvE page (DEVLOG #124): write a setup, log runs, see whether I can field it; the home card; the backup has it.
const { chromium } = require('playwright');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + 'pve.html');
  await p.evaluate(() => {
    localStorage.clear();
    // I own Ras and Mercedes (owned ticks); Ras is typed in at speed 150
    localStorage.setItem('rta-helper-v2', JSON.stringify({ version: 2, matches: [], manualOwned: ['c1001', 'c1005'], mySpeeds: { c1001: 150 } }));
  });
  await p.reload();
  const tabs = () => p.$$eval('#pve-contents .tab', (els) => els.map((e) => e.textContent.trim()));
  console.log('content to start with:', (await tabs()).join(' | '), '· active in the app bar:', await p.$eval('.mod.active', (e) => e.textContent));
  console.log('stages of Hunt:', (await p.$$eval('#pve-stages [data-stage]', (els) => els.map((e) => e.textContent))).join(' '));
  // a setup: Ras needs 160 speed (mine has 150), Mercedes no target, a hero I do not own
  const fill = async (rows, stage, name, note) => {
    await p.fill('#pve-stage', stage);
    await p.fill('#pve-name', name);
    for (let i = 0; i < rows.length; i++) {
      await p.locator('#pve-team .pve-h').nth(i).fill(rows[i][0]);
      if (rows[i][1]) await p.locator('#pve-team .pve-s').nth(i).fill(String(rows[i][1]));
      if (rows[i][2]) await p.locator('#pve-team .pve-n').nth(i).fill(rows[i][2]);
    }
    await p.fill('#pve-note', note || '');
    await p.click('#pve-save');
  };
  await fill([['Nobody Real', 0]], 'Wyvern 13', 'Bad', '');
  console.log('a wrong hero name:', await p.textContent('#pve-msg'));
  await p.locator('#pve-team .pve-h').nth(0).fill('');
  await fill([['Ras', 160, 'tank, counter set'], ['Mercedes'], ['Vildred']], 'Wyvern 13', 'Slow and safe', 'manual on wave 2');
  await fill([['Ras', 140], ['Mercedes']], 'Wyvern 13', 'Two heroes', '');
  const cards = () => p.$$eval('.pve-setup', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim().replace(/ Cleared Failed.*/, '')));
  console.log('setups:', JSON.stringify(await cards(), null, 1));
  // runs: the two-hero setup clears twice and fails once
  const two = p.locator('.pve-setup', { hasText: 'Two heroes' });
  await two.locator('[data-run=clear]').click();
  await p.locator('.pve-setup', { hasText: 'Two heroes' }).locator('[data-run=clear]').click();
  await p.locator('.pve-setup', { hasText: 'Two heroes' }).locator('[data-run=fail]').click();
  console.log('after three runs:', (await cards())[0].slice(-60), '·', await p.textContent('#pve-summary'));
  await p.locator('.pve-setup', { hasText: 'Two heroes' }).locator('[data-undo]').click();
  console.log('after "Undo last":', (await cards())[0].slice(-45));
  // edit, the stage filter, another content
  await p.locator('.pve-setup', { hasText: 'Slow and safe' }).locator('[data-edit]').click();
  console.log('edit fills the form:', await p.inputValue('#pve-name'), '·', await p.locator('#pve-team .pve-s').nth(0).inputValue(), '·', (await p.textContent('#pve-form-title')).trim());
  await p.locator('#pve-team .pve-s').nth(0).fill('150');
  await p.locator('#pve-team .pve-h').nth(2).fill('');
  await p.click('#pve-save');
  console.log('after the edit:', (await cards()).find((c) => c.startsWith('Slow')).slice(0, 150));
  await p.click('#pve-stages [data-stage="Golem"]');
  console.log('stage Golem:', (await p.textContent('#pve-setups')).trim());
  await p.fill('#pve-new-content', 'Side story');
  await p.click('#pve-add-content');
  await p.click('#pve-rename');
  await p.fill('.ask-dialog input', 'Hunts');
  await p.click('.ask-dialog button.primary');
  await p.waitForTimeout(200);
  console.log('added and renamed:', (await tabs()).slice(-1)[0], '· form for it:', (await p.textContent('#pve-form-title')).trim());
  await p.click('#pve-remove');
  console.log('removed again:', (await tabs()).length, 'contents');
  await p.reload();
  console.log('kept after a reload:', (await cards()).length, 'setups ·', await p.textContent('#pve-summary'));
  await p.goto(BASE + 'index.html');
  console.log('home card:', await p.textContent('#st-pve'), '· link in the app bar:', await p.locator('.modules a[href="pve.html"]').count());
  console.log('in a backup:', await p.evaluate(() => Object.keys(window.E7Backup.pack(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])).keys).includes('e7-pve')));
  const m = await ctx.newPage();
  await m.setViewportSize({ width: 390, height: 844 });
  await m.goto(BASE + 'pve.html');
  console.log('mobile hscroll:', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  console.log('errors:', errs);
  await b.close();
})();
