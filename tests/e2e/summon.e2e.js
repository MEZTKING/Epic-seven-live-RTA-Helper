// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// DEVLOG #133: the Summon page.
//  1) CeciliaBot's lists blocked: pools from the app's own hero list; the rate-up banner wants its hero first, then ×10
//  2) the planner: 600 bookmarks = 120 summons ≈ 70 %; 100 done on the counter = sure
//  3) own rates: Covenant 5★ hero 1.5 % → 3★ hero takes what is left, total 100 %, labelled "my numbers"
//  4) Moonlight summon ×100: 5 free summons, only 4-5★ Moonlight heroes
//  5) with the lists: pools from CeciliaBot (limited / collab left out); the home page card
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  const errs = [];
  let block = true;
  await ctx.route('**/cecilia-bot-api.vercel.app/**', (r) => (block ? r.abort() : r.continue()));
  const g = await ctx.newPage();
  g.on('pageerror', (e) => errs.push(e.message));
  await g.goto(BASE + 'summon.html');
  await g.evaluate(() => localStorage.clear());
  await g.reload();
  await g.waitForTimeout(800);
  const text = (q) => g.evaluate((q) => (document.querySelector(q) || {}).textContent.replace(/\s+/g, ' ').trim(), q);
  console.log('1) pools:', (await text('#sm-pools')).slice(0, 60));
  await g.click('#sm-10');
  console.log('   without a hero:', await text('#sm-tally'));
  await g.fill('[data-sm="featured"]', 'Arbiter Vildred');
  await g.dispatchEvent('[data-sm="featured"]', 'change');
  await g.click('#sm-10');
  const t1 = await text('#sm-tally');
  console.log('   ×10:', (t1.match(/^\d+ summons · [\d,]+ Covenant Bookmarks \(≈ [\d,]+ Skystones\)/) || ['?'])[0], '· tiles:', await g.evaluate(() => document.querySelectorAll('#sm-out .sm-tile').length), '· pity counter shown:', /pity counter \d+\/120/.test(t1));
  // 2)
  await g.fill('#sm-p-items', '600');
  console.log('2) plan:', (await text('#sm-plan')).replace(/On average.*$/, '').trim());
  await g.fill('#sm-p-since', '100');
  console.log('   100 done:', (await text('#sm-plan')).match(/sure on summon \d+|chance \d+ %/g).join(' · '));
  // 3)
  await g.selectOption('#sm-banner', 'covenant');
  await g.fill('.sm-rate[data-k="h5"]', '1.5');
  await g.dispatchEvent('.sm-rate[data-k="h5"]', 'change');
  console.log('3) covenant:', await g.evaluate(() => [...document.querySelectorAll('#sm-rates tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim() + (r.querySelector('input') ? ' ' + r.querySelector('input').value : '')).filter((x) => /5★ hero|3★ hero|Total/.test(x)).join(' | ')));
  // 4)
  await g.selectOption('#sm-banner', 'galaxy');
  await g.click('#sm-100');
  const t4 = await text('#sm-tally');
  console.log('4) galaxy:', (t4.match(/^\d+ summons/) || ['?'])[0], '·', (t4.match(/\d+ free summons?/) || ['no free'])[0]);
  // 5)
  block = false;
  await g.click('#sm-refresh');
  await g.waitForFunction(() => !/Getting/.test(document.querySelector('#sm-pools').textContent), null, { timeout: 30000 });
  const pools = await text('#sm-pools');
  const n5 = Number((pools.match(/5★ heroes (\d+)/) || [])[1]);
  console.log('5) pools from CeciliaBot:', /CeciliaBot's hero and artifact lists/.test(pools), '· 5★ heroes 60+:', n5 >= 60, '· saved:', await g.evaluate(() => !!JSON.parse(localStorage.getItem('e7-summon-pools') || 'null')));
  await g.goto(BASE + 'index.html');
  console.log('   home card:', await text('#st-summon'));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
