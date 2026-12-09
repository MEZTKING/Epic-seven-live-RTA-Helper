/*
 * PvE progress read from the game (DEVLOG #131): what the Expedition and Trial of Constellation screens show.
 * Pure (Node + browser). Browser: window.E7PvEProgress. Storage: localStorage['e7-pve-progress'] (js/pve-log.js writes,
 * js/pve-app.js reads). Source label 'read from the game'; kept apart from the PvE setups ('my notes').
 *
 * Read on the owner's screens (tests/fixtures/screens/pve-expedition-wide.jpg, pve-constellation*-wide.jpg):
 *   Expedition: three WANTED posters (area, boss in two lines, "Completed: 1", two small counts under it: the
 *   magnifier's and the crossed swords'), "Sweep Friends' Posters 18 time(s)", "Sweep my Posters 2 time(s)",
 *   "Time left until refresh 6h", "Expedition Period … 6h left".
 *   Trial of Constellation: five boss portraits (the chosen one glows), the difficulty ("Perdition"), and either the
 *   rewards with "Info: Constellation" (not cleared) or "Perdition Difficulty CLEAR". No boss name is written on the
 *   screen: a boss is its place on the arc plus its picture; you can name it on the PvE page.
 *
 *   empty() / normalize(raw)
 *   duration(text)                    -> ms from "6h", "1d 3h", "35m", "2h 10m" (null when none)
 *   count(text)                       -> the first whole number (18 from "Sweep Friends' Posters 18 time(s)")
 *   clean(text)                       -> a name without stray marks around it ("Pain Pursuer * | Moroi" -> "Pain Pursuer Moroi")
 *   expedition(p, raw, now)           -> sets p.expedition = { at, posters: [{ area, boss, completed, found, fights }],
 *                                        sweepFriends, sweepMine, refreshAt, periodLeft }   raw: the texts read
 *   seeBoss(p, { diff, slot, q, pic, clear, other }, now) -> the boss record (one per difficulty + place; `other`:
 *                                        the picture there is not the one kept, so it is a new boss: record replaced)
 *   nameBoss(p, diff, slot, name)     -> true when named (the name also goes to p.names with the picture, so the same
 *                                        boss is named by itself at another difficulty or in another cycle)
 *   constellation(p)                  -> [{ diff, bosses: [record by slot] }]  newest difficulty first
 */
