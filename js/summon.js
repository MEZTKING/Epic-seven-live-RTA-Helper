/*
 * Summon simulator (DEVLOG #133): Epic Seven's summons with their published rates, pity and pools.
 *
 * Rates (percent) per summon, each with its source. Only the rate-up banner's table is from the game's own notices
 * (copied word for word on epic7db.com / e7baron.com: Frieren 2025-09-24, Bunny Girl Mafia Yufine 2026-10-28, Knight
 * class banner): featured 5★ hero 1 %, featured 5★ artifact 1.05 %, other 5★ artifacts 0.7 %, 4★ hero 4.5 %, 4★ artifact
 * 6.5 %, 3★ hero 41.25 %, 3★ artifact 45 %; the 121st summon is the featured hero when 120 did not give it (the counter
 * starts again when it comes). The Covenant, Mystic and Moonlight tables come from community guides (not confirmed):
 * the page says so and every number can be changed to what the game's "Drop Rate" screen shows (source 'my numbers').
 *
 * Pools (which hero a "4★ hero" result is): from CeciliaBot's public hero / artifact lists (tags; fetched at run time,
 * not copied into this repository), see `pools()`; without them, the app's own hero list by element (rougher).
 *   Moonlight heroes = light / dark 4★ and 5★ heroes. Not summonable: limited (tag 1), collab (2, 9), specialty
 *   change (5), event (8), others without tag 0 or with tag 6. 3★ heroes of every element are in the 3★ results.
 *
 * Pure (no DOM). Browser: window.E7Summon. Node: require().
 */
