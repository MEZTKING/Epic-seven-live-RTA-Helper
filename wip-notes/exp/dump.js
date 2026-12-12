// Dumps raw pixels for offline experiments: every template picture (112x112 RGBA) and every fixture icon
// (a 2x-rect window at native scale). node wip-notes/dump.js <root> <outdir>
const { chromium } = require('playwright');
const fs = require('fs');
const ROOT = process.argv[2]; const OUT = process.argv[3];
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
  });
  const jobs = await g.evaluate(() => {
    const R = RTARoster, S = RTASources, L = S.widePortraits || {}; const GAME = new Set(L.icons || []); const SK = L.iconSkins || {};
    const jobs = [];
    for (const h of S.allHeroes) {
      if (GAME.has(h.code)) jobs.push({ code: h.code, url: R.GAME_ICON_URL(h.code), source: 'game' });
      for (const nn of SK[h.code] || []) jobs.push({ code: h.code, url: R.GAME_ICON_URL(`${h.code}_s${nn}`), source: 'skin' });
      jobs.push({ code: h.code, url: R.PORTRAIT_URL_CORS(h.code), source: 'official' });
    }
    return jobs;
  });
  console.log('jobs', jobs.length);
  const meta = []; const fd = fs.openSync(OUT + '/tpl.bin', 'w');
  for (let i = 0; i < jobs.length; i += 40) {
    const part = jobs.slice(i, i + 40);
    const res = await g.evaluate(async (part) => {
      const out = [];
      await Promise.all(part.map((j, k) => new Promise((res) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 112; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 112, 112); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 112, 112); const d = x.getImageData(0, 0, 112, 112).data; let s = ''; for (let q = 0; q < d.length; q++) s += String.fromCharCode(d[q]); out[k] = { w: im.naturalWidth, h: im.naturalHeight, b: btoa(s) }; res(); }; im.onerror = () => { out[k] = null; res(); }; im.src = j.url; })));
      return out;
    }, part);
    res.forEach((r, k) => { if (!r) return; meta.push({ ...part[k], w: r.w, h: r.h }); fs.writeSync(fd, Buffer.from(r.b, 'base64')); });
    process.stdout.write('.');
  }
  fs.closeSync(fd);
  const names = await g.evaluate(() => Object.fromEntries(RTASources.allHeroes.map((h) => [h.code, h.name])));
  const icons = []; const fi = fs.openSync(OUT + '/icons.bin', 'w');
  for (const [file, id] of [['tierlist-sets-crop.jpg', 'builtin-new-sets-2026-12'], ['tierlist-riposte-reversal.jpg', 'builtin-riposte-reversal-2026-12'], ['tierlist-warfare-pursuit.jpg', 'builtin-warfare-pursuit-2026-12'], ['tierlist-sets-frame.jpg', 'builtin-new-sets-2026-12']]) {
    const buf = fs.readFileSync(FIX + file).toString('base64');
    const list = await g.evaluate(async ({ buf, id }) => {
      const img = new Image(); img.src = 'data:image/jpeg;base64,' + buf; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; cv.getContext('2d').drawImage(img, 0, 0);
      const found = E7TierPic.find(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height));
      const want = E7SetTiers.BUILTIN.find((l) => l.id === id).rows; const out = [];
      const S = 192; const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      found.rows.forEach((r, ri) => r.icons.forEach((rect, i) => {
        const half = Math.min(rect.w, rect.h); const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
        x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.drawImage(cv, cx - half, cy - half, 2 * half, 2 * half, 0, 0, S, S);
        const d = x.getImageData(0, 0, S, S).data; let s = ''; for (let q = 0; q < d.length; q++) s += String.fromCharCode(d[q]);
        out.push({ ri, i, rect, right: want[ri] && want[ri].heroes[i], b: btoa(s) });
      }));
      return out;
    }, { buf, id });
    for (const x of list) { fs.writeSync(fi, Buffer.from(x.b, 'base64')); delete x.b; x.file = file; icons.push(x); }
  }
  fs.closeSync(fi);
  fs.writeFileSync(OUT + '/meta.json', JSON.stringify({ tpl: meta, icons, names }));
  console.log('\ntpl', meta.length, 'icons', icons.length);
  await b.close();
})();
