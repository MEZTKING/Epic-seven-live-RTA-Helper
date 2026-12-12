// Unit tests for js/tierpic.js (DEVLOG #134): finding the rows and hero icons of a tier-list picture, reading labels.
// The real pictures (tests/fixtures/screens/tierlist-*.jpg) are read in the browser test tests/e2e/gear-tierpic.e2e.js;
// here a picture is drawn: a pastel label column, round "icons" full of detail, a blurred-looking background.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/tierpic.js');
const G = require('../js/gear.js');

function picture({ W = 1200, H = 420, rows, extra, noise = 0 }) {
  const data = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const put = (x, y, c) => {
    const i = (y * W + x) * 4;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
    data[i + 3] = 255;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, [24 + noise * rnd(), 26 + noise * rnd(), 34 + noise * rnd()]);
  const rowH = Math.floor(H / rows.length);
  const R = 46;
  const icon = (cx, cy) => {
    for (let y = cy - R; y <= cy + R; y++)
      for (let x = cx - R; x <= cx + R; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > R * R) continue;
        const v = ((x >> 2) + (y >> 3)) % 2 ? 230 : 60; // stripes: lots of detail, like a face
        put(x, y, [v, (v + x) % 255, (v * 3 + y) % 255]);
      }
  };
  rows.forEach((r, k) => {
    const y0 = k * rowH;
    for (let y = y0 + 2; y < y0 + rowH - 2; y++) for (let x = 10; x < 150; x++) put(x, y, r.color);
    // three lines of dark "text" in the label
    for (const ty of [0.3, 0.5, 0.7]) for (let y = y0 + Math.round(rowH * ty) - 4; y < y0 + Math.round(rowH * ty) + 4; y++) for (let x = 40; x < 120; x++) if ((x >> 1) % 3) put(x, y, [40, 40, 40]);
    for (let i = 0; i < r.icons; i++) icon(156 + R + i * 100, y0 + rowH / 2);
  });
  if (extra) icon(extra.x, extra.y);
  return { width: W, height: H, data };
}

test('rows by label colour, icons packed from the left, the first empty place ends a row', () => {
  const img = picture({ rows: [{ color: [245, 140, 140], icons: 3 }, { color: [250, 250, 170], icons: 5 }], extra: { x: 1100, y: 105 } });
  const t = P.find(img);
  assert.ok(t);
  assert.ok(t.label.x0 >= 8 && t.label.x0 <= 12 && t.label.x1 >= 147 && t.label.x1 <= 151, JSON.stringify(t.label));
  assert.equal(t.rows.length, 2);
  assert.deepEqual(t.rows.map((r) => r.icons.length), [3, 5], 'the lone icon far right (a camera, the unranked pool) is not taken');
  assert.ok(Math.abs(t.pitch - 100) <= 3, `pitch ${t.pitch}`);
  t.rows.forEach((r, k) =>
    r.icons.forEach((ic, i) => {
      const cx = ic.x + ic.w / 2;
      const cy = ic.y + ic.h / 2;
      assert.ok(Math.abs(cx - (202 + i * 100)) <= 6, `row ${k + 1} icon ${i + 1} x ${cx}`);
      assert.ok(Math.abs(cy - (k * 210 + 105)) <= 6, `row ${k + 1} icon ${i + 1} y ${cy}`);
      assert.ok(ic.w >= 86 && ic.w <= 106, `size ${ic.w}`);
    }),
  );
  assert.ok(t.rows[0].label.y <= 4 && t.rows[1].label.y >= 205, 'label boxes per row');
});

test('a background with some detail of its own (DEVLOG #134, third picture) does not make the icons look bigger', () => {
  const t = P.find(picture({ rows: [{ color: [245, 140, 140], icons: 4 }, { color: [250, 210, 150], icons: 2 }], noise: 14 }));
  assert.deepEqual(t.rows.map((r) => r.icons.length), [4, 2]);
  assert.ok(t.size >= 86 && t.size <= 106, `size ${t.size}`);
});

test('no label column: nothing found', () => {
  const img = picture({ rows: [{ color: [40, 40, 40], icons: 3 }] });
  assert.equal(P.find(img), null);
});

test('labels: set, what for and how good, as the pictures write them', () => {
  const L = (t) => P.parseLabel(t, G.SETS);
  assert.deepEqual(L('WEAKENING Good RTA'), { set: 'WeakeningSet', use: 'rta', grade: 'good' });
  assert.deepEqual(L('WEAKENING GW, Niche, or Cope'), { set: 'WeakeningSet', use: 'gw', grade: 'niche' });
  assert.deepEqual(L('FERVOR\nGood\nPVE'), { set: 'FervorSet', use: 'pve', grade: 'good' });
  assert.deepEqual(L('RIPOSTE BIS'), { set: 'RiposteSet', use: null, grade: 'top' });
  assert.deepEqual(L('REVERSAL Can Be Good'), { set: 'ReversalSet', use: null, grade: 'good' });
  assert.deepEqual(L('REVERSAL Niche/Tech or copium'), { set: 'ReversalSet', use: null, grade: 'niche' });
  assert.deepEqual(L('Warfare Set Can be used'), { set: 'WarfareSet', use: null, grade: 'niche' });
  assert.deepEqual(L('Pursuit usable due to artifact'), { set: 'PursuitSet', use: null, grade: 'niche' });
  assert.deepEqual(L('Pursuit Set Special Tech or MLM'), { set: 'PursuitSet', use: null, grade: 'niche' });
  // DEVLOG #137: heroes who trigger the set for teammates
  assert.deepEqual(L('Give effect that procs the set'), { set: null, use: null, grade: 'helps' });
  assert.deepEqual(L('Pursuit: gives effect that triggers it'), { set: 'PursuitSet', use: null, grade: 'helps' });
  assert.deepEqual(L('Speed set - avoid in arena'), { set: 'SpeedSet', use: 'rta', grade: 'avoid' });
  assert.deepEqual(L(''), { set: null, use: null, grade: null });
});
