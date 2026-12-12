// Usage: node wip-notes/diag-fine.js <repo root served on port 8799>
// The tier-list fixtures through the fine matcher (js/facefine.js), as the app does it. Per picture: right / sure /
// sure-but-wrong, time; the same without the bundled epic7db icons; and a leave-one-out check: with the right hero's
// pictures taken away, is the matcher ever sure of someone else?
const { chromium } = require('playwright');
const ROOT = process.argv[2] || process.cwd();
const FIX = ROOT + '/tests/fixtures/screens/';
(async () => {
  const b = await chromium.launch();
  const g = await (await b.newContext({ viewport: { width: 1300, height: 950 } })).newPage();
  g.on('pageerror', (e) => console.log('ERR', e.message));
  await g.goto('http://localhost:8799/gear.html');
  await g.waitForTimeout(500);
  const t0 = Date.now();
  await g.evaluate(async () => {
    const load = (s) => new Promise((r, j) => { const e = document.createElement('script'); e.src = s; e.onload = r; e.onerror = j; document.head.appendChild(e); });
    for (const s of ['js/faces.js', 'js/facefine.js', 'js/sources/wide-portraits.js', 'js/sources/epic7db-icons.js', 'js/vision/icons.js']) if (![...document.scripts].some((x) => x.getAttribute('src') === s)) await load(s);
    await E7Icons.loadFine();
  });
  console.log('templates loaded in', Date.now() - t0, 'ms:', await g.evaluate(() => { const c = {}; for (const t of E7Icons.fine()) c[t.source + (t.skin ? ' (skin)' : '')] = (c[t.source + (t.skin ? ' (skin)' : '')] || 0) + 1; return JSON.stringify(c); }));
  for (const [file, id] of [['tierlist-sets-crop.jpg', 'builtin-new-sets-2026-12'], ['tierlist-sets-frame.jpg', 'builtin-new-sets-2026-12'], ['tierlist-riposte-reversal.jpg', 'builtin-riposte-reversal-2026-12'], ['tierlist-warfare-pursuit.jpg', 'builtin-warfare-pursuit-2026-12']]) {
    const buf = require('fs').readFileSync(FIX + file).toString('base64');
    const out = await g.evaluate(async ({ buf, id }) => {
      const img = new Image(); img.src = 'data:image/jpeg;base64,' + buf; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; cv.getContext('2d').drawImage(img, 0, 0);
      const found = E7TierPic.find(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height));
      const FF = E7FaceFine; const want = E7SetTiers.BUILTIN.find((l) => l.id === id).rows;
      const H = RTASources.allHeroes; const nm = (c) => (H.find((h) => h.code === c) || {}).name || c;
      const all = E7Icons.fine(); const noDb = all.filter((t) => t.source !== 'epic7db');
      const run = (tpl, leaveOut) => { const st = { n: 0, right: 0, sure: 0, sureWrong: 0, minScore: 9, minLead: 9, maxOther: 0, lines: [], ms: 0 };
        found.rows.forEach((r, ri) => r.icons.forEach((rect, i) => { const right = want[ri] && want[ri].heroes[i]; if (!right) return;
          const use = leaveOut ? tpl.filter((t) => nm(t.code) !== nm(right)) : tpl;
          const t1 = performance.now(); const k = FF.match(FF.patchOf(cv, rect), use, { group: nm }); st.ms += performance.now() - t1;
          const ok = nm(k.best.code) === nm(right); const sure = FF.isSure(k); st.n++; if (ok) st.right++; if (ok && sure) st.sure++; if (!ok && sure) st.sureWrong++;
          if (ok) { st.minScore = Math.min(st.minScore, k.best.score); st.minLead = Math.min(st.minLead, k.lead); st.maxOther = Math.max(st.maxOther, k.second.score); } else st.maxOther = Math.max(st.maxOther, k.best.score);
          if (!leaveOut && (!ok || !sure)) st.lines.push(`r${ri + 1}#${i + 1} right=${nm(right)} sure=${sure} | ${k.ranked.slice(0, 3).map((x) => `${nm(x.code)} ${x.score.toFixed(3)} ${x.source} ${x.kind}`).join(' | ')}`);
          if (leaveOut && sure) st.lines.push(`r${ri + 1}#${i + 1} without ${nm(right)}: SURE of ${nm(k.best.code)} ${k.best.score.toFixed(3)} lead ${k.lead.toFixed(3)}`); }));
        return st; };
      const size = found.rows[0].icons[0].w;
      return { size, a: run(all), b: run(noDb), c: run(all, true) };
    }, { buf, id });
    const line = (s) => `${s.right} right, ${s.sure} right and sure, ${s.sureWrong} sure but wrong of ${s.n}; lowest right score ${s.minScore.toFixed(3)}, lowest lead ${s.minLead.toFixed(3)}, best other hero ${s.maxOther.toFixed(3)}; ${Math.round(s.ms)} ms (${Math.round(s.ms / s.n)} per icon)`;
    console.log(`== ${file} (icons ${out.size} px)`);
    console.log('  all templates:    ', line(out.a)); for (const l of out.a.lines) console.log('     ' + l);
    console.log('  without epic7db:  ', line(out.b)); for (const l of out.b.lines) console.log('     ' + l);
    console.log(`  leave-one-out:     sure of another hero ${out.c.sureWrong} of ${out.c.n}; best other hero ${out.c.maxOther.toFixed(3)}`); for (const l of out.c.lines) console.log('     ' + l);
  }
  await b.close();
})();