(function (root) {
  'use strict';
  const MAX_BOSSES = 60;
  const MAX_NAMES = 60;
  const empty = () => ({ version: 1, expedition: null, bosses: [], names: [] });
  const txt = (t, max = 60) => String(t === undefined || t === null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, max);
  function clean(t) {
    const w = String(t || '').replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim().split(' ');
    // a stray mark read next to the name: a short token without letters, or one or two letters at the end
    while (w.length > 1 && (!/\p{L}/u.test(w[w.length - 1]) || w[w.length - 1].length <= 2)) w.pop();
    while (w.length > 1 && !/\p{L}{2}/u.test(w[0])) w.shift();
    const s = w.join(' ');
    return /\p{L}{2}/u.test(s) ? s.slice(0, 60) : '';
  }
  function count(t) {
    const m = String(t || '').match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  function duration(t) {
    const s = String(t || '').toLowerCase();
    let ms = 0;
    let any = false;
    for (const [re, k] of [[/(\d+)\s*d/, 864e5], [/(\d+)\s*h/, 36e5], [/(\d+)\s*m(?!s)/, 6e4]]) {
      const m = s.match(re);
      if (m) {
        ms += Number(m[1]) * k;
        any = true;
      }
    }
    return any ? ms : null;
  }
  function normalize(raw) {
    const p = empty();
    if (!raw || typeof raw !== 'object') return p;
    const e = raw.expedition;
    if (e && typeof e === 'object' && Array.isArray(e.posters)) {
      p.expedition = {
        at: Number(e.at) || 0,
        posters: e.posters.filter((x) => x && x.boss).slice(0, 6).map((x) => ({ area: txt(x.area), boss: txt(x.boss), completed: num(x.completed), found: num(x.found), fights: num(x.fights) })),
        sweepFriends: num(e.sweepFriends),
        sweepMine: num(e.sweepMine),
        refreshAt: num(e.refreshAt),
        periodLeft: txt(e.periodLeft, 20),
      };
    }
    for (const b of Array.isArray(raw.bosses) ? raw.bosses : []) {
      if (!b || !txt(b.diff) || !(b.slot >= 0 && b.slot < 8)) continue;
      if (p.bosses.some((x) => x.diff === txt(b.diff) && x.slot === b.slot)) continue;
      p.bosses.push({ diff: txt(b.diff, 30), slot: b.slot | 0, q: qOk(b.q), pic: picOk(b.pic), name: txt(b.name), clear: !!b.clear, seenAt: num(b.seenAt) || 0, clearAt: num(b.clearAt) });
    }
    for (const n of Array.isArray(raw.names) ? raw.names : []) if (n && txt(n.name) && qOk(n.q)) p.names.push({ name: txt(n.name), q: n.q });
    return p;
  }
  const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const qOk = (q) => (q && typeof q.s === 'string' && q.s.length < 4000 && Number.isFinite(q.m) ? { s: q.s, m: q.m } : null);
  const picOk = (s) => (typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length < 30000 ? s : '');

  function expedition(p, raw, now = Date.now()) {
    const posters = [];
    for (const x of (raw && raw.posters) || []) {
      const boss = clean(`${(x && x.bossA) || ''} ${(x && x.bossB) || ''}`);
      if (!boss) continue;
      posters.push({ area: clean(x.area), boss, completed: count(x.done), found: count(x.n1), fights: count(x.n2) });
    }
    if (!posters.length) return null;
    const left = duration(raw.refresh);
    const per = String(raw.period || '').match(/\d+\s*[dhm](?:\s*\d+\s*[dhm])*/i);
    p.expedition = { at: now, posters, sweepFriends: count(raw.sweepFriends), sweepMine: count(raw.sweepMine), refreshAt: left === null ? null : now + left, periodLeft: per ? txt(per[0], 20) : '' };
    return p.expedition;
  }
  function seeBoss(p, d, now = Date.now()) {
    const diff = clean(d && d.diff);
    if (!diff || !(d.slot >= 0 && d.slot < 8)) return null;
    let b = p.bosses.find((x) => x.diff === diff && x.slot === d.slot);
    if (b && d.other) {
      p.bosses = p.bosses.filter((x) => x !== b);
      b = null;
    }
    if (!b) {
      b = { diff, slot: d.slot, q: null, pic: '', name: '', clear: false, seenAt: now, clearAt: null };
      p.bosses.push(b);
    }
    if (qOk(d.q)) b.q = qOk(d.q);
    if (picOk(d.pic)) b.pic = d.pic;
    if (d.name && !b.name) b.name = txt(d.name);
    if (d.clear && !b.clear) b.clearAt = now;
    if (!d.clear) b.clearAt = null;
    b.clear = !!d.clear;
    b.seenAt = now;
    if (p.bosses.length > MAX_BOSSES) p.bosses = p.bosses.sort((x, y) => y.seenAt - x.seenAt).slice(0, MAX_BOSSES);
    return b;
  }
  function nameBoss(p, diff, slot, name) {
    const b = p.bosses.find((x) => x.diff === diff && x.slot === slot);
    name = txt(name);
    if (!b || !name) return false;
    b.name = name;
    if (b.q) {
      p.names = p.names.filter((n) => n.name.toLowerCase() !== name.toLowerCase());
      p.names.push({ name, q: b.q });
      if (p.names.length > MAX_NAMES) p.names = p.names.slice(-MAX_NAMES);
    }
    return true;
  }
  function constellation(p) {
    const by = new Map();
    for (const b of p.bosses) {
      if (!by.has(b.diff)) by.set(b.diff, []);
      by.get(b.diff).push(b);
    }
    return [...by.entries()]
      .map(([diff, bosses]) => ({ diff, bosses: bosses.sort((a, b) => a.slot - b.slot), seenAt: Math.max(...bosses.map((b) => b.seenAt)) }))
      .sort((a, b) => b.seenAt - a.seenAt);
  }

  const api = { KEY: 'e7-pve-progress', empty, normalize, clean, count, duration, expedition, seeBoss, nameBoss, constellation };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7PvEProgress = api;
})(typeof self !== 'undefined' ? self : this);
