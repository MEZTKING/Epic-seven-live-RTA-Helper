const fs = require('fs'), zlib = require('zlib');
const D = __dirname + '/x/';
const meta = JSON.parse(fs.readFileSync(D + 'meta.json'));
const tb = fs.readFileSync(D + 'tpl.bin'), ib = fs.readFileSync(D + 'icons.bin');
const TS = 112, IS = 192;
meta.tpl.forEach((t, i) => { t.px = tb.subarray(i * TS * TS * 4, (i + 1) * TS * TS * 4); });
meta.icons.forEach((t, i) => { t.px = ib.subarray(i * IS * IS * 4, (i + 1) * IS * IS * 4); });
function crc(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function png(w, h, rgba) { const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); }
// area-ish resample: sample window (sx,sy,sw,sh) of src (S×S RGBA) to n×n, box filter
function resample(px, S, sx, sy, sw, sh, n) {
  const out = new Float32Array(n * n * 3); const step = sw / n; const k = Math.max(1, Math.ceil(step)); 
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let r = 0, g = 0, b = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const fx = sx + (x + (i + 0.5) / k) * step - 0.5, fy = sy + (y + (j + 0.5) / k) * (sh / n) - 0.5;
      let x0 = Math.floor(fx), y0 = Math.floor(fy); const ax = fx - x0, ay = fy - y0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = x0 + dx, yy = y0 + dy; const w = (dx ? ax : 1 - ax) * (dy ? ay : 1 - ay); if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue; const p = (yy * S + xx) * 4; r += w * px[p]; g += w * px[p + 1]; b += w * px[p + 2]; } }
    const o = (y * n + x) * 3; out[o] = r / (k * k); out[o + 1] = g / (k * k); out[o + 2] = b / (k * k); }
  return out; }
module.exports = { meta, TS, IS, png, resample, names: meta.names };
