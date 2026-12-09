// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh  (needs internet: text reader)
// DEVLOG #131: PvE progress from the owner's REAL screens (no player names on them):
//  1) Expedition: three WANTED posters (area, boss, Completed, the two counts), sweeps, refresh
//  2) Trial of Constellation, Perdition: the 4th boss chosen, not cleared; then the 1st boss (Magnar): CLEAR
//  3) other screens (Advent team / difficulty, an arena set-up, a Guild War enemy) give none of these events
//  4) the PvE page: the Progress card; naming a boss; the name comes back by the picture when the boss is seen again
const __path = require('path');
const __fs = require('fs');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const FX = __path.join(__dirname, '..', 'fixtures', 'screens');
const { chromium } = require('playwright');
const { autoAsk, ask } = require('./_ask.js');
const dataUrl = (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,` + __fs.readFileSync(__path.join(FX, f)).toString('base64');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  const errs = [];
  const lv = await ctx.newPage();
  lv.on('pageerror', (e) => errs.push('live: ' + e.message));
  await lv.goto(BASE + 'live.html');
  await lv.evaluate(() => localStorage.removeItem('e7-pve-progress'));
  const EV = ['pve:expedition', 'pve:boss', 'pve:progress', 'pve:stage', 'pve:team'];
  const show = (file, until) =>
    lv.evaluate(
      async ([url, until, EV]) => {
        const im = new Image();
        await new Promise((r) => { im.onload = r; im.src = url; });
        window.E7Vision._useSource(im);
        for (const id of ['pve-expedition', 'pve-constellation', 'pve-team', 'pve-stage']) window.E7Vision._readers.find((r) => r.id === id).idle();
        const ev = [];
        const offs = EV.map((t) => window.E7Bus.on(t, (d) => ev.push([t, d])));
        const re = until ? new RegExp(until) : null;
        for (let i = 0; i < (re ? 30 : 5); i++) {
          await window.E7Vision.tick(true);
          if (re && ev.some(([t]) => re.test(t))) break;
          await new Promise((r) => setTimeout(r, re ? 700 : 300));
        }
        await new Promise((r) => setTimeout(r, 100));
        offs.forEach((o) => o());
        return { ev, notes: window.E7Vision._readers.filter((q) => /^pve-(exp|con)/.test(q.id)).map((q) => `${q.id}: ${q.note}`) };
      },
      [dataUrl(file), until || '', EV],
    );
  const prog = () => lv.evaluate(() => JSON.parse(localStorage.getItem('e7-pve-progress') || 'null'));

  // 1) Expedition
  const ex = await show('pve-expedition-wide.jpg', 'pve:progress');
  let p = await prog();
  const e = p && p.expedition;
  console.log('1) expedition events:', JSON.stringify(ex.ev.map(([t]) => t)));
  console.log('   posters:', e ? JSON.stringify(e.posters) : 'none');
  console.log('   sweeps:', e && `friends ${e.sweepFriends}, mine ${e.sweepMine} · refresh in ${e.refreshAt ? Math.round((e.refreshAt - e.at) / 3600e3) : '?'} h · period ${e.periodLeft}`);

  // 2) Trial of Constellation
  const c1 = await show('pve-constellation-wide.jpg', 'pve:progress');
  const b1 = c1.ev.find(([t]) => t === 'pve:boss');
  console.log('2) constellation:', b1 ? JSON.stringify({ diff: b1[1].diff, slot: b1[1].slot, clear: b1[1].clear, other: b1[1].other, pic: b1[1].pic.slice(0, 23), q: !!b1[1].q }) : 'not read', '\n  ', c1.notes.join('\n   '));
  const c2 = await show('pve-constellation-clear-wide.jpg', 'pve:progress');
  const b2 = c2.ev.find(([t]) => t === 'pve:boss');
  console.log('   with Magnar done:', b2 ? JSON.stringify({ diff: b2[1].diff, slot: b2[1].slot, clear: b2[1].clear, other: b2[1].other }) : 'not read');
  p = await prog();
  console.log('   kept:', JSON.stringify(p.bosses.map((x) => `${x.diff} boss ${x.slot + 1}: ${x.clear ? 'CLEAR' : 'not yet'}${x.pic ? ' (picture)' : ''}`)));

  // 3) other screens
  for (const f of ['pve-advent-team-wide.jpg', 'pve-advent-stage-wide.jpg', 'arena-prep-wide.jpg', 'steam-gw-enemy-wide.jpg']) {
    const o = await show(f);
    console.log(`3) ${f}: ${JSON.stringify(o.ev.map(([t]) => t).filter((t) => /expedition|boss|progress/.test(t)))}`);
  }

  // 4) the PvE page
  const pp = await ctx.newPage();
  pp.on('pageerror', (x) => errs.push('pve: ' + x.message));
  await pp.goto(BASE + 'pve.html');
  const card = () => pp.evaluate(() => { const el = document.querySelector('#pve-progress'); return el.classList.contains('hidden') ? 'hidden' : el.innerText.replace(/\s+/g, ' ').trim().replace(/seen \d+ min ago|seen just now/g, 'seen <when>'); });
  console.log('4) Progress card:', await card());
  await ask(pp, ['Magnar']);
  await pp.click('.pve-con .pve-boss[data-slot="0"] [data-name-boss]');
  await pp.waitForTimeout(300);
  console.log('   named:', JSON.stringify(await pp.$$eval('.pve-boss-name', (e) => e.map((x) => x.textContent))));
  // the same boss seen again after a new cycle (its record gone): the name comes back by the picture
  await lv.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('e7-pve-progress'));
    p.bosses = p.bosses.filter((b) => b.slot !== 0);
    localStorage.setItem('e7-pve-progress', JSON.stringify(p));
  });
  const c3 = await show('pve-constellation-clear-wide.jpg', 'pve:progress');
  const b3 = c3.ev.find(([t]) => t === 'pve:boss');
  console.log('   seen again:', b3 ? `name "${b3[1].name}", clear ${b3[1].clear}` : 'not read');
  // a different picture at that place: a new boss (record replaced, name not carried over)
  const other = await lv.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('e7-pve-progress'));
    const b4 = p.bosses.find((b) => b.slot === 3);
    const b0 = p.bosses.find((b) => b.slot === 0);
    b0.q = b4.q; // pretend the picture kept at place 1 was another boss's
    localStorage.setItem('e7-pve-progress', JSON.stringify(p));
  });
  const c4 = await show('pve-constellation-clear-wide.jpg', 'pve:progress');
  const b4 = c4.ev.find(([t]) => t === 'pve:boss');
  console.log('   another picture kept at that place:', b4 ? `other ${b4[1].other}` : 'not read', other === undefined ? '' : '');
  await pp.waitForTimeout(300);
  console.log('   card after:', JSON.stringify(await pp.$$eval('.pve-boss', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').trim()))));
  await pp.setViewportSize({ width: 390, height: 800 });
  console.log('   mobile hscroll:', await pp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
  console.log('errors:', errs);
  await b.close();
})();
