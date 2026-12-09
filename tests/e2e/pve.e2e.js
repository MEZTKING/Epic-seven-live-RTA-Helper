// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// The PvE page (DEVLOG #124): write a setup, log runs, see whether I can field it; the home card; the backup has it.
// #128: more stat targets per hero against my gear.txt stats (tests/e2e/fixtures/gear-codes.txt), and "Gear this team":
// the Gear page opens on Heroes with Auto-gear filled in and run, a row to step through the team, a remembered goal.
const { chromium } = require('playwright');
const __path = require('path');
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
  const cards = () => p.$$eval('.pve-setup', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim().replace(/ ?Gear this team.*/, '')));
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
  // #128: my heroes' stats from a gear.txt (imported on the Gear page: Eligos, Arbiter Vildred, Rhianna and Luciella)
  const g = require('./reveal')(await ctx.newPage());
  g.on('pageerror', (e) => errs.push(e.message));
  await g.goto(BASE + 'gear.html');
  await g.waitForTimeout(300);
  await g.setInputFiles('#gs-file', __path.join(__dirname, 'fixtures', 'gear-codes.txt'));
  await g.waitForTimeout(600);
  await p.goto(BASE + 'pve.html');
  await p.click('#pve-stages [data-stage="Wyvern 13"]');
  console.log('more targets folded in a new form:', await p.$$eval('#pve-team details.pve-more', (els) => els.filter((d) => d.open).length), 'open of', await p.locator('#pve-team details.pve-more').count());
  const more = async (row, stat, v) => {
    await p.locator('#pve-team details.pve-more').nth(row).evaluate((d) => (d.open = true));
    await p.locator(`#pve-team tr:nth-child(${row + 1}) .pve-x[data-stat="${stat}"]`).fill(String(v));
  };
  await p.fill('#pve-stage', 'Wyvern 13');
  await p.fill('#pve-name', 'Crit team');
  for (const [i, n, spd] of [[0, 'Eligos', 230], [1, 'Arbiter Vildred', 240], [2, 'Rhianna and Luciella', ''], [3, 'Ras', '']]) {
    await p.locator('#pve-team .pve-h').nth(i).fill(n);
    if (spd) await p.locator('#pve-team .pve-s').nth(i).fill(String(spd));
  }
  await more(0, 'chc', 80);
  await more(0, 'chd', 300);
  await more(0, 'hp', 9000);
  await more(1, 'eff', 30);
  await more(2, 'efr', 20);
  await more(3, 'hp', 12000);
  await p.click('#pve-save');
  const card = p.locator('.pve-setup', { hasText: 'Crit team' });
  console.log('targets vs mine:', JSON.stringify(await card.locator('.pve-heroes li').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.pve-t')].map((t) => `${t.textContent.trim()}${t.querySelector('.rv') ? ` [${t.querySelector('.rv').className.replace('rv ', '')}]` : ''}`).join(' | '))), null, 1));
  console.log('readiness:', (await card.locator('.rv').last().textContent()).trim());
  console.log('stored targets:', JSON.stringify(await p.evaluate(() => Object.values(window.E7PvEApp.store.setups.find((u) => u.name === 'Crit team').targets))));
  await card.locator('[data-edit]').click();
  console.log('edit: more targets open where set:', await p.$$eval('#pve-team details.pve-more', (els) => els.map((d) => (d.open ? 'open' : '-')).join(' ')), '· Eligos crit damage', await p.locator('#pve-team tr:nth-child(1) .pve-x[data-stat="chd"]').inputValue());
  await p.click('#pve-cancel');
  // a setup with every target met (Ras's health is not known: never counted as short)
  await p.fill('#pve-name', 'Easy');
  await p.locator('#pve-team .pve-h').nth(0).fill('Eligos');
  await p.locator('#pve-team .pve-s').nth(0).fill('200');
  await more(0, 'chc', 50);
  await p.locator('#pve-team .pve-h').nth(1).fill('Ras');
  await more(1, 'hp', 12000);
  await p.click('#pve-save');
  console.log('all met:', (await p.locator('.pve-setup', { hasText: 'Easy' }).locator('.rv.ok').last().evaluate((e) => e.parentElement.textContent)).trim());
  // "Gear this team": the Gear page, Heroes tab, Auto-gear filled with Eligos's targets and run
  const href = await card.locator('[data-gear-team]').getAttribute('href');
  console.log('gear link:', href.replace(/pve=[^&]+/, 'pve=…'), '· per hero:', await card.locator('a.pve-gear').evaluateAll((els) => els.map((e) => e.textContent).join(', ')));
  await card.locator('[data-gear-team]').click();
  await p.waitForLoadState('load');
  const agState = () => p.evaluate(() => ({
    tab: document.querySelector('#gear-tabs .tab.active').dataset.gtab,
    hero: document.querySelector('#ag-hero').value,
    goal: document.querySelector('#ag-goal').value,
    set4: document.querySelector('#ag-set4').value || 'any',
    min: ['spd', 'chc', 'chd', 'eff', 'efr', 'hp'].map((k) => `${k}=${document.querySelector('#ag-' + k).value || '-'}`).join(' '),
    msg: document.querySelector('#ag-target-msg').textContent,
    row: document.querySelector('#ag-pve').textContent.replace(/\s+/g, ' ').trim(),
    on: ((document.querySelector('#ag-pve .btn.primary') || {}).textContent || '').trim(),
  }));
  const agOut = async () => {
    await p.waitForFunction(() => document.querySelector('#ag-out').textContent && !/Searching/.test(document.querySelector('#ag-out').textContent), null, { timeout: 20000 });
    return p.evaluate(() => {
      const first = document.querySelector('#ag-out [data-ag-pick]');
      return `${document.querySelectorAll('#ag-out [data-ag-pick]').length} builds, #1: ${first ? first.textContent.trim() : document.querySelector('#ag-out').textContent.trim()}`;
    });
  };
  console.log('landed:', JSON.stringify(await agState(), null, 1));
  console.log('auto-gear ran:', await agOut());
  await p.click('#ag-pve [data-ag-pve="c2007"]');
  await p.waitForTimeout(100);
  const av = await agState();
  console.log('stepped to Arbiter Vildred:', av.hero, '·', av.min, '·', av.on, '·', av.row.slice(-40));
  console.log('auto-gear ran:', await agOut());
  // a remembered target gives the goal and sets; the minimums stay the setup's
  await p.selectOption('#ag-goal', 'speed');
  await p.selectOption('#ag-set4', 'SpeedSet');
  await p.click('#ag-target');
  await p.reload();
  const again = await agState();
  console.log('with a remembered target:', again.goal, again.set4, '·', again.min, '·', again.msg);
  await agOut();
  await p.goto(BASE + 'pve.html');
  await p.goto(BASE + 'gear.html#autogear=nope&spd=5');
  console.log('a broken link: tab', await p.$eval('#gear-tabs .tab.active', (e) => e.dataset.gtab), '· hero field:', JSON.stringify(await p.inputValue('#ag-hero')));
  await p.goto(BASE + 'pve.html');
  console.log('the PvE store was not changed by the Gear page:', await p.evaluate(() => window.E7PvEApp.store.setups.length), 'setups');
  const m = await ctx.newPage();
  await m.setViewportSize({ width: 390, height: 844 });
  await m.goto(BASE + 'pve.html');
  await m.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  console.log('mobile hscroll:', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  console.log('errors:', errs);
  await b.close();
})();
