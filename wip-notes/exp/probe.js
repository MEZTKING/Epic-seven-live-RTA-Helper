const L = require('./lib'); const F = require(process.argv[2] + '/js/facefine.js'); const fs = require('fs');
const b = fs.readFileSync(__dirname + '/x/t32.bin'); const b2 = fs.readFileSync(__dirname + '/x/i128.bin');
const probe = (file, ri, i, code) => { const ii = L.meta.icons.findIndex((x) => x.file.includes(file) && x.ri === ri && x.i === i);
  const big = F.shrink(b2.subarray(ii * 65536, (ii + 1) * 65536), 128, 1);
  L.meta.tpl.forEach((t, ti) => { if (t.code !== code) return; const f = F.template(b.subarray(ti * 4096, (ti + 1) * 4096));
    for (const kind of ['full', 'core']) { let best = [-1]; const buf = new Float32Array(F.MASKS[kind].length * 3);
      for (let k = 0.55; k < 1.7; k += 0.03) for (let dx = -0.4; dx <= 0.4; dx += 0.03) for (let dy = -0.4; dy <= 0.4; dy += 0.03) { F.sampleInto(buf, big, 128, 64 + dx * 32, 64 + dy * 32, k * 32, 32, F.MASKS[kind]); let s = 0; const tv = f[kind]; for (let q = 0; q < buf.length; q++) s += buf[q] * tv[q]; if (s > best[0]) best = [s, k, dx, dy]; }
      console.log(file, L.names[code], t.source, kind, best.map((x) => x.toFixed(3)).join(' ')); } }); };
probe('warfare', 6, 2, 'c1049'); probe('sets-crop', 2, 11, 'c2048'); probe('sets-crop', 2, 11, 'c3052');
