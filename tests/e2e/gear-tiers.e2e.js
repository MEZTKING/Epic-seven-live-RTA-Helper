// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// DEVLOG #132 on tests/e2e/fixtures/gear-codes.txt: set tier lists picked by hand on the Gear page ("Set tiers" tab):
//  1) a new list (name = its source), a row Weakening · RTA · Good with Eligos, saved in e7-set-tiers
//  2) the Gear Sorter judges again: Weakening items now fit Eligos better (★ with the list's name), verdict counts change
//  3) look up a hero / a set; Auto-gear shows the list's set for Eligos and a click puts it in the form
//  4) the list switched off: back to the counts from before
const __path = require('path');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
const { autoAsk, ask } = require('./_ask.js');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  const errs = [];
  const g = require('./reveal')(await ctx.newPage());
  g.on('pageerror', (e) => errs.push(e.message));
  await g.goto(BASE + 'gear.html');
  await g.evaluate(() => localStorage.clear());
  await g.reload();
  await g.waitForTimeout(400);
  await g.setInputFiles('#gs-file', __path.join(__dirname, 'fixtures', 'gear-codes.txt'));
  await g.waitForTimeout(600);
  const counts = () => g.evaluate(() => [...document.querySelectorAll('#gs-summary button')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join(', '));
  const before = await counts();
  console.log('0) verdicts before:', before);
  // 1)
  await g.click('#gear-tabs [data-gtab="tiers"]');
  await ask(g, ['Test list, Dec 2026', '']);
  await g.click('#st-new');
  await g.waitForSelector('#st-lists .st-row');
  await g.selectOption('#st-lists .st-row [data-st-f="set"]', 'WeakeningSet');
  await g.fill('#st-lists .st-row [data-st-hero]', 'Eligos');
  await g.press('#st-lists .st-row [data-st-hero]', 'Enter');
  await g.fill('#st-lists .st-row [data-st-hero]', 'No Such Hero');
  await g.click('#st-lists .st-row [data-st-addhero]');
  const stored = await g.evaluate(() => JSON.parse(localStorage.getItem('e7-set-tiers')));
  const l = stored.lists[0];
  console.log('1) list:', l.name, '·', l.rows.map((r) => `${r.set} ${r.use} ${r.grade} [${r.heroes.join(',')}]`).join('; '), '· unknown hero refused:', await g.evaluate(() => document.querySelector('#st-lists [data-st-hero]').classList.contains('bad')));
  // 2)
  const after = await counts();
  await g.evaluate(() => localStorage.setItem('e7-gear-view', 'table'));
  await g.reload();
  await g.waitForTimeout(500);
  await g.click('#gear-tabs [data-gtab="items"]');
  const marks = await g.evaluate(() => [...document.querySelectorAll('#gs-rows .tier-mark')].map((m) => m.title));
  console.log('2) verdicts after:', after, '· changed:', after !== before, '· ★ marks:', marks.length, '·', marks[0] || '-');
  // 3)
  await g.click('#gear-tabs [data-gtab="tiers"]');
  await g.fill('#st-q-hero', 'Eligos');
  await g.selectOption('#st-q-set', 'WeakeningSet');
  console.log('3) look up:', await g.evaluate(() => [...document.querySelectorAll('#st-q-out .st-q')].map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 90)).join(' | ')));
  await g.click('#gear-tabs [data-gtab="heroes"]');
  await g.fill('#ag-hero', 'Eligos');
  await g.dispatchEvent('#ag-hero', 'change');
  const hint = await g.evaluate(() => (document.querySelector('#ag-tiers') || {}).textContent || '');
  await g.click('#ag-tiers [data-ag-tset]');
  console.log('   auto-gear:', hint.replace(/\s+/g, ' ').trim(), '· 4-piece set now:', await g.evaluate(() => document.querySelector('#ag-set4').value));
  // 4)
  await g.click('#gear-tabs [data-gtab="tiers"]');
  await g.uncheck('#st-lists [data-st-on]');
  console.log('4) list off · verdicts back to before:', (await counts()) === before);
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close();
})();
