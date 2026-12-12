const L = require('./lib'); const W = process.argv[2]; delete require.cache; const F = require(W + '/js/facefine.js'); const fs = require('fs');
const toRGBA = (f, n) => { const o = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) { o[i * 4] = f[i * 3]; o[i * 4 + 1] = f[i * 3 + 1]; o[i * 4 + 2] = f[i * 3 + 2]; } return o; };
let T, I;
if (fs.existsSync(__dirname + '/x/t32.bin')) { const b = fs.readFileSync(__dirname + '/x/t32.bin'); T = L.meta.tpl.map((t, i) => b.subarray(i * 4096, (i + 1) * 4096)); const b2 = fs.readFileSync(__dirname + '/x/i128.bin'); I = L.meta.icons.map((t, i) => b2.subarray(i * 65536, (i + 1) * 65536)); }
else { T = L.meta.tpl.map((t) => Buffer.from(toRGBA(L.resample(t.px, 112, 0, 0, 112, 112, 32), 32))); I = L.meta.icons.map((ic) => Buffer.from(toRGBA(L.resample(ic.px, L.IS, 0, 0, L.IS, L.IS, 128), 128))); fs.writeFileSync(__dirname + '/x/t32.bin', Buffer.concat(T)); fs.writeFileSync(__dirname + '/x/i128.bin', Buffer.concat(I)); }
const tpl = L.meta.tpl.map((t, i) => ({ code: t.code, source: t.source, fine: F.template(T[i]) }));
if (process.env.E7DB) { const eb = fs.readFileSync(__dirname + '/x/e7db32.bin'); require('./x/e7db32.json').forEach((c, i) => tpl.push({ code: c, source: 'epic7db', fine: F.template(eb.subarray(i * 4096, (i + 1) * 4096)) })); if (process.env.E7DB === 'only') tpl.splice(0, L.meta.tpl.length); }
const t0 = Date.now();
const G = (ks, n, st) => { const o = []; for (const k of ks) for (let dx = -n; dx <= n; dx++) for (let dy = -n; dy <= n; dy++) o.push({ k, dx: dx * st, dy: dy * st }); return o; };
const cfg = process.env.CFG ? JSON.parse(process.env.CFG) : {};
const coarse = cfg.f ? { full: G(cfg.f, cfg.n, cfg.st), core: G(cfg.c, cfg.n, cfg.st) } : undefined;
if (process.env.HALF) I = I.map((px) => { const s = F.shrink(px, 128, +process.env.HALF); const m = 128 / +process.env.HALF; const o = Buffer.alloc(65536); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const sx = Math.floor(x * m / 128), sy = Math.floor(y * m / 128); for (let c = 0; c < 3; c++) o[(y * 128 + x) * 4 + c] = s[(sy * m + sx) * 3 + c]; } return o; });
const story = (c) => c; 
const res = L.meta.icons.map((ic, i) => F.match(I[i], tpl, { coarse, short: cfg.short, group: (c) => L.names[c] }));
const ms = Date.now() - t0;
const rows = L.meta.icons.map((ic, i) => ({ ic, r: res[i], ok: L.names[res[i].best.code] === L.names[ic.right] })).filter((x) => x.ic.right);
const nm = (c) => L.names[c];
console.log(`ms=${ms} per icon ${(ms / res.length).toFixed(0)}`);
for (const f of [...new Set(L.meta.icons.map((x) => x.file))]) { const rs = rows.filter((x) => x.ic.file === f); console.log(f, 'n', rs.length, 'right', rs.filter((x) => x.ok).length, 'minScoreRight', Math.min(...rs.filter((x) => x.ok).map((x) => x.r.best.score)).toFixed(3), 'minLeadRight', Math.min(...rs.filter((x) => x.ok).map((x) => x.r.lead)).toFixed(3)); }
console.log('sure&right', rows.filter((x) => x.ok && F.isSure(x.r)).length, 'sure&wrong', rows.filter((x) => !x.ok && F.isSure(x.r)).length, 'of', rows.length);
console.log('wrong:', rows.filter((x) => !x.ok).map((x) => `${x.ic.file.slice(9, 16)} ${nm(x.ic.right)}(rank ${x.r.ranked.findIndex((q) => q.code === x.ic.right)}) → ${nm(x.r.best.code)} ${x.r.best.score.toFixed(3)}/${x.r.lead.toFixed(3)} ${x.r.best.kind}`).join(' · '));
console.log('right, lowest lead:', rows.filter((x) => x.ok).sort((a, b) => a.r.lead - b.r.lead).slice(0, 10).map((x) => `${nm(x.ic.right)} ${x.r.best.score.toFixed(3)}/${x.r.lead.toFixed(3)} ${x.r.best.kind} k=${x.r.best.k.toFixed(2)} (${nm(x.r.second.code)})`).join(' · '));
console.log('right, lowest score:', rows.filter((x) => x.ok).sort((a, b) => a.r.best.score - b.r.best.score).slice(0, 10).map((x) => `${nm(x.ic.right)} ${x.r.best.score.toFixed(3)}/${x.r.lead.toFixed(3)} ${x.r.best.kind} k=${x.r.best.k.toFixed(2)}`).join(' · '));
const ks = rows.filter((x) => x.ok).map((x) => x.r.best); const st = (a) => `${Math.min(...a).toFixed(2)}..${Math.max(...a).toFixed(2)}`;
console.log('k', st(ks.map((x) => x.k)), 'dx', st(ks.map((x) => x.dx)), 'dy', st(ks.map((x) => x.dy)), 'core', ks.filter((x) => x.kind === 'core').length, 'sources', JSON.stringify(ks.reduce((a, x) => (a[x.source] = (a[x.source] || 0) + 1, a), {})));
console.log('second-best scores (max):', rows.filter((x) => x.ok).sort((a, b) => b.r.second.score - a.r.second.score).slice(0, 6).map((x) => `${nm(x.ic.right)}: ${nm(x.r.second.code)} ${x.r.second.score.toFixed(3)}`).join(' · '));
