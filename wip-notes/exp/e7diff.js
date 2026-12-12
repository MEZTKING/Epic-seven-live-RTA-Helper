// how different is each epic7db icon from the game / skin / official templates of the same hero?
const L = require('./lib'); const F = require(process.argv[2] + '/js/facefine.js'); const fs = require('fs');
const b = fs.readFileSync(__dirname + '/x/t32.bin'); const eb = fs.readFileSync(__dirname + '/x/e7db32.bin'); const codes = require('./x/e7db32.json');
const up = (px) => { const o = new Uint8Array(128 * 128 * 4); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const sx = Math.floor((x - 32) / 2), sy = Math.floor((y - 32) / 2); if (sx < 0 || sy < 0 || sx > 31 || sy > 31) continue; for (let c = 0; c < 4; c++) o[(y * 128 + x) * 4 + c] = px[(sy * 32 + sx) * 4 + c]; } return o; };
const res = codes.map((code, i) => { const tpl = []; L.meta.tpl.forEach((t, ti) => { if (t.code === code) tpl.push({ code: t.source, source: t.source, fine: F.template(b.subarray(ti * 4096, (ti + 1) * 4096)) }); });
  if (!tpl.length) return { code, s: 0 }; const r = F.match(up(eb.subarray(i * 4096, (i + 1) * 4096)), tpl); return { code, s: r.best ? r.best.score : 0, src: r.best && r.best.code }; });
const h = {}; for (const r of res) { const k = r.s >= 0.98 ? '>=.98' : r.s >= 0.95 ? '.95-.98' : r.s >= 0.9 ? '.90-.95' : r.s >= 0.8 ? '.80-.90' : '<.80'; h[k] = (h[k] || 0) + 1; }
console.log(h); console.log(res.filter((r) => r.s < 0.95).sort((a, b2) => a.s - b2.s).map((r) => `${L.names[r.code]} ${r.s.toFixed(2)}`).join(' · '));
fs.writeFileSync(__dirname + '/x/e7diff.json', JSON.stringify(res));
