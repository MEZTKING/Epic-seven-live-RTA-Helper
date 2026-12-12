/*
 * Reading a TIER LIST PICTURE (DEVLOG #134): the rows and the hero circles of a picture like the ones tier-list sites
 * and videos show (a coloured label column on the left, round hero icons packed from the left in each row).
 *
 *   find({ width, height, data })  ->  { label: { x0, x1 }, pitch, size, rows: [{ y0, y1, color: [r,g,b],
 *                                          label: { x, y, w, h }, icons: [{ x, y, w, h }] }] }  or null
 *
 * How (worked out on the owner's two pictures of a video's "New Sets Tier List", 2354×1080: 6 rows, 35 heroes):
 *   1. the label column = the longest run of columns that are mostly light pastel (bright, a little colour);
 *   2. rows = runs of picture lines whose label colour stays the same (the text lines in a label are skipped, rows
 *      of the same colour split by text are joined, a border or a colour change ends a row);
 *   3. right of the labels, "something drawn" = edges (blurred backgrounds have none); the icon size = how tall the
 *      edges stand in a row; the step between icons = the step that repeats best in every row (autocorrelation);
 *   4. icons are packed from the left: a row ends at the first step with nothing drawn (so a streamer's camera
 *      further right is not taken for heroes).
 * Pure (no DOM): Node and browser. Browser: window.E7TierPic.
 */