(function (root) {
  'use strict';
  const KEY = 'e7-summon';
  const POOL_KEY = 'e7-summon-pools';

  // kind: featured (the banner's hero) / featuredArt / chosen (custom group) / chosenArt / wish / hero / ml / art / rest
  const BANNERS = {
    limited: {
      name: 'Rate-up / limited banner',
      cost: { item: 'Covenant Bookmarks', per: 5, skystones: 95 },
      pity: 120,
      needs: 'featured',
      source: 'official notice (rate-up banners 2025-09 and 2026-10, copied on epic7db.com / e7baron.com)',
      sure: true,
      rates: [
        { k: 'feat', label: 'Featured 5★ hero', rate: 1, kind: 'featured', stars: 5 },
        { k: 'fart', label: 'Featured 5★ artifact', rate: 1.05, kind: 'featuredArt', stars: 5 },
        { k: 'a5', label: 'Other 5★ artifact', rate: 0.7, kind: 'art', stars: 5 },
        { k: 'h4', label: '4★ hero', rate: 4.5, kind: 'hero', stars: 4 },
        { k: 'a4', label: '4★ artifact', rate: 6.5, kind: 'art', stars: 4 },
        { k: 'h3', label: '3★ hero', rate: 41.25, kind: 'hero', stars: 3 },
        { k: 'a3', label: '3★ artifact', rate: 45, kind: 'art', stars: 3 },
      ],
    },
    custom: {
      name: 'Custom group summon (3 heroes you choose)',
      cost: { item: 'Covenant Bookmarks', per: 5, skystones: 95 },
      pity: 0,
      needs: 'chosen',
      source: 'official notice (Knight class / custom group summon, copied on e7baron.com)',
      sure: true,
      rates: [
        { k: 'ch', label: 'Your 3 chosen 5★ heroes (a third each)', rate: 1, kind: 'chosen', stars: 5 },
        { k: 'cart', label: 'Your 3 chosen 5★ artifacts (a third each)', rate: 1.05, kind: 'featuredArt', stars: 5 },
        { k: 'a5', label: 'Other 5★ artifact', rate: 0.7, kind: 'art', stars: 5 },
        { k: 'h4', label: '4★ hero', rate: 4.5, kind: 'hero', stars: 4 },
        { k: 'a4', label: '4★ artifact', rate: 6.5, kind: 'art', stars: 4 },
        { k: 'h3', label: '3★ hero', rate: 41.25, kind: 'hero', stars: 3 },
        { k: 'a3', label: '3★ artifact', rate: 45, kind: 'art', stars: 3 },
      ],
    },
    covenant: {
      name: 'Covenant summon',
      cost: { item: 'Covenant Bookmarks', per: 5, skystones: 95 },
      pity: 0,
      needs: 'wish',
      source: 'community guides (PlayWhatever; epic7x 2019-08-07 for the Moonlight 0.15 %); 3★ hero = what is left. Not confirmed',
      sure: false,
      rates: [
        { k: 'h5', label: '5★ hero', rate: 1.25, kind: 'hero', stars: 5 },
        { k: 'm5', label: '5★ Moonlight hero', rate: 0.15, kind: 'ml', stars: 5 },
        { k: 'm4', label: '4★ Moonlight hero', rate: 0.5, kind: 'ml', stars: 4 },
        { k: 'h4', label: '4★ hero', rate: 4.5, kind: 'hero', stars: 4 },
        { k: 'h3', label: '3★ hero', rate: 40.35, kind: 'hero', stars: 3, rest: true },
        { k: 'a5', label: '5★ artifact', rate: 1.75, kind: 'art', stars: 5 },
        { k: 'a4', label: '4★ artifact', rate: 6.5, kind: 'art', stars: 4 },
        { k: 'a3', label: '3★ artifact', rate: 45, kind: 'art', stars: 3 },
      ],
    },
    mystic: {
      name: 'Mystic summon',
      cost: { item: 'Mystic Medals', per: 50 },
      pity: 200,
      needs: 'featuredMl',
      source: 'community guides (epic7guides 2024 for 0.625 % / 0.9 %; epic7x 2019-08-07 for the 201st summon). Not confirmed',
      sure: false,
      rates: [
        { k: 'feat', label: 'Featured 5★ Moonlight hero', rate: 0.625, kind: 'featured', stars: 5 },
        { k: 'm4', label: '4★ Moonlight hero', rate: 0.9, kind: 'ml', stars: 4 },
        { k: 'a5', label: '5★ artifact', rate: 1.75, kind: 'art', stars: 5 },
        { k: 'rest', label: 'Other results (4★ / 5★ heroes and 4★ artifacts; split not published here)', rate: 96.725, kind: 'rest', stars: 4, rest: true },
      ],
    },
    galaxy: {
      name: 'Moonlight summon (Galaxy Bookmarks)',
      cost: { item: 'Galaxy Bookmarks', per: 5 },
      pity: 0,
      bonusEvery: 20, // every 20 summons one free summon that is a 4★ or 5★ Moonlight hero (epic7x 2022-04-13)
      source: 'community guide (PlayWhatever) for the rates; epic7x 2022-04-13 for the free summon every 20. Not confirmed',
      sure: false,
      rates: [
        { k: 'm5', label: '5★ Moonlight hero', rate: 2.5, kind: 'ml', stars: 5 },
        { k: 'm4', label: '4★ Moonlight hero', rate: 27.5, kind: 'ml', stars: 4 },
        { k: 'h3', label: '3★ hero', rate: 70, kind: 'hero', stars: 3, rest: true },
      ],
    },
  };

  // ---- pools -----------------------------------------------------------------------------------------------------------
  const ML_ELEMENTS = new Set(['light', 'dark']);
  const NOT_SUMMONED = [1, 2, 5, 6, 8, 9];
  const ART_NOT_SUMMONED = [1, 2, 3, 6, 7, 8, 9];
  /**
   * Who can come out of a summon. cb = CeciliaBot lists { heroes: [{ id, name, rarity, attribute, tags }], artifacts:
   * [{ id, name, rarity, tags }] }; fallback = the app's heroes [{ code, name, grade, element }] (+ artifacts [{ code,
   * name, rarity }]) when the lists can't be had. Returns { hero: {3,4,5}, ml: {4,5}, art: {3,4,5}, from }.
   */
  function pools(cb, fallback) {
    const P = { hero: { 3: [], 4: [], 5: [] }, ml: { 4: [], 5: [] }, art: { 3: [], 4: [], 5: [] }, from: '', unchecked: [] };
    const put = (h) => {
      const st = Number(h.stars);
      if (st === 3) P.hero[3].push(h);
      else if (ML_ELEMENTS.has(h.element) && P.ml[st]) P.ml[st].push(h);
      else if (P.hero[st]) P.hero[st].push(h);
    };
    if (cb && Array.isArray(cb.heroes) && cb.heroes.length > 100) {
      P.from = 'ceciliabot';
      for (const h of cb.heroes) {
        const t = h.tags || [];
        if (!t.includes(0) || NOT_SUMMONED.some((x) => t.includes(x))) continue;
        put({ code: h.id, name: h.name, stars: h.rarity, element: h.attribute });
      }
      for (const a of cb.artifacts || []) {
        const t = a.tags || [];
        const ok = (t.includes(0) && !ART_NOT_SUMMONED.some((x) => t.includes(x))) || t.includes('Covenant/Mystic Summons');
        if (ok && P.art[a.rarity]) P.art[a.rarity].push({ code: a.id, name: a.name, stars: a.rarity });
      }
      // heroes newer than the lists (in the app's own hero list only): in by element, marked as not checked
      // (by code and by name: the Fribbels data also has story copies such as a second "Mercedes" under c0002)
      const known = new Set(cb.heroes.map((h) => h.id));
      const nm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const names = new Set(cb.heroes.map((h) => nm(h.name)));
      P.unchecked = [];
      for (const h of (fallback && fallback.heroes) || [])
        if (!known.has(h.code) && !names.has(nm(h.name)) && [3, 4, 5].includes(Number(h.grade))) {
          const x = { code: h.code, name: h.name, stars: h.grade, element: h.element, unchecked: true };
          put(x);
          P.unchecked.push(x);
        }
    } else {
      P.from = 'hero list';
      for (const h of (fallback && fallback.heroes) || []) put({ code: h.code, name: h.name, stars: h.grade, element: h.element });
      for (const a of (fallback && fallback.artifacts) || []) if (P.art[a.rarity]) P.art[a.rarity].push({ code: a.code, name: a.name, stars: a.rarity });
    }
    return P;
  }

  // ---- rates -------------------------------------------------------------------------------------------------------------
  /** A banner's rates with your own numbers (by key) over the built-in ones; the "rest" row takes what is left. */
  function ratesOf(key, mine) {
    const b = BANNERS[key];
    const own = (mine && mine[key]) || {};
    const rows = b.rates.map((r) => ({ ...r, rate: typeof own[r.k] === 'number' && own[r.k] >= 0 ? own[r.k] : r.rate, mine: typeof own[r.k] === 'number' }));
    const rest = rows.find((r) => r.rest);
    if (rest && !rest.mine) {
      const other = rows.filter((r) => r !== rest).reduce((a, r) => a + r.rate, 0);
      rest.rate = Math.max(0, Math.round((100 - other) * 10000) / 10000);
    }
    return rows;
  }
  const total = (rows) => Math.round(rows.reduce((a, r) => a + r.rate, 0) * 10000) / 10000;

  // ---- one summon --------------------------------------------------------------------------------------------------------
  /** A random number generator from a seed (tests / repeatable runs). */
  function rngFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (list, rng) => (list && list.length ? list[Math.floor(rng() * list.length)] : null);
  const newState = () => ({ pulls: 0, since: 0, spent: 0, bonus: 0, fives: 0, featured: 0, got: {} });

  /**
   * One summon. opts: { featured: {code,name,stars}, chosen: [3 heroes], wish: [heroes], mine (own rates), pools, rng,
   * free (a bonus summon: 4★ / 5★ Moonlight only) }. Changes `state`; returns { kind, stars, code, name, featured,
   * pity (true when the pity gave it), ml, art }.
   */
  function pull(key, state, opts) {
    const b = BANNERS[key];
    const rng = opts.rng || Math.random;
    const P = opts.pools;
    let row;
    let pity = false;
    if (opts.free) {
      const r = ratesOf(key, opts.mine);
      const m5 = (r.find((x) => x.k === 'm5') || { rate: 2.5 }).rate;
      const m4 = (r.find((x) => x.k === 'm4') || { rate: 27.5 }).rate;
      row = rng() * (m5 + m4) < m5 ? { kind: 'ml', stars: 5 } : { kind: 'ml', stars: 4 };
    } else {
      if (b.pity && opts.featured && state.since >= b.pity) {
        row = { kind: 'featured', stars: 5 };
        pity = true;
      } else {
        const rows = ratesOf(key, opts.mine);
        const sum = total(rows);
        let x = rng() * sum;
        row = rows[rows.length - 1];
        for (const r of rows) {
          if (x < r.rate) {
            row = r;
            break;
          }
          x -= r.rate;
        }
      }
      state.pulls++;
      state.spent += b.cost.per;
    }
    let got = null;
    const k = row.kind;
    if (k === 'featured') got = opts.featured || pick(P.hero[5], rng);
    else if (k === 'chosen') got = pick(opts.chosen && opts.chosen.length ? opts.chosen : P.hero[5], rng);
    else if (k === 'featuredArt') got = opts.featuredArt || { code: '', name: 'Featured artifact', stars: 5 };
    else if (k === 'hero' && row.stars === 5 && opts.wish && opts.wish.length) got = pick(opts.wish, rng);
    else if (k === 'hero') got = pick(P.hero[row.stars], rng);
    else if (k === 'ml') got = pick(P.ml[row.stars], rng);
    else if (k === 'art') got = pick(P.art[row.stars], rng);
    const isFeat = !!(opts.featured && got && got.code === opts.featured.code);
    if (!opts.free) state.since = isFeat ? 0 : state.since + 1;
    if (row.stars === 5 && k !== 'art' && k !== 'featuredArt') state.fives++;
    if (isFeat) state.featured++;
    if (got && got.code) state.got[got.code] = (state.got[got.code] || 0) + 1;
    if (opts.free) state.bonus++;
    return { kind: k, stars: row.stars, code: got ? got.code : '', name: got ? got.name : row.label || '', featured: isFeat, pity, ml: k === 'ml' || (k === 'featured' && key === 'mystic'), art: k === 'art' || k === 'featuredArt', free: !!opts.free };
  }
  /** n summons (10 for a ten-summon); Moonlight summon's free summon after every 20 comes with them. */
  function pullMany(key, state, n, opts) {
    const out = [];
    const every = BANNERS[key].bonusEvery;
    for (let i = 0; i < n; i++) {
      out.push(pull(key, state, opts));
      if (every && state.pulls % every === 0) out.push(pull(key, state, { ...opts, free: true }));
    }
    return out;
  }

  // ---- planning ----------------------------------------------------------------------------------------------------------
  /**
   * Chance (0..1) to get ONE hero within n summons. rate in percent; pity = summons after which the next is sure
   * (0 = none); since = summons already done without it on this counter.
   */
  function chanceWithin(n, rate, pity = 0, since = 0) {
    const p = rate / 100;
    if (n <= 0) return 0;
    if (pity && n >= pity + 1 - since) return 1;
    return 1 - Math.pow(1 - p, n);
  }
  /** Average number of summons until the hero comes (with the pity), and the most it can take. */
  function expected(rate, pity = 0, since = 0) {
    const p = rate / 100;
    if (!pity) return { avg: p > 0 ? 1 / p : Infinity, max: Infinity };
    const m = Math.max(1, pity + 1 - since);
    let e = 0;
    for (let k = 0; k < m; k++) e += Math.pow(1 - p, k);
    return { avg: e, max: m };
  }
  /** Summons n for a chance q (no pity). */
  const pullsFor = (q, rate) => (rate > 0 ? Math.ceil(Math.log(1 - q) / Math.log(1 - rate / 100)) : Infinity);
  /** How many summons what you have buys: { pulls, left } (Skystones turn into bookmarks for Covenant summons). */
  function budget(key, { items = 0, skystones = 0 } = {}) {
    const c = BANNERS[key].cost;
    const fromStones = c.skystones ? Math.floor((Number(skystones) || 0) / c.skystones) : 0;
    const fromItems = Math.floor((Number(items) || 0) / c.per);
    return { pulls: fromItems + fromStones, fromItems, fromStones };
  }
  /** The chance of ONE particular hero per summon for a banner (percent). */
  function rateFor(key, opts = {}) {
    const rows = ratesOf(key, opts.mine);
    const P = opts.pools;
    const r = (k) => (rows.find((x) => x.k === k) || { rate: 0 }).rate;
    if (key === 'limited' || key === 'mystic') return r('feat');
    if (key === 'custom') return r('ch') / 3;
    if (key === 'covenant') {
      if (opts.wish && opts.wish.length) return r('h5') / opts.wish.length;
      const n = P ? P.hero[5].length : 0;
      return n ? r('h5') / n : 0;
    }
    if (key === 'galaxy') {
      const n = P ? P.ml[5].length : 0;
      return n ? r('m5') / n : 0;
    }
    return 0;
  }

  // ---- storage -----------------------------------------------------------------------------------------------------------
  const empty = () => ({ banner: 'limited', featured: '', chosen: [], wish: [], mine: {}, sim: {}, plan: {} });
  function normalize(s) {
    const e = empty();
    if (!s || typeof s !== 'object') return e;
    const codes = (l, n) => (Array.isArray(l) ? l.filter((c) => typeof c === 'string' && c).slice(0, n) : []);
    const mine = {};
    for (const k of Object.keys(BANNERS)) {
      const o = s.mine && s.mine[k];
      if (!o || typeof o !== 'object') continue;
      for (const r of BANNERS[k].rates) if (typeof o[r.k] === 'number' && o[r.k] >= 0 && o[r.k] <= 100) (mine[k] = mine[k] || {})[r.k] = o[r.k];
    }
    const sim = {};
    for (const k of Object.keys(BANNERS)) if (s.sim && s.sim[k]) sim[k] = { ...newState(), ...s.sim[k] };
    return {
      banner: BANNERS[s.banner] ? s.banner : e.banner,
      featured: typeof s.featured === 'string' ? s.featured : '',
      chosen: codes(s.chosen, 3),
      wish: codes(s.wish, 7),
      mine,
      sim,
      plan: s.plan && typeof s.plan === 'object' ? s.plan : {},
    };
  }

  const api = { KEY, POOL_KEY, BANNERS, pools, ratesOf, total, rngFrom, newState, pull, pullMany, chanceWithin, expected, pullsFor, budget, rateFor, empty, normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7Summon = api;
})(typeof window !== 'undefined' ? window : globalThis);
