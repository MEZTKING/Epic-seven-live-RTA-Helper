// Usage: node diag.js <repo root served on port 8799>
// For every icon on the tier-list fixtures: the right answer (E7SetTiers.BUILTIN), whether the app's matcher is sure,
// and the top 3 candidates (game icons + skins + official site icons). Prints only unsure or wrong icons.
const { chromium } = require('playwright');
const ROOT = process.argv[2] || process.cwd();
const FIX = ROOT + '/tests/fixtures/screens/';
(async () => {
  const b = await chromium.launch();
  const g = await (await b.newContext({ viewport: { width: 1300, height: 950 } })).newPage();
  g.on('pageerror', (e) => console.log('ERR', e.message));
  await g.goto('http://localhost:8799/gear.html');
  await g.waitForTimeout(500);
  await g.evaluate(async () => {
    const load = (s) => new Promise((r, j) => { const e = document.createElement('script'); e.src = s; e.onload = r; e.onerror = j; document.head.appendChild(e); });
    for (const s of ['js/faces.js', 'js/sources/wide-portraits.js', 'js/vision/icons.js']) if (![...document.scripts].some((x) => x.getAttribute('src') === s)) await load(s);
    await E7Icons.load(); await E7Icons.loadOfficial();
  });
  for (const [file, id] of [['tierlist-sets-crop.jpg', 'builtin-new-sets-2026-12'], ['tierlist-riposte-reversal.jpg', 'builtin-riposte-reversal-2026-12'], ['tierlist-warfare-pursuit.jpg', 'builtin-warfare-pursuit-2026-12']]) {
    const buf = require('fs').readFileSync(FIX + file).toString('base64');
    const list = await g.evaluate(async ({ buf, id }) => {
      const img = new Image(); img.src = 'data:image/jpeg;base64,' + buf; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; cv.getContext('2d').drawImage(img, 0, 0);
      const found = E7TierPic.find(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height));
      const F = RTAFaces; const want = E7SetTiers.BUILTIN.find((l) => l.id === id).rows;
      const H = RTASources.allHeroes; const nm = (c) => (H.find((h) => h.code === c) || {}).name || c;
      const tpl = E7Icons.all().concat(E7Icons.official());
      const dot = (a, b2) => { let d = 0; for (let q = 0; q < a.length; q++) d += a[q] * b2[q]; return d; };
      const out = [];
      found.rows.forEach((r, ri) => r.icons.forEach((rect, i) => {
        const faces = F.fromRect(cv, rect, F.WIDE_VARIANTS);
        const right = want[ri] && want[ri].heroes[i];
        const k = F.classify(faces, tpl);
        const byCode = new Map();
        for (const t of tpl) { let s = -1; for (const f of faces) if (f.energy >= 6) s = Math.max(s, dot(f.vec, t.vec)); const c = byCode.get(t.code); if (!c || s > c.s) byCode.set(t.code, { s, src: t.source }); }
        const rk = [...byCode.entries()].sort((a, b2) => b2[1].s - a[1].s);
        const pos = rk.findIndex(([c]) => c === right);
        out.push({ ri, i, right: right ? nm(right) : '-', rightCode: right, conf: F.isConfident(k), top: rk.slice(0, 3).map(([c, x]) => `${nm(c)}(${c}) ${x.s.toFixed(3)} ${x.src}`), rightRank: pos, rightScore: pos >= 0 ? rk[pos][1].s.toFixed(3) : null });
      }));
      return out;
    }, { buf, id });
    const bad = list.filter((x) => !x.conf || (x.rightCode && x.top[0].indexOf(`(${x.rightCode})`) < 0));
    console.log(`== ${file}: ${list.length} icons, ${bad.length} unsure or wrong`);
    for (const x of bad) console.log(`r${x.ri + 1}#${x.i + 1} right=${x.right} rank=${x.rightRank} ${x.rightScore} sure=${x.conf} | ${x.top.join(' | ')}`);
  }
  await b.close();
})();
