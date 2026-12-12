const L = require('./lib'); const fs = require('fs');
const want = [['sets-crop',2,11,['c2048']],['sets-frame',2,11,['c2048']],['warfare',6,2,['c1049']]];
const C = 336, cols = 4; const W = C * cols, H = C * want.length; const img = new Uint8Array(W * H * 4).fill(255);
const put = (px, S, x0, y0, sw, cx, cy) => { for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const sx = Math.min(S-1,Math.floor(x0 + x * sw / C)), sy = Math.min(S-1,Math.floor(y0 + y * sw / C)); const p = (sy * S + sx) * 4, o = ((cy * C + y) * W + cx * C + x) * 4; img[o] = px[p]; img[o + 1] = px[p + 1]; img[o + 2] = px[p + 2]; img[o+3]=255; } };
want.forEach(([f, ri, i, codes], row) => { const ic = L.meta.icons.find((x) => x.file.includes(f) && x.ri === ri && x.i === i); put(ic.px, L.IS, 40, 40, 112, 0, row); let c = 1; for (const code of codes) for (const t of L.meta.tpl.filter((t) => t.code === code)) if (c < cols) put(t.px, L.TS, 0,0,112, c++, row); });
fs.writeFileSync(__dirname + '/sheet2.png', L.png(W, H, img));
