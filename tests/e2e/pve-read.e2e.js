// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh  (needs internet: portraits, text reader)
// DEVLOG #130: PvE teams read from the owner's REAL Advent screens (no player names on them):
//  1) the difficulty screen: content, boss, the three difficulties and their costs (kept for the team screen)
//  2) the team screen: three teams of three, recognised; saved as a setup "read from the game" (Start cost 40 = Hell)
//  3) the same team again: counted, no second setup; other screens (an arena set-up, a Guild War enemy) read nothing
//  4) the PvE page: the setup with its teams; renaming the stage sticks for the next team of that boss
const __path = require('path');
const __fs = require('fs');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const FX = __path.join(__dirname, '..', 'fixtures', 'screens');
const { chromium } = require('playwright');
const { autoAsk } = require('./_ask.js');
const reveal = require('./reveal.js');
const dataUrl = (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,` + __fs.readFileSync(__path.join(FX, f)).toString('base64');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  const errs = [];
  const lv = await ctx.newPage();
  lv.on('pageerror', (e) => errs.push('live: ' + e.message));
  await lv.goto(BASE + 'live.html');
  await lv.evaluate(() => {
    localStorage.removeItem('e7-pve');
    localStorage.removeItem('e7-pve-screen');
  });
  await lv.evaluate(() => window.E7GWFaces.load());
  await lv.waitForFunction(() => window.E7GWFaces.ready(), null, { timeout: 240000 });
  const show = (file, until) =>
    lv.evaluate(
      async ([url, until]) => {
        const im = new Image();
        await new Promise((r) => { im.onload = r; im.src = url; });
        window.E7Vision._useSource(im);
        const ev = [];
        const offs = ['pve:stage', 'pve:team', 'pve:saved'].map((t) => window.E7Bus.on(t, (d) => ev.push([t, d])));
        const re = until ? new RegExp(until) : null;
        for (let i = 0; i < (re ? 30 : 4); i++) {
          await window.E7Vision.tick(true);
          if (re && ev.some(([t]) => re.test(t))) break;
          await new Promise((r) => setTimeout(r, re ? 700 : 50));
        }
        await new Promise((r) => setTimeout(r, 100));
        offs.forEach((o) => o());
        return { ev, notes: window.E7Vision._readers.filter((q) => q.id.startsWith('pve')).map((q) => `${q.id}: ${q.note}`) };
      },
      [dataUrl(file), until || ''],
    );
  const N = await lv.evaluate(() => Object.fromEntries(window.RTASources.allHeroes.map((h) => [h.code, h.name])));
  const names = (codes) => (codes || []).map((c) => N[c] || c);

  // 1) the difficulty screen
  const st = await show('pve-advent-stage-wide.jpg', 'pve:stage');
  const stEv = st.ev.find(([t]) => t === 'pve:stage');
  console.log('1) difficulty screen:', stEv ? JSON.stringify(stEv[1]) : 'not read', '\n  ', st.notes.join('\n   '));
  const kept = await lv.evaluate(() => JSON.parse(localStorage.getItem('e7-pve-screen') || 'null'));
  console.log('   kept for the team screen:', kept ? `${kept.content} · ${kept.boss} · ${kept.levels.map((l) => `${l.name} ${l.cost}`).join(', ')}` : 'nothing');

  // 2) the team screen
  const tm = await show('pve-advent-team-wide.jpg', 'pve:saved');
  const tEv = tm.ev.find(([t]) => t === 'pve:team');
  console.log('2) team screen:', tEv ? `content ${tEv[1].content} · cost ${tEv[1].cost} · ${tEv[1].places.map((row) => `[${row.map((p) => (p && p.sure ? N[p.code] : '-')).join(', ')}]`).join(' ')}` : 'not read');
  const saved = tm.ev.find(([t]) => t === 'pve:saved');
  console.log('   saved:', saved ? `${saved[1].created ? 'new setup' : 'updated'} · ${saved[1].content} · ${saved[1].stage} · ${names(saved[1].heroes).join(', ')}` : 'nothing');
  const store = () => lv.evaluate(() => JSON.parse(localStorage.getItem('e7-pve') || 'null'));
  let s = await store();
  const u = s.setups[0];
  console.log('   store:', JSON.stringify({ setups: s.setups.length, content: u.contentId, stage: u.stage, name: u.name, teams: u.teams, from: u.from, key: u.key, seen: u.seen.n }));

  // 3) the same team again (the screen left and opened again), then other screens
  await lv.evaluate(() => window.E7Vision._readers.find((r) => r.id === 'pve-team').idle());
  const again = await show('pve-advent-team-wide.jpg', 'pve:saved');
  const ag = again.ev.find(([t]) => t === 'pve:saved');
  s = await store();
  console.log('3) again:', ag ? `${ag[1].created ? 'new setup' : 'same setup'}, changed ${ag[1].changed}` : 'nothing', '· setups', s.setups.length, '· seen', s.setups[0].seen.n);
  for (const f of ['arena-prep-wide.jpg', 'steam-gw-enemy-wide.jpg', 'gear-weapon-wide.jpg']) {
    const o = await show(f);
    console.log(`   ${f}: events ${JSON.stringify(o.ev.map(([t]) => t))}`);
  }

  // 4) the PvE page
  const pp = await ctx.newPage();
  pp.on('pageerror', (e) => errs.push('pve: ' + e.message));
  reveal(pp);
  await pp.goto(BASE + 'pve.html');
  await pp.click('[data-content=advent]');
  const card = () => pp.evaluate(() => [...document.querySelectorAll('.pve-setup')].map((c) => c.textContent.replace(/\s+/g, ' ').trim().replace(/last \d+ \w+,? \d\d:\d\d/, 'last <date>')));
  console.log('4) PvE page, Advent:', JSON.stringify(await card(), null, 1));
  console.log('   teams on the card:', JSON.stringify(await pp.$$eval('.pve-setup .pve-teamhead', (e) => e.map((x) => x.textContent))));
  // rename the stage with Edit; the team selects keep the three teams
  await pp.click('.pve-setup [data-edit]');
  const form = await pp.evaluate(() => ({ rows: document.querySelectorAll('#pve-team tr').length, teams: [...document.querySelectorAll('#pve-team tr')].map((tr) => `${tr.querySelector('.pve-tm') ? Number(tr.querySelector('.pve-tm').value) + 1 : '-'}:${tr.querySelector('.pve-h').value || '_'}`) }));
  console.log('   edit form:', JSON.stringify(form));
  await pp.fill('#pve-stage', 'Enraged Blazing Emissary · Hell');
  await pp.click('#pve-save');
  await pp.waitForTimeout(200);
  s = JSON.parse(await pp.evaluate(() => localStorage.getItem('e7-pve')));
  console.log('   after renaming:', JSON.stringify({ stage: s.setups[0].stage, from: s.setups[0].from, teams: s.setups[0].teams, seen: s.setups[0].seen.n }));
  // a different team for the same boss and difficulty: the setup follows it and keeps the stage name
  const next = await lv.evaluate(() => {
    const d = { content: 'Advent', cost: 40, places: [[{ code: 'c1001', sure: true, score: 0.9 }, null, null, null], [{ code: 'c1002', sure: true, score: 0.9 }, null, null, null], [{ code: 'c1003', sure: true, score: 0.9 }, null, null, null]] };
    let got = null;
    const off = window.E7Bus.on('pve:saved', (x) => (got = x));
    window.E7Bus.publish('pve:team', d);
    off();
    return got;
  });
  await pp.waitForTimeout(300);
  s = JSON.parse(await pp.evaluate(() => localStorage.getItem('e7-pve')));
  console.log('   another team for that boss:', next ? `created ${next.created}, changed ${next.changed}, stage ${next.stage}` : 'nothing', '· setups', s.setups.length, '·', names(s.setups[0].heroes).join(', '));
  // an unsure hero: nothing is taken
  const unsure = await lv.evaluate(() => {
    let got = null;
    const off = window.E7Bus.on('pve:saved', (x) => (got = x));
    window.E7Bus.publish('pve:team', { content: 'Advent', cost: 40, places: [[{ code: 'c1001', sure: false, score: 0.75 }, null, null, null]] });
    off();
    return got;
  });
  console.log('   a team with an unsure hero:', unsure ? 'taken' : 'not taken');
  console.log('   page after the storage event:', JSON.stringify((await card()).map((c) => c.slice(0, 90))));
  await pp.setViewportSize({ width: 390, height: 800 });
  console.log('   mobile hscroll:', await pp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
  console.log('errors:', errs);
  await b.close();
})();
