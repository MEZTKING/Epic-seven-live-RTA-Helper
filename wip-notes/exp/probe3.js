const L = require('./lib'); const F = require(process.argv[2] + '/js/facefine.js'); const fs = require('fs');
const b2 = fs.readFileSync(__dirname + '/x/i128.bin');
const probe = (file, ri, i, tf) => { const ii = L.meta.icons.findIndex((x) => x.file.includes(file) && x.ri === ri && x.i === i);
  const big = F.shrink(b2.subarray(ii * 65536, (ii + 1) * 65536), 128, 1); const f = F.template(fs.readFileSync(__dirname + '/x/' + tf));
    for (const kind of ['full', 'core']) { let best = [-1]; const buf = new Float32Array(F.MASKS[kind].length * 3);
      for (let k = 0.55; k < 1.7; k += 0.03) for (let dx = -0.4; dx <= 0.4; dx += 0.03) for (let dy = -0.4; dy <= 0.4; dy += 0.03) { F.sampleInto(buf, big, 128, 64 + dx * 32, 64 + dy * 32, k * 32, 32, F.MASKS[kind]); let s = 0; const tv = f[kind]; for (let q = 0; q < buf.length; q++) s += buf[q] * tv[q]; if (s > best[0]) best = [s, k, dx, dy]; }
      console.log(file, tf, kind, best.map((x) => x.toFixed(3)).join(' ')); } };
probe('warfare', 6, 2, 'e7db-chloe.bin'); probe('sets-crop', 2, 11, 'e7db-sba.bin');
