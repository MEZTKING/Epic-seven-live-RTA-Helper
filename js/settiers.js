/*
 * Set tier lists (DEVLOG #132): which gear SET is good on which hero, for RTA, PvE or Guild War, picked by hand from a
 * tier list you saw (a video, a guide, a guildmate) or your own picks. Each list is its own SOURCE: its name is the
 * label on every reason it gives, it can be switched off, and it has a trust weight (how much it counts). Lists are
 * never merged; when two lists rate the same hero and set, the strongest rating counts and both names are shown.
 *
 * The Gear Sorter uses it (js/gearsort.js `evaluateAll(..., { tiers })`): an item of a set rated for a hero you are
 * gearing fits that hero better (Top +8, Good +6, Niche +3, Avoid −4, times the list's trust), so it is kept / enhanced
 * for them sooner, and the reason says which list said so.
 *
 *   localStorage['e7-set-tiers'] = { lists: [{ id, name, url, trust, on, added, changed,
 *                                             rows: [{ id, set, use, grade, heroes: [code] }] }],
 *                                   uses: { rta: true, pve: true, gw: true },
 *                                   builtins: { [built-in list id]: { on, trust } } }
 *
 * BUILT-IN lists (DEVLOG #134): lists that come with the app (BUILTIN below), read from the owner's pictures of a
 * video's tier lists. They are their own sources too (own name, on / off, counts), are never stored in the owner's
 * lists (only their on / off and trust are) and cannot be edited: "Make my own copy" makes an ordinary list from one.
 *
 * Pure (no DOM). Browser: window.E7SetTiers. Node: require().
 */
