/*
 * Guild War overview reader (DEVLOG #39): the three fortress names and which side is shown (our defense = shield,
 * the enemy = swords). Fortress names are per side and per war (owner: ours Domino / Crown / Log, enemy Stinger /
 * Darkwood / Vortex), so they're read here and used by the fortress-map reader (js/vision/readers/guild-fortress.js).
 * Also the two guild names in the left panel (ours by the green bar, the enemy by the red one): the Guild War page uses
 * the enemy guild to pick or start the war by itself (DEVLOG #40).
 * Stores localStorage 'e7-gw-forts' = { ours: [3 names], enemy: [3 names], side, ourGuild, enemyGuild, at } and
 * publishes 'guild:forts' { side, names, ourGuild, enemyGuild }.
 * The label band is read four ways (grey 2× and 3×, white letters only at two thresholds) and combined: on the owner's
 * overviews each pass missed a different name, together they read all six. The band is read again only when a name is
 * missing, the side changed, or after a minute.
 */
(function () {
  'use strict';
  const V = window.E7Vision;
  const G = window.E7GWMap;
  const L = window.E7Layouts;
  if (!V || !G || !L) return;
  const OTHER = /^(gw-enemy|gw-map|gw-battle|rta-)/;
  const KEY = 'e7-gw-forts';
  const norm = document.createElement('canvas');
  const nctx = norm.getContext('2d', { willReadFrequently: true });
  let lastKey = '';
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null') || {};
    } catch (_) {
      return {};
    }
  };

  const PASSES = [
    { mode: 'grey', sc: 2 },
    { mode: 'white', sc: 2, min: 200, sat: 40 },
    { mode: 'white', sc: 2, min: 170, sat: 60 },
    { mode: 'grey', sc: 3 },
  ];
  let lastRead = { side: null, at: 0 };
  /** The name band as a canvas (sc× bigger), grey or white-letters-only. */
  function band(rect, pass) {
    const { mode, sc } = pass;
    const c = document.createElement('canvas');
    c.width = Math.round(rect.w * sc);
    c.height = Math.round(rect.h * sc);
    const x = c.getContext('2d', { willReadFrequently: true });
    if (mode === 'grey') x.filter = 'grayscale(1) contrast(1.4)';
    x.drawImage(norm, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
    if (mode === 'white') {
      const d = x.getImageData(0, 0, c.width, c.height);
      const s = d.data;
      for (let i = 0; i < s.length; i += 4) {
        const mn = Math.min(s[i], s[i + 1], s[i + 2]);
        const mx = Math.max(s[i], s[i + 1], s[i + 2]);
        const v = mn > pass.min && mx - mn < pass.sat ? 0 : 255;
        s[i] = s[i + 1] = s[i + 2] = v;
      }
      x.putImageData(d, 0, 0);
    }
    return { c, sc };
  }

  V.register({
    id: 'guild-overview',
    label: 'Guild War overview (fortress names, which side)',
    module: 'guild',
    screen: 'gw-overview',
    every: 4000,
    ready: () => true,
    idle() {
      lastKey = '';
      lastRead = { side: null, at: 0 };
    },
    async read(ctx) {
      const cur = window.E7Screens && window.E7Screens.current();
      if (cur && OTHER.test(cur)) return ctx.note(`Not the overview (${cur})`);
      norm.width = Math.round((ctx.w() * G.NORM_H) / ctx.h());
      norm.height = G.NORM_H;
      nctx.drawImage(ctx.source, 0, 0, norm.width, norm.height);
      const W = norm.width;
      const H = norm.height;
      const lay = L.layoutFor(W, H);
      if (!lay) return ctx.note('This window shape is too unusual for the built-in positions');
      const rgba = nctx.getImageData(0, 0, W, H).data;
      const pr = lay.regions.gwFortPager;
      // the side switch: one HALF of the bar lit. A fortress map has its page indicator in the same place (one third
      // lit); taking that for the switch made this reader read scenery as names and start a war (DEVLOG #55).
      const kind = G.barKind(rgba, W, H, { x: pr.x * W, y: pr.y * H, w: pr.w * W, h: pr.h * H });
      if (kind.kind !== 'overview') return ctx.note(kind.kind === 'map' ? 'Not the overview (a fortress map)' : 'Not the overview (no shield / swords switch)');
      const side = kind.side;
      // "still on the overview" (DEVLOG #126: the war plan card on the game is shown only on Guild War screens; the
      // names are published only when they change). Not for a quick snap: that picture is not what is on the game now.
      if (!(ctx.source && ctx.source.snapId)) ctx.publish('guild:here', { screen: 'gw-overview' });
      const st0 = read();
      const have = st0[side] && st0[side].filter(Boolean).length === 3 && st0.enemyGuild;
      if (have && lastRead.side === side && Date.now() - lastRead.at < 60000) {
        return ctx.note(`${side === 'ours' ? 'Our' : 'Enemy'} side: ${st0[side].join(' · ')}`);
      }
      const br = lay.regions.gwFortNames;
      const rect = { x: br.x * W, y: br.y * H, w: br.w * W, h: br.h * H };
      const words = [];
      for (const pass of PASSES) {
        const { c, sc } = band(rect, pass);
        for (const w of await ctx.ocrWords(c)) words.push({ ...w, x: rect.x + w.x / sc, y: rect.y + w.y / sc });
      }
      lastRead = { side, at: Date.now() };
      const names = G.fortNamesFromWords(words, W, H);
      // a fortress still missing: read just its part of the band as one line (more reliable for a single label)
      const refW = Math.min(W, (H * 16) / 9);
      const off = (W - refW) / 2;
      const SLOT = [[0.2, 0.46], [0.45, 0.71], [0.68, 0.96]];
      for (let i = 0; i < 3; i++) {
        if (names[i]) continue;
        const sx = off + SLOT[i][0] * refW;
        const sw = (SLOT[i][1] - SLOT[i][0]) * refW;
        for (const pass of [PASSES[1], PASSES[0], PASSES[2]]) {
          const { c } = band({ x: sx, y: rect.y, w: sw, h: rect.h }, pass);
          const one = G.fortNamesFromWords(
            String(await ctx.ocr(c, { line: true }))
              .split(/\s+/)
              .map((t) => ({ text: t, conf: 90, x: off + ((SLOT[i][0] + SLOT[i][1]) / 2) * refW })),
            W,
            H,
          )[i];
          if (one && !/^[^\p{Lu}]/u.test(one)) {
            names[i] = one;
            break;
          }
        }
      }
      // the two guild names: read two ways (grey + contrast, grey + more contrast at 1.5× size); only a name both
      // readings agree on (a letter of OCR noise allowed) and of at least 3 characters counts. One wrong reading
      // must never start a war for the whole guild.
      const guild = async (key) => {
        const r = lay.regions[key];
        const box = { x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H };
        const read1 = async (h, filter) => {
          const c = document.createElement('canvas');
          c.width = Math.round(box.w * (h / box.h));
          c.height = h;
          const x = c.getContext('2d');
          x.filter = filter;
          x.drawImage(norm, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
          const raw = await ctx.ocr(c, { line: true });
          servers[key] = servers[key] || G.serverOf(raw); // the tag after the name: Global / Japan / Korea / Asia / Europe
          return G.cleanGuild(raw);
        };
        const a = await read1(64, 'grayscale(1) contrast(1.6)');
        const b = await read1(96, 'grayscale(1) contrast(2.2)');
        if (a.length >= 3 && (a === b || G.matchName(a, [b]))) return a;
        // a name in Chinese / Japanese / Korean script (DEVLOG #97: a two-character Chinese name on an Asia server was not read, so no war was
        // started): read again with that server's script, twice; the same name both times, at least 2 characters
        const lang = G.langFor(servers[key] || '');
        if (!lang) return '';
        // only the name: up to the server tag's coloured pill (its globe icon was read as one more character)
        let nameW = box.w;
        for (let px = Math.round(box.x + 20); px < box.x + box.w; px++) {
          let n = 0;
          for (let py = Math.round(box.y); py < box.y + box.h; py++) {
            const i = (py * W + px) * 4;
            const mx = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
            if (mx > 70 && mx - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 50) n++;
          }
          if (n / box.h > 0.5) {
            nameW = Math.max(20, px - box.x - 4);
            break;
          }
        }
        const readCjk = async (h, filter) => {
          const c = document.createElement('canvas');
          c.width = Math.round(nameW * (h / box.h));
          c.height = h;
          const x = c.getContext('2d');
          x.filter = filter;
          x.drawImage(norm, box.x, box.y, nameW, box.h, 0, 0, c.width, c.height);
          // the reader puts spaces between the characters ("山 風"); cleanCjk joins them and drops end symbols; Latin
          // letters left of a tag are not part of such a name
          return G.cleanCjk(String((await ctx.ocr(c, { line: true, lang })) || '').replace(/[A-Za-z]+/g, ' '));
        };
        const c1 = await readCjk(64, 'grayscale(1) contrast(1.6)');
        const c2 = await readCjk(96, 'grayscale(1) contrast(2.2)');
        return c1 && c1 === c2 ? c1 : '';
      };
      const servers = {};
      let enemyGuild = await guild('gwEnemyGuild');
      const ourGuild = await guild('gwOurGuild');
      // a war is only ever started from BOTH names read cleanly on a real overview
      if (!ourGuild) enemyGuild = '';
      // "War Ends in 17h" (top left): when this war is over
      let endsIn = null;
      if (lay.regions.gwWarEnds) {
        const r = lay.regions.gwWarEnds;
        const c = document.createElement('canvas');
        c.height = 72;
        c.width = Math.round((r.w * W * 72) / (r.h * H));
        const x = c.getContext('2d');
        x.filter = 'grayscale(1) contrast(1.8)';
        x.drawImage(norm, r.x * W, r.y * H, r.w * W, r.h * H, 0, 0, c.width, c.height);
        const raw = await ctx.ocr(c, { line: true });
        if (/end/i.test(raw)) endsIn = G.standbyMinutes(raw);
        // the game's bold digits: "5h" can be read as "Bh" (DEVLOG #87): the time alone (right of "War Ends in")
        // again, digits only
        if (/end/i.test(raw) && /\b[il1|]n\b[^\n]*[BSOoIl][dhm]/i.test(raw)) {
          const c2 = document.createElement('canvas');
          const sx = Math.round(c.width * 0.45);
          c2.width = c.width - sx;
          c2.height = c.height;
          c2.getContext('2d').drawImage(c, sx, 0, c2.width, c2.height, 0, 0, c2.width, c2.height);
          const raw2 = await ctx.ocr(c2, { line: true, chars: '0123456789dhm ' });
          const m2 = G.standbyMinutes('in ' + raw2);
          if (m2) endsIn = m2;
        }
      }
      const found = names.filter(Boolean).length;
      if (!found && !enemyGuild) return ctx.note(`${side === 'ours' ? 'Our' : 'Enemy'} side: fortress names not readable`);
      const st = read();
      // names missing in this reading may come from the last one only if it was the same war (same enemy guild)
      const prev = !enemyGuild || !st.enemyGuild || st.enemyGuild === enemyGuild ? st[side] || [] : [];
      const merged = names.map((n, i) => n || prev[i] || null);
      const key = `${side}|${merged.join('|')}|${enemyGuild}|${endsIn ? Math.round(endsIn / 60) : ''}`;
      ctx.note(`${enemyGuild ? `vs ${enemyGuild} · ` : ''}${side === 'ours' ? 'Our' : 'Enemy'} side: ${merged.map((n, i) => n || G.DEFAULT_FORTS[i]).join(' · ')}`);
      if (key === lastKey) return;
      lastKey = key;
      try {
        // enemyGuild is ONLY what this pass read (never carried over: a stale name could pick or start the wrong war)
        localStorage.setItem(KEY, JSON.stringify({ ...st, [side]: merged, side, ourGuild: ourGuild || st.ourGuild || '', enemyGuild, ourServer: servers.gwOurGuild || st.ourServer || '', enemyServer: enemyGuild ? servers.gwEnemyGuild || '' : st.enemyServer || '', at: new Date().toISOString() }));
      } catch (_) { /* only a help */ }
      ctx.publish('guild:forts', { side, names: merged, ourGuild, enemyGuild, ourServer: servers.gwOurGuild || '', enemyServer: servers.gwEnemyGuild || '', endsIn, endsAt: endsIn ? new Date(Date.now() + endsIn * 60000).toISOString() : null });
    },
  });
})();
