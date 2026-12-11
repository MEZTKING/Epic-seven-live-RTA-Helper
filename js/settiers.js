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
 *                                   uses: { rta: true, pve: true, gw: true } }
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

  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const empty = () => ({ lists: [], uses: { rta: true, pve: true, gw: true } });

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
    return { lists: (Array.isArray(s.lists) ? s.lists : []).map(cleanList).filter(Boolean), uses };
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
    for (const l of s.lists) {
      if (!l.on) continue;
      for (const r of l.rows) if (r.heroes.includes(code) && usedNow(s, r.use)) out.push({ set: r.set, use: r.use, grade: r.grade, bonus: Math.round(BONUS[r.grade] * l.trust * 10) / 10, source: l.name, listId: l.id });
    }
    return out.sort((a, b) => Math.abs(b.bonus) - Math.abs(a.bonus) || RANK[b.grade] - RANK[a.grade]);
  }
  /** Which heroes a set is rated for: [{ code, use, grade, bonus, source }] (lists that are on). */
  function forSet(s, set) {
    const out = [];
    for (const l of s.lists) {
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
    for (const l of s.lists) {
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
    for (const l of s.lists) {
      rows += l.rows.length;
      for (const r of l.rows) picks += r.heroes.length;
    }
    return { lists: s.lists.length, on: s.lists.filter((l) => l.on).length, rows, picks };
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

  const api = { KEY, USES, GRADES, BONUS, TRUST, empty, normalize, addList, removeList, listOf, addRow, setRow, removeRow, addHero, removeHero, forHero, forSet, sortMap, phrase, count, load, save };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7SetTiers = api;
})(typeof window !== 'undefined' ? window : globalThis);