(function (root) {
  'use strict';
  const KEY = 'e7-set-tiers';
  const USES = { rta: 'RTA', pve: 'PvE', gw: 'Guild War', any: 'any content' };
  const GRADES = { top: 'Top', good: 'Good', niche: 'Niche', avoid: 'Avoid' };
  const BONUS = { top: 8, good: 6, niche: 3, avoid: -4 };
  const TRUST = { 0.5: 'a little', 1: 'normal', 1.5: 'a lot' };
  const RANK = { top: 3, good: 2, niche: 1, avoid: 0 };


  // Lists that come with the app (DEVLOG #134), read from the owner's three pictures of a YouTube video's set tier lists
  // (Dec 2026) with js/tierpic.js and checked by eye. Heroes the reader could not name for sure are left out (`missing`).
  const BUILTIN = [
    {
      id: 'builtin-new-sets-2026-12',
      name: 'New Sets tier list (video, Dec 2026)',
      note: 'From the owner\'s pictures of a video\'s "New Sets Tier List REVISED".',
      missing: ['Weakening · Good · PvE: one hero (a blonde elf girl with a hair clip) was not recognised'],
      rows: [
        { set: 'WeakeningSet', use: 'rta', grade: 'good', heroes: ['c2042', 'c5111'] },
        { set: 'WeakeningSet', use: 'pve', grade: 'good', heroes: ['c4005', 'c1024', 'c1039', 'c3124', 'c4051', 'c1042'] },
        { set: 'WeakeningSet', use: 'gw', grade: 'niche', heroes: ['c5069', 'c1153', 'c2024', 'c1112', 'c5001', 'c2111', 'c6005', 'c2110', 'c1008', 'c1118', 'c2090', 'c2048'] },
        { set: 'FervorSet', use: 'rta', grade: 'good', heroes: ['c2099', 'c2037', 'c2082', 'c2069'] },
        { set: 'FervorSet', use: 'pve', grade: 'good', heroes: ['c1095'] },
        { set: 'FervorSet', use: 'gw', grade: 'niche', heroes: ['c1171', 'c2127', 'c2001', 'c2185', 'c2103', 'c2079', 'c1034', 'c1168', 'c5128'] },
      ],
    },
    {
      id: 'builtin-riposte-reversal-2026-12',
      name: 'Riposte / Reversal tier list (video, Dec 2026)',
      note: 'From the owner\'s picture of a video\'s "Who Uses Riposte/Reversal Sets" (BIS = Top, Can Be Good = Good, Niche/Tech or copium = Niche; not split by content).',
      missing: [],
      rows: [
        { set: 'RiposteSet', use: 'any', grade: 'top', heroes: ['c5110', 'c1173', 'c1023', 'c2102'] },
        { set: 'RiposteSet', use: 'any', grade: 'good', heroes: ['c2165', 'c2013', 'c2027', 'c1122', 'c2038', 'c4144'] },
        { set: 'RiposteSet', use: 'any', grade: 'niche', heroes: ['c2074', 'c3014', 'c2125', 'c2007', 'c1094', 'c5016'] },
        { set: 'ReversalSet', use: 'any', grade: 'top', heroes: ['c1022', 'c1104', 'c1070', 'c1131', 'c6003'] },
        { set: 'ReversalSet', use: 'any', grade: 'good', heroes: ['c2001', 'c1170'] },
        { set: 'ReversalSet', use: 'any', grade: 'niche', heroes: ['c2016', 'c1089', 'c1009', 'c1005'] },
      ],
    },
  ];

  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const empty = () => ({ lists: [], uses: { rta: true, pve: true, gw: true }, builtins: {} });

  function cleanRow(r) {
    if (!r || !r.set) return null;
    const heroes = [...new Set((Array.isArray(r.heroes) ? r.heroes : []).filter((c) => typeof c === 'string' && c))];
    return { id: r.id || uid('r'), set: String(r.set), use: USES[r.use] ? r.use : 'any', grade: GRADES[r.grade] ? r.grade : 'good', heroes };
  }
  function cleanList(l) {
    if (!l) return null;
    const trust = [0.5, 1, 1.5].includes(Number(l.trust)) ? Number(l.trust) : 1;
    return {
      id: l.id || uid('t'),
      name: String(l.name || 'Tier list').trim().slice(0, 80) || 'Tier list',
      url: typeof l.url === 'string' ? l.url.trim().slice(0, 400) : '',
      trust,
      on: l.on !== false,
      added: Number(l.added) || 0,
      changed: Number(l.changed) || Number(l.added) || 0,
      rows: (Array.isArray(l.rows) ? l.rows : []).map(cleanRow).filter(Boolean),
    };
  }
  function normalize(s) {
    const e = empty();
    if (!s || typeof s !== 'object') return e;
    const uses = { ...e.uses };
    for (const u of Object.keys(uses)) if (s.uses && s.uses[u] === false) uses[u] = false;
    const builtins = {};
    for (const b of BUILTIN) {
      const x = s.builtins && s.builtins[b.id];
      if (x && typeof x === 'object') builtins[b.id] = { on: x.on !== false, trust: [0.5, 1, 1.5].includes(Number(x.trust)) ? Number(x.trust) : 1 };
    }
    return { lists: (Array.isArray(s.lists) ? s.lists : []).map(cleanList).filter(Boolean), uses, builtins };
  }
  /** The built-in lists as lists (with this store's on / off and trust); `builtin: true`, ids fixed. */
  function builtinLists(s) {
    return BUILTIN.map((b) => {
      const x = (s && s.builtins && s.builtins[b.id]) || {};
      const l = cleanList({ id: b.id, name: b.name, trust: x.trust === undefined ? 1 : x.trust, on: x.on !== false, rows: b.rows.map((r, i) => ({ ...r, id: `${b.id}-r${i}` })) });
      return { ...l, builtin: true, note: b.note, missing: b.missing.slice() };
    });
  }
  /** Every list that can count: the built-in ones first, then the owner's own. */
  const all = (s) => [...builtinLists(s), ...s.lists];
  const isBuiltin = (id) => BUILTIN.some((b) => b.id === id);
  /** Switch a list (built-in or own) on or off. */
  function setOn(s, id, on) {
    if (isBuiltin(id)) s.builtins[id] = { ...(s.builtins[id] || { trust: 1 }), on: !!on };
    else if (listOf(s, id)) listOf(s, id).on = !!on;
    return s;
  }
  /** How much a list (built-in or own) counts: 0.5 / 1 / 1.5. */
  function setTrust(s, id, trust) {
    const t = [0.5, 1, 1.5].includes(Number(trust)) ? Number(trust) : 1;
    if (isBuiltin(id)) s.builtins[id] = { ...(s.builtins[id] || { on: true }), trust: t };
    else if (listOf(s, id)) listOf(s, id).trust = t;
    return s;
  }
  /** An editable copy of a list (built-in or own) as a new own list; a built-in original is switched off. */
  function copyList(s, id, now = Date.now()) {
    const src = all(s).find((l) => l.id === id);
    if (!src) return null;
    const l = cleanList({ name: `${src.name} (my copy)`.slice(0, 80), url: src.url, trust: src.trust, added: now, rows: src.rows.map((r) => ({ set: r.set, use: r.use, grade: r.grade, heroes: r.heroes.slice() })) });
    s.lists.push(l);
    if (src.builtin) setOn(s, id, false);
    return l;
  }

  // ---- editing (each returns the changed store; the caller saves it) ----------------------------------------------
  function addList(s, { name, url, trust } = {}, now = Date.now()) {
    const l = cleanList({ name, url, trust, added: now });
    s.lists.push(l);
    return l;
  }
  const listOf = (s, id) => s.lists.find((l) => l.id === id) || null;
  function removeList(s, id) {
    s.lists = s.lists.filter((l) => l.id !== id);
    return s;
  }
  function addRow(s, listId, { set, use, grade } = {}, now = Date.now()) {
    const l = listOf(s, listId);
    const r = l && cleanRow({ set, use, grade, heroes: [] });
    if (!r) return null;
    l.rows.push(r);
    l.changed = now;
    return r;
  }
  function rowOf(s, listId, rowId) {
    const l = listOf(s, listId);
    return (l && l.rows.find((r) => r.id === rowId)) || null;
  }
  function setRow(s, listId, rowId, patch, now = Date.now()) {
    const l = listOf(s, listId);
    const r = rowOf(s, listId, rowId);
    if (!r) return null;
    const c = cleanRow({ ...r, ...patch });
    Object.assign(r, c);
    l.changed = now;
    return r;
  }
  function removeRow(s, listId, rowId, now = Date.now()) {
    const l = listOf(s, listId);
    if (!l) return s;
    l.rows = l.rows.filter((r) => r.id !== rowId);
    l.changed = now;
    return s;
  }
  function addHero(s, listId, rowId, code, now = Date.now()) {
    const r = rowOf(s, listId, rowId);
    if (!r || !code || r.heroes.includes(code)) return false;
    r.heroes.push(code);
    listOf(s, listId).changed = now;
    return true;
  }
  function removeHero(s, listId, rowId, code, now = Date.now()) {
    const r = rowOf(s, listId, rowId);
    if (!r) return false;
    r.heroes = r.heroes.filter((c) => c !== code);
    listOf(s, listId).changed = now;
    return true;
  }

  // ---- reading -----------------------------------------------------------------------------------------------------
  const usedNow = (s, use) => use === 'any' || s.uses[use] !== false;
  /**
   * Every rating of one hero from the lists that are on (and the contents you count): [{ set, use, grade, bonus,
   * source, listId }], strongest first.
   */
  function forHero(s, code) {
    const out = [];
    for (const l of all(s)) {
      if (!l.on) continue;
      for (const r of l.rows) if (r.heroes.includes(code) && usedNow(s, r.use)) out.push({ set: r.set, use: r.use, grade: r.grade, bonus: Math.round(BONUS[r.grade] * l.trust * 10) / 10, source: l.name, listId: l.id });
    }
    return out.sort((a, b) => Math.abs(b.bonus) - Math.abs(a.bonus) || RANK[b.grade] - RANK[a.grade]);
  }
  /** Which heroes a set is rated for: [{ code, use, grade, bonus, source }] (lists that are on). */
  function forSet(s, set) {
    const out = [];
    for (const l of all(s)) {
      if (!l.on) continue;
      for (const r of l.rows) if (r.set === set && usedNow(s, r.use)) for (const code of r.heroes) out.push({ code, use: r.use, grade: r.grade, bonus: Math.round(BONUS[r.grade] * l.trust * 10) / 10, source: l.name });
    }
    return out.sort((a, b) => b.bonus - a.bonus);
  }
  /** "Good for RTA (Wulf video)" */
  const phrase = (x, setName) => `${setName ? setName + ' ' : ''}${GRADES[x.grade].toLowerCase()}${x.use === 'any' ? '' : ` for ${USES[x.use]}`} (${x.source})`;
  /**
   * What the Gear Sorter needs: { [hero code]: { [set]: { bonus, grade, use, why } } }. For one hero and set the
   * strongest rating counts ("Avoid" only when no list rates it positively); `why` names every list that rated it.
   */
  function sortMap(s, setName) {
    const map = {};
    const name = (set) => (setName ? setName(set) : String(set).replace(/Set$/, ''));
    for (const l of all(s)) {
      if (!l.on) continue;
      for (const r of l.rows) {
        if (!usedNow(s, r.use)) continue;
        const bonus = Math.round(BONUS[r.grade] * l.trust * 10) / 10;
        for (const code of r.heroes) {
          const h = map[code] || (map[code] = {});
          const cur = h[r.set];
          const x = { bonus, grade: r.grade, use: r.use, source: l.name };
          if (!cur) h[r.set] = { ...x, all: [x] };
          else {
            cur.all.push(x);
            const better = (bonus > 0 && bonus > cur.bonus) || (cur.bonus < 0 && bonus > cur.bonus);
            if (better) Object.assign(cur, x);
          }
        }
      }
    }
    for (const code of Object.keys(map))
      for (const set of Object.keys(map[code])) {
        const e = map[code][set];
        const seen = new Set();
        const parts = e.all.sort((a, b) => b.bonus - a.bonus).filter((x) => (seen.has(x.source + x.use + x.grade) ? false : seen.add(x.source + x.use + x.grade)));
        e.why = `${name(set)} set: ${parts.map((x) => phrase(x)).join('; ')}`;
        delete e.all;
      }
    return map;
  }
  function count(s) {
    let rows = 0;
    let picks = 0;
    const ls = all(s);
    for (const l of ls) {
      rows += l.rows.length;
      for (const r of l.rows) picks += r.heroes.length;
    }
    return { lists: ls.length, own: s.lists.length, on: ls.filter((l) => l.on).length, rows, picks };
  }

  function load(storage) {
    try {
      const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      return normalize(st ? JSON.parse(st.getItem(KEY) || 'null') : null);
    } catch (_) {
      return empty();
    }
  }
  function save(s, storage) {
    try {
      const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (st) st.setItem(KEY, JSON.stringify(normalize(s)));
    } catch (_) { /* full: nothing saved */ }
  }

  const api = { KEY, USES, GRADES, BONUS, TRUST, BUILTIN, empty, builtinLists, all, isBuiltin, setOn, setTrust, copyList, normalize, addList, removeList, listOf, addRow, setRow, removeRow, addHero, removeHero, forHero, forSet, sortMap, phrase, count, load, save };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7SetTiers = api;
})(typeof window !== 'undefined' ? window : globalThis);
