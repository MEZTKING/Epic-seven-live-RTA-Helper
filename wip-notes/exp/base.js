// stage 1 offline: baseline matcher, saves per icon the ranked codes + best variant per template
const L = require('./lib'); const F = require(process.argv[2] + '/js/faces.js'); const fs = require('fs');
const toRGBA = (f, n) => { const o = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) { o[i * 4] = f[i * 3]; o[i * 4 + 1] = f[i * 3 + 1]; o[i * 4 + 2] = f[i * 3 + 2]; } return o; };
const w = F.PORTRAIT_WINDOW;
const T = L.meta.tpl.map((t) => ({ code: t.code, source: t.source, vec: F.vector(toRGBA(L.resample(t.px, L.TS, (w.cx - w.half) * 112, (w.cy - w.half) * 112, 112, 112, 32), 32)).vec }));
const out = [];
const t0 = Date.now();
for (const ic of L.meta.icons) {
  // window is 2*size → rect half = IS/4
  const half = L.IS / 4, c = L.IS / 2;
  const faces = F.WIDE_VARIANTS.map((v) => { const h = half * v.k; return F.vector(toRGBA(L.resample(ic.px, L.IS, c + v.dx * half - h, c + v.dy * half - h, 2 * h, 2 * h, 32), 32)); });
  const per = T.map((t) => { let s = -1, bi = 0; faces.forEach((f, i) => { if (f.energy < 6) return; let d = 0; for (let q = 0; q < t.vec.length; q++) d += f.vec[q] * t.vec[q]; if (d > s) { s = d; bi = i; } }); return [s, bi]; });
  out.push(per);
}
console.log('ms', Date.now() - t0);
fs.writeFileSync(__dirname + '/x/base.json', JSON.stringify(out.map((p) => p.map(([s, b]) => [Math.round(s * 1e4) / 1e4, b]))));
