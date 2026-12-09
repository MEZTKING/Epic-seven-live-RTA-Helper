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
})();
