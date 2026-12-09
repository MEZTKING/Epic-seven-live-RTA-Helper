/*
 * Readers for PvE (DEVLOG #130): the team screen with three teams (Advent) and the difficulty screen before it.
 * Built-in positions (js/layouts.js pve*), nothing to draw or teach. Measured on the owner's 2000×1070 Advent screens
 * (tests/fixtures/screens/pve-advent-team-wide.jpg, pve-advent-stage-wide.jpg).
 *   'pve:stage' { content, boss, levels: [{ name, cost }] }    the difficulty screen ("Choose a difficulty level.")
 *   'pve:team'  { content, cost, places: [[{ code, score, sure } | null ×4] ×3] }   the team screen, once it stands
 *                                                              still and again when the team changes
 * How each screen is recognised:
 *   - team screen: the three white "Team 1 / 2 / 3" labels (78% white, no colour, dark above; other screens: < 15%);
 *   - difficulty screen: the words "Choose a difficulty level." read on the right panel once it stands still.
 * The heroes: the Guild War face reader (window.E7GWFaces: the game's round icons, class symbol, your corrections).
 * Only looks; js/pve-log.js turns what is read into a setup on the PvE page.
 */
(function () {
  'use strict';
  const V = window.E7Vision;
  const L = window.E7Layouts;
  const PS = window.E7PvEScreen;
  if (!V || !L || !PS) return;

  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const grab = (ctx, r, w, h) => {
    cv.width = w;
    cv.height = h;
    cx.drawImage(ctx.source, r.x, r.y, r.w, r.h, 0, 0, w, h);
    return cx.getImageData(0, 0, w, h).data;
  };
  /** A region placed with one anchor, in pixels of the game picture. */
  const at = (ctx, key, anchor) => {
    const W = ctx.w();
    const H = ctx.h();
    const alt = L.alternatives(W, H, key);
    const a = alt.find((x) => x.anchor === anchor) || alt[0];
    return a ? { x: a.rect.x * W, y: a.rect.y * H, w: a.rect.w * W, h: a.rect.h * H } : null;
  };
  const anchorsOf = (ctx, key) => L.alternatives(ctx.w(), ctx.h(), key).map((a) => a.anchor);
  const thumb = (ctx, r) => {
    const d = grab(ctx, r, 48, 27);
    const g = new Float32Array(d.length / 4);
    for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return g;
  };
  const diff = (a, b) => {
    if (!a || !b) return 255;
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  };
  const text = async (ctx, r, opts = { line: true }) => {
    if (!r) return '';
    const W = ctx.w();
    const H = ctx.h();
    return String((await ctx.ocr(ctx.crop({ x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H }, { minH: 64 }), opts)) || '').trim();
  };
  const knownContents = () => {
    try {
      return ((JSON.parse(localStorage.getItem('e7-pve') || 'null') || {}).contents || []).map((c) => c.name).filter(Boolean);
    } catch (_) {
      return [];
    }
  };
  const rtaOn = () => window.E7RtaDraft && window.E7RtaDraft.tracker && window.E7RtaDraft.tracker.stage !== 'idle';

  // ---- the team screen ---------------------------------------------------------------------------------------------
  /** One "Team N" label: mostly white, no colour, dark just above it. */
  function pill(ctx, r) {
    const d = grab(ctx, { x: r.x + r.w * 0.04, y: r.y + r.h * 0.1, w: r.w * 0.92, h: r.h * 0.8 }, 40, 12);
    let white = 0;
    let sat = 0;
    for (let i = 0; i < d.length; i += 4) {
      const g = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (g > 200) white++;
      sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    }
    const n = d.length / 4;
    const up = grab(ctx, { x: r.x + r.w * 0.04, y: r.y - r.h * 0.45, w: r.w * 0.92, h: r.h * 0.3 }, 20, 4);
    let dark = 0;
    for (let i = 0; i < up.length; i += 4) dark += (up[i] + up[i + 1] + up[i + 2]) / 3;
    return white / n > 0.55 && sat / n < 30 && dark / (up.length / 4) < 110;
  }
  /** Which anchor puts the three labels where they are (null: not the team screen). */
  function teamAnchor(ctx) {
    for (const a of anchorsOf(ctx, 'pvePill0')) if ([0, 1, 2].every((t) => pill(ctx, at(ctx, 'pvePill' + t, a)))) return a;
    return null;
  }
  let team = { pic: null, read: false, last: '' };
  V.register({
    id: 'pve-team',
    label: 'PvE: the team screen with three teams (Advent)',
    module: 'pve',
    every: 1500,
    ready: () => true,
    idle() {
      team = { pic: null, read: false, last: '' };
    },
    async read(ctx) {
      if (!L.layoutFor(ctx.w(), ctx.h())) return ctx.note('This window shape is too unusual for the built-in positions');
      if (rtaOn()) return ctx.note('An RTA draft is on');
      const a = teamAnchor(ctx);
      if (!a) {
        team = { pic: null, read: false, last: team.last };
        return ctx.note('Not a PvE team screen');
      }
      const r0 = at(ctx, 'pveHero00', a);
      const r2 = at(ctx, 'pveHero23', a);
      const pic = thumb(ctx, { x: r0.x, y: r0.y - r0.h * 0.6, w: r2.x + r2.w - r0.x, h: r2.y + r2.h - r0.y + r0.h * 0.6 });
      if (diff(pic, team.pic) > 4) {
        team = { pic, read: false, last: team.last };
        return ctx.note('PvE team screen: waiting for it to stand still…');
      }
      if (team.read) return ctx.note(`PvE team screen read: ${team.last}`);
      const GF = window.E7GWFaces;
      if (!GF || !GF.ready()) {
        if (GF) GF.load();
        return ctx.note('PvE team screen: loading hero portraits…');
      }
      ctx.busy('Reading your PvE teams…');
      const all = GF.all();
      const places = [];
      for (let t = 0; t < 3; t++) {
        const row = [];
        for (let i = 0; i < 4; i++) row.push(GF.readIcon(ctx.source, at(ctx, `pveHero${t}${i}`, a), all));
        places.push(row);
      }
      const content = PS.contentName(await text(ctx, at(ctx, 'pveTitle', 'l')), knownContents());
      const cost = PS.number(await text(ctx, at(ctx, 'pveCost', a)));
      team.read = true;
      const got = PS.teams(places);
      team.last = `${content || '?'} · ${got.teams.map((x) => x.length).join(' + ')} heroes${got.unsure ? ` · ${got.unsure} not sure` : ''}`;
      ctx.publish('pve:team', { content, cost, places });
      ctx.done(`PvE: ${team.last}`);
      ctx.note(`PvE team screen read: ${team.last}`);
    },
  });

  // ---- the difficulty screen ---------------------------------------------------------------------------------------
  let stage = { pic: null, read: false, last: 0 };
  V.register({
    id: 'pve-stage',
    label: 'PvE: the difficulty screen (boss, difficulties, costs)',
    module: 'pve',
    every: 2000,
    ready: () => true,
    idle() {
      stage = { pic: null, read: false, last: 0 };
    },
    async read(ctx) {
      if (!L.layoutFor(ctx.w(), ctx.h())) return ctx.note('This window shape is too unusual for the built-in positions');
      if (rtaOn()) return ctx.note('An RTA draft is on');
      const main = anchorsOf(ctx, 'pveChoose')[0];
      const box = at(ctx, 'pveLevel0', main);
      const end = at(ctx, 'pveLevelCost2', main);
      const pic = thumb(ctx, { x: box.x, y: at(ctx, 'pveBoss', main).y, w: end.x + end.w - box.x, h: end.y + end.h - at(ctx, 'pveBoss', main).y });
      if (diff(pic, stage.pic) > 4) {
        stage = { pic, read: false, last: stage.last };
        return ctx.note('PvE difficulty screen? waiting for the screen to stand still…');
      }
      if (stage.read) return ctx.note('This screen was looked at');
      // (one text read per screen that stands still, at most every 4 s: the words tell whether it is this screen)
      if (performance.now() - stage.last < 4000) return ctx.note('…');
      stage.last = performance.now();
      stage.read = true;
      let a = null;
      for (const x of anchorsOf(ctx, 'pveChoose')) {
        if (/difficulty/i.test(await text(ctx, at(ctx, 'pveChoose', x)))) {
          a = x;
          break;
        }
      }
      if (!a) return ctx.note('Not a PvE difficulty screen');
      const boss = PS.bossName(await text(ctx, at(ctx, 'pveBoss', a)));
      const names = [];
      const costs = [];
      for (let k = 0; k < 3; k++) {
        names.push(await text(ctx, at(ctx, 'pveLevel' + k, a)));
        costs.push(await text(ctx, at(ctx, 'pveLevelCost' + k, a), { psm: 7, chars: '0123456789' }));
      }
      const levels = PS.levels(names, costs);
      const content = PS.contentName(await text(ctx, at(ctx, 'pveTitle', 'l')), knownContents());
      ctx.publish('pve:stage', { content, boss, levels });
      ctx.note(`PvE difficulty screen: ${content || '?'} · ${boss || '?'} · ${levels.map((l) => `${l.name} ${l.cost || '?'}`).join(', ')}`);
    },
  });
  // ---- Expedition (DEVLOG #131) ------------------------------------------------------------------------------------
  /** One WANTED poster's parchment (measured 136, 99, 58 on all three; other screens nowhere near). */
  function paper(ctx, r) {
    const d = grab(ctx, r, 18, 6);
    let R = 0;
    let G = 0;
    let B = 0;
    for (let i = 0; i < d.length; i += 4) {
      R += d[i];
      G += d[i + 1];
      B += d[i + 2];
    }
    const n = d.length / 4;
    R /= n;
    G /= n;
    B /= n;
    return R > 95 && R < 190 && R - G > 20 && R - G < 60 && G - B > 20 && G - B < 65;
  }
  let exp = { pic: null, read: false };
  V.register({
    id: 'pve-expedition',
    label: 'PvE: Expedition (the WANTED posters, sweeps, refresh)',
    module: 'pve',
    every: 2000,
    ready: () => true,
    idle() {
      exp = { pic: null, read: false };
    },
    async read(ctx) {
      if (!L.layoutFor(ctx.w(), ctx.h())) return ctx.note('This window shape is too unusual for the built-in positions');
      if (rtaOn()) return ctx.note('An RTA draft is on');
      const a = anchorsOf(ctx, 'pveExpPaper0').find((x) => [0, 1, 2].filter((k) => paper(ctx, at(ctx, 'pveExpPaper' + k, x))).length >= 2);
      if (!a) {
        exp = { pic: null, read: false };
        return ctx.note('Not the Expedition screen');
      }
      const r0 = at(ctx, 'pveExpPaper0', a);
      const r2 = at(ctx, 'pveExpN11', a);
      const pic = thumb(ctx, { x: r0.x, y: r0.y, w: r2.x + r2.w - r0.x, h: at(ctx, 'pveExpN12', a).y + r2.h - r0.y });
      if (diff(pic, exp.pic) > 4) {
        exp = { pic, read: false };
        return ctx.note('Expedition: waiting for the screen to stand still…');
      }
      if (exp.read) return ctx.note('Expedition read');
      exp.read = true;
      if (!/xpedition|period/i.test(await text(ctx, at(ctx, 'pveExpPeriod', 'l')))) return ctx.note('Posters, but not the Expedition screen');
      ctx.busy('Reading the Expedition posters…');
      const posters = [];
      for (let k = 0; k < 3; k++) {
        if (!paper(ctx, at(ctx, 'pveExpPaper' + k, a))) continue;
        const one = {};
        for (const [f, key] of [['area', 'pveExpArea'], ['bossA', 'pveExpBossA'], ['bossB', 'pveExpBossB'], ['done', 'pveExpDone']]) one[f] = await text(ctx, at(ctx, key + k, a));
        for (const [f, key] of [['n1', 'pveExpN1'], ['n2', 'pveExpN2']]) one[f] = await text(ctx, at(ctx, key + k, a), { psm: 7, chars: '0123456789' });
        posters.push(one);
      }
      const raw = { posters };
      for (const [f, key] of [['period', 'pveExpLeft'], ['sweepFriends', 'pveExpSweepF'], ['sweepMine', 'pveExpSweepM'], ['refresh', 'pveExpRefresh']]) raw[f] = await text(ctx, at(ctx, key, 'l'));
      ctx.publish('pve:expedition', raw);
      ctx.done(`Expedition: ${posters.length} posters read`);
      ctx.note(`Expedition read: ${posters.map((x) => `${x.bossA} ${x.bossB} (${x.done})`).join(', ')}`);
    },
  });

  // ---- Trial of Constellation (DEVLOG #131) ------------------------------------------------------------------------
  /** How strongly a boss portrait glows (the chosen one: blue over green ~72, bright; the others under 25). */
  function glow(ctx, r) {
    const cx0 = r.x + r.w / 2;
    const cy0 = r.y + r.h / 2;
    const R = r.w / 2; // the portrait's radius; the glow sits at 1.0-1.18 of it
    const box = { x: cx0 - R * 1.3, y: cy0 - R * 1.3, w: R * 2.6, h: R * 2.6 };
    const N = 52;
    const d = grab(ctx, box, N, N);
    let best = { bg: -999, br: 0 };
    // the chosen portrait sits a little off its place: try the ring around a few centres
    for (const [ox, oy] of [[0, 0], [3, 1], [-3, 1], [0, 3], [0, -3], [3, 3], [-3, -3]]) {
      let bg = 0;
      let br = 0;
      let n = 0;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const u = (x + 0.5 - N / 2 - ox) / (N / 2.6);
          const v = (y + 0.5 - N / 2 - oy) / (N / 2.6);
          const q = Math.hypot(u, v);
          if (q < 1.0 || q > 1.18) continue;
          const i = (y * N + x) * 4;
          bg += d[i + 2] - d[i + 1];
          br += (d[i] + d[i + 1] + d[i + 2]) / 3;
          n++;
        }
      }
      if (n && bg / n > best.bg) best = { bg: bg / n, br: br / n, ox, oy };
    }
    return best;
  }
  const pcv = document.createElement('canvas');
  pcv.width = pcv.height = 64;
  /** A small picture of a portrait for the PvE page. */
  function portrait(ctx, r) {
    const c = pcv.getContext('2d');
    c.clearRect(0, 0, 64, 64);
    c.save();
    c.beginPath();
    c.arc(32, 32, 32, 0, Math.PI * 2);
    c.clip();
    c.drawImage(ctx.source, r.x, r.y, r.w, r.h, 0, 0, 64, 64);
    c.restore();
    try {
      return pcv.toDataURL('image/jpeg', 0.75);
    } catch (_) {
      return '';
    }
  }
  let con = { pic: null, read: false };
  V.register({
    id: 'pve-constellation',
    label: 'PvE: Trial of Constellation (which boss, difficulty, CLEAR)',
    module: 'pve',
    every: 2000,
    ready: () => true,
    idle() {
      con = { pic: null, read: false };
    },
    async read(ctx) {
      if (!L.layoutFor(ctx.w(), ctx.h())) return ctx.note('This window shape is too unusual for the built-in positions');
      if (rtaOn()) return ctx.note('An RTA draft is on');
      const F = window.RTAFaces;
      const G = window.E7PvEProgress;
      if (!F || !G) return ctx.note('…');
      const slots = [0, 1, 2, 3, 4].map((k) => ({ k, r: at(ctx, 'pveConSlot' + k, 'l') }));
      const gl = slots.map((s) => ({ ...s, g: glow(ctx, s.r) }));
      const lit = gl.filter((s) => s.g.bg > 40 && s.g.br > 85);
      if (lit.length !== 1 || gl.some((s) => s !== lit[0] && s.g.bg > 32)) {
        con = { pic: null, read: false };
        return ctx.note('Not the Trial of Constellation screen');
      }
      const sel = lit[0];
      const pr = at(ctx, 'pveConClear', anchorsOf(ctx, 'pveConClear')[0]);
      const d0 = at(ctx, 'pveConDiff', anchorsOf(ctx, 'pveConDiff')[0]);
      const pic = thumb(ctx, { x: pr.x, y: d0.y, w: pr.w, h: pr.y + pr.h * 1.6 - d0.y });
      const sig = thumb(ctx, sel.r);
      const both = new Float32Array(pic.length + sig.length);
      both.set(pic);
      both.set(sig, pic.length);
      if (diff(both, con.pic) > 4) {
        con = { pic: both, read: false };
        return ctx.note('Constellation: waiting for the screen to stand still…');
      }
      if (con.read) return ctx.note('Constellation read');
      con.read = true;
      let a = null;
      let clearText = '';
      for (const x of anchorsOf(ctx, 'pveConClear')) {
        // (single lines: "<difficulty> Difficulty" over "CLEAR", or "Info: Constellation" under the rewards; reading the
        // whole panel at once came back empty now and then)
        clearText = `${await text(ctx, at(ctx, 'pveConClearLine', x))} ${await text(ctx, at(ctx, 'pveConClear', x))}`;
        if (/difficulty/i.test(clearText) || /constellation/i.test(await text(ctx, at(ctx, 'pveConInfo', x)))) {
          a = x;
          break;
        }
      }
      if (!a) return ctx.note('A glowing portrait, but not the Trial of Constellation');
      const diffName = G.clean(await text(ctx, at(ctx, 'pveConDiff', a)));
      if (!diffName) return ctx.note('Constellation: the difficulty was not read');
      const clear = /difficulty/i.test(clearText) && /clear/i.test(clearText);
      // the boss's picture: the same boss again (kept), another one (a new cycle), a name given to it before
      const r = { x: sel.r.x + (sel.g.ox || 0) * (sel.r.w / 20), y: sel.r.y + (sel.g.oy || 0) * (sel.r.w / 20), w: sel.r.w, h: sel.r.h };
      const faces = F.fromRect(ctx.source, r, F.WIDE_VARIANTS);
      const base = faces[F.WIDE_VARIANTS.findIndex((v) => Math.abs(v.k - 1.04) < 0.01 && v.dx === 0 && v.dy === 0)];
      const sim = (qz) => {
        if (!qz) return -1;
        const t = F.dequantize(qz);
        let best = -1;
        for (const f of faces) {
          let s = 0;
          for (let i = 0; i < t.length; i++) s += t[i] * f.vec[i];
          best = Math.max(best, s);
        }
        return best;
      };
      let prog = null;
      try {
        prog = G.normalize(JSON.parse(localStorage.getItem(G.KEY) || 'null'));
      } catch (_) {
        prog = G.empty();
      }
      const kept = prog.bosses.find((b) => b.diff === diffName && b.slot === sel.k);
      const other = !!(kept && kept.q && sim(kept.q) < 0.75);
      const named = prog.names.map((n) => ({ name: n.name, s: sim(n.q) })).filter((n) => n.s >= 0.85).sort((x, y) => y.s - x.s)[0];
      const data = { diff: diffName, slot: sel.k, q: base ? F.quantize(base.vec) : null, pic: portrait(ctx, r), clear, other, name: named ? named.name : '' };
      ctx.publish('pve:boss', data);
      ctx.note(`Constellation: ${diffName}, boss ${sel.k + 1}${data.name ? ` (${data.name})` : ''}: ${clear ? 'CLEAR' : 'not cleared'}`);
    },
  });
})();