(function (root) {
  'use strict';

  function find(img) {
    const W = img.width;
    const H = img.height;
    const D = img.data;
    if (!W || !H || !D) return null;
    const mx = new Uint8Array(W * H);
    const past = new Uint8Array(W * H);
    for (let i = 0, p = 0; i < W * H; i++, p += 4) {
      const r = D[p];
      const g = D[p + 1];
      const b = D[p + 2];
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      const sat = hi ? (hi - lo) / hi : 0;
      mx[i] = hi;
      past[i] = hi > 170 && sat > 0.12 && sat < 0.75 ? 1 : 0;
    }
    // 1. label column
    const colOn = [];
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (let y = 0; y < H; y++) n += past[y * W + x];
      colOn.push(n / H > 0.3);
    }
    let best = null;
    for (let x = 0, s = -1; x <= W; x++) {
      if (x < W && colOn[x]) {
        if (s < 0) s = x;
      } else if (s >= 0) {
        if (!best || x - 1 - s > best[1] - best[0]) best = [s, x - 1];
        s = -1;
      }
    }
    if (!best || best[1] - best[0] < W * 0.03) return null;
    const [x0, x1] = best;
    const lw = x1 - x0 + 1;
    // 2. rows by label colour
    const segs = [];
    let cur = null;
    const close = () => {
      if (cur) segs.push(cur);
      cur = null;
    };
    for (let y = 0; y < H; y++) {
      let on = 0;
      const rs = [];
      const gs = [];
      const bs = [];
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (!past[i]) continue;
        on++;
        if (mx[i] > 225) {
          rs.push(D[i * 4]);
          gs.push(D[i * 4 + 1]);
          bs.push(D[i * 4 + 2]);
        }
      }
      if (on / lw < 0.3) {
        close();
        continue;
      }
      if (rs.length < 5) continue; // a line of text: neither ends nor feeds the row
      const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
      const c = [med(rs), med(gs), med(bs)];
      if (cur && Math.max(...c.map((v, k) => Math.abs(v - cur.color[k]))) < 14) cur.y1 = y;
      else {
        close();
        cur = { y0: y, y1: y, color: c };
      }
    }
    close();
    const rows = [];
    // short stretches are mostly lines of text (their colour is tinted by the letters): only the longer stretches
    // make and join rows (a third picture, Riposte / Reversal, had a row cut in two by its label text otherwise)
    for (const s of segs.filter((s) => s.y1 - s.y0 >= Math.max(3, H * 0.02))) {
      const last = rows[rows.length - 1];
      if (last && Math.max(...s.color.map((v, k) => Math.abs(v - last.color[k]))) < 14 && s.y0 - last.y1 < H * 0.05) last.y1 = s.y1;
      else rows.push({ ...s });
    }
    const keep = rows.filter((r) => r.y1 - r.y0 > H * 0.04);
    if (!keep.length) return null;
    // 3. edges right of the labels, per row
    const bx = Math.min(W - 1, x1 + 3);
    const bw = W - bx;
    const prof = keep.map((r) => {
      const h = r.y1 - r.y0 + 1;
      const cont = edges(D, W, bx, r.y0, bw, h);
      const cf = new Float32Array(bw);
      const ya = Math.floor(h * 0.2);
      const yb = Math.floor(h * 0.8);
      for (let x = 0; x < bw; x++) {
        let n = 0;
        for (let y = ya; y < yb; y++) n += cont[y * bw + x];
        cf[x] = n / Math.max(1, yb - ya);
      }
      return { r, h, cont, cf };
    });
    const ds = [];
    for (const p of prof) {
      const cols = [];
      for (let x = 0; x < bw; x++) if (p.cf[x] > 0.35) cols.push(x);
      if (cols.length < 5) continue;
      // how much is drawn on each line over these columns; the icon is where it stands well above the background
      // (a sharp background still has some edges: 30 % of the way from the background to the most drawn line)
      const prof = [];
      for (let y = 0; y < p.h; y++) {
        let n = 0;
        for (const x of cols) n += p.cont[y * bw + x];
        prof.push(n / cols.length);
      }
      const sorted = prof.slice().sort((a, b) => a - b);
      const bg = sorted[Math.floor(sorted.length * 0.1)];
      p.thr = Math.max(0.3, bg + 0.3 * (sorted[sorted.length - 1] - bg));
      const ys = [];
      for (let y = 0; y < p.h; y++) if (prof[y] > p.thr) ys.push(y);
      if (ys.length) ds.push(ys[ys.length - 1] - ys[0]);
    }
    if (!ds.length) return { label: { x0, x1 }, pitch: 0, size: 0, rows: keep.map((r) => ({ ...r, label: { x: x0, y: r.y0, w: lw, h: r.y1 - r.y0 + 1 }, icons: [] })) };
    ds.sort((a, b) => a - b);
    const d = ds.length % 2 ? ds[ds.length >> 1] : (ds[ds.length / 2 - 1] + ds[ds.length / 2]) / 2;
    let pitch = 0;
    let bestS = -Infinity;
    const means = prof.map((p) => p.cf.reduce((a, v) => a + v, 0) / bw);
    for (let P = Math.floor(0.85 * d); P < Math.floor(1.5 * d); P++) {
      let s = 0;
      prof.forEach((p, k) => {
        const m = means[k];
        for (let x = 0; x + P < bw; x++) s += (p.cf[x] - m) * (p.cf[x + P] - m);
      });
      if (s > bestS) {
        bestS = s;
        pitch = P;
      }
    }
    // 4. icons packed from the left
    const out = prof.map((p) => {
      const r = p.r;
      const icons = [];
      let st = -1;
      for (let x = 0; x < bw; x++)
        if (p.cf[x] > 0.35) {
          st = x;
          break;
        }
      // icons touch or nearly touch: the border between two is the dip in "drawn" looked for one step (±25 %) after
      // the last border (a fixed step a pixel off would add up along a row); the icon is the middle of what is drawn
      // between two borders
      const sm = new Float32Array(bw);
      for (let x = 0; x < bw; x++) {
        let t = 0;
        let k = 0;
        for (let j = Math.max(0, x - 2); j <= Math.min(bw - 1, x + 2); j++, k++) t += p.cf[j];
        sm[x] = t / k;
      }
      let left = st;
      while (st >= 0 && left + pitch * 0.6 < bw) {
        const lo = Math.round(left + 0.75 * pitch);
        const hi = Math.min(bw - 1, Math.round(left + 1.25 * pitch));
        let right = Math.min(bw, Math.round(left + pitch));
        if (lo < hi) {
          let m = Infinity;
          let first = -1;
          let last = -1;
          for (let x = lo; x <= hi; x++) {
            if (sm[x] < m - 1e-6) {
              m = sm[x];
              first = last = x;
            } else if (Math.abs(sm[x] - m) <= 1e-6 && last === x - 1) last = x;
          }
          if (first >= 0) right = Math.round((first + last) / 2);
        }
        let f = -1;
        let l = -1;
        let tot = 0;
        for (let x = Math.round(left); x < right; x++) {
          tot += p.cf[x];
          if (p.cf[x] > 0.35) {
            if (f < 0) f = x;
            l = x;
          }
        }
        if (f < 0 || tot / Math.max(1, right - left) < 0.3 || l - f < 0.5 * d) break;
        const cx = (f + l) / 2;
        const a2 = Math.max(0, Math.round(cx - d / 2));
        const b2 = Math.min(bw, Math.round(cx + d / 2));
        // the icon's height in this slot
        let ya = -1;
        let yb = -1;
        for (let y = 0; y < p.h; y++) {
          let k = 0;
          for (let x = a2; x < b2; x++) k += p.cont[y * bw + x];
          if (k / Math.max(1, b2 - a2) > (p.thr || 0.3)) {
            if (ya < 0) ya = y;
            yb = y;
          }
        }
        const cy = ya >= 0 ? (ya + yb) / 2 : p.h / 2;
        icons.push({ x: Math.round(bx + cx - d / 2), y: Math.round(r.y0 + cy - d / 2), w: Math.round(d), h: Math.round(d) });
        // the next icon starts where something is drawn again after this border
        let nx = right;
        while (nx < bw && p.cf[nx] <= 0.35 && nx < right + 0.5 * pitch) nx++;
        if (nx >= bw || p.cf[nx] <= 0.35) break;
        left = nx;
      }
      return { y0: r.y0, y1: r.y1, color: r.color, label: { x: x0, y: r.y0, w: lw, h: r.y1 - r.y0 + 1 }, icons };
    });
    return { label: { x0, x1 }, pitch, size: Math.round(d), rows: out };
  }

  /** 1 where something is drawn (local edges, blurred over 7×7), for the w×h box at (bx, by). */
  function edges(D, W, bx, by, w, h) {
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = ((by + y) * W + bx + x) * 4;
        g[y * w + x] = (D[p] + D[p + 1] + D[p + 2]) / 3;
      }
    const gr = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        gr[i] = (x ? Math.abs(g[i] - g[i - 1]) : 0) + (y ? Math.abs(g[i] - g[i - w]) : 0);
      }
    // box blur 7×7 with an integral image (edges clamped)
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gr[y * w + x];
        I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
      }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const ya = Math.max(0, y - 3);
      const yb = Math.min(h, y + 4);
      for (let x = 0; x < w; x++) {
        const xa = Math.max(0, x - 3);
        const xb = Math.min(w, x + 4);
        const s = I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa];
        out[y * w + x] = s / ((yb - ya) * (xb - xa)) > 6 ? 1 : 0;
      }
    }
    return out;
  }

  /**
   * A row label as read ("WEAKENING Good RTA", "FERVOR GW, Niche or Cope", "RIPOSTE BIS", "REVERSAL Can Be Good",
   * "RIPOSTE Niche/Tech or copium", "Warfare Set Can be used", "Pursuit usable due to artifact") -> { set, use, grade } (null where not found; BIS = best in slot = top).
   * sets: { SetKey: [name, pieces] } (RTAGear.SETS).
   */
  function parseLabel(text, sets) {
    const t = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9+ ]/g, ' ').replace(/\s+/g, ' ')} `;
    let set = null;
    for (const [k, [name]] of Object.entries(sets || {})) if (t.includes(` ${name.toLowerCase()}`)) set = k;
    const use = / (rta|pvp|arena) /.test(t) ? 'rta' : / (gw|guild war|guild) /.test(t) ? 'gw' : / (pve|hunt|raid|abyss|expedition|boss) /.test(t) ? 'pve' : null;
    // "Give effect that procs the set": heroes who trigger the set for teammates (DEVLOG #137)
    const grade = / (procs?|triggers?|give effect|gives effect) /.test(t)
      ? 'helps'
      : / (bad|avoid|trash|useless|skip|never|f|d) /.test(t)
        ? 'avoid'
        : / (niche|cope|copium|tech|situational|usable|used|ok|okay|decent|c|b) /.test(t)
          ? 'niche'
          : / (top|best|bis|meta|broken|s|ss|sss) /.test(t)
            ? 'top'
            : / (good|great|strong|a) /.test(t)
              ? 'good'
              : null;
    return { set, use, grade };
  }

  const api = { find, parseLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7TierPic = api;
})(typeof window !== 'undefined' ? window : globalThis);
