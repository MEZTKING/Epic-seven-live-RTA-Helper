/*
 * PvE screens read from the game (DEVLOG #130): the pure part of js/vision/readers/pve-team.js and js/pve-log.js.
 * Pure (Node + browser). Browser: window.E7PvEScreen.
 *
 * Measured on the owner's Advent screens (2000×1070, tests/fixtures/screens/pve-advent-*.jpg), what the text reader gives:
 *   title "Advent (2" (the "?" button right after it), boss "Dazzled Magnar", rows "Hard v" / "Hell v" / "Epic Hell v"
 *   (the green tick reads as "v"), costs "25" / "40" / "50", the Start button "40/76" (the stage's cost first).
 * The event's title art ("Enraged Blazing Emissary") does not read reliably, so the boss name stands for the stage.
 *
 *   contentName(text, known)        -> the content's name: one of `known` when it matches, else the cleaned text ('' when none)
 *   levelName(text)                 -> 'Epic Hell' from 'Epic Hell v' ('' when nothing usable)
 *   number(text)                    -> the first whole number (40 from '40/76'), or null
 *   levels(names, costs)            -> [{ name, cost }] of the rows that read
 *   levelFor(levels, cost)          -> the row's name with that cost ('' when none or more than one)
 *   bossName(text)                  -> cleaned boss name ('' when nothing usable)
 *   teams(places, { minEmpty })     -> { teams: [[codes]], unsure: n }  places: [[{ code, score, sure } | null ×4] ×n];
 *                                      a sure hero is taken, an unsure one under `minEmpty` (0.6) is an empty place,
 *                                      one above it counts as unsure (the team is then not taken)
 *   stageInfo(stage, team, maxAge, now) -> { boss, level } for a team screen, from the last difficulty screen of the
 *                                      same content seen within maxAge ms (12 h)
 */
(function (root) {
  'use strict';
  const words = (t) => String(t || '').replace(/[^\p{L}\p{N}' &-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const norm = (t) => words(t).toLowerCase();
  function dist(a, b) {
    const m = a.length;
    const n = b.length;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // words of one or two letters after the name are the "?" button and the like
  const strip = (t) => {
    const w = words(t).split(' ');
    while (w.length > 1 && w[w.length - 1].replace(/[^\p{L}]/gu, '').length < 3) w.pop();
    return w.join(' ').replace(/^[^\p{L}]+/u, '');
  };
  function contentName(text, known = []) {
    const t = strip(text);
    if (!/\p{L}{3}/u.test(t)) return '';
    const lo = t.toLowerCase();
    let best = null;
    for (const k of known) {
      const kl = String(k).toLowerCase();
      // the title may be cut off (a long name) or carry a stray letter
      const d = lo.startsWith(kl) || (kl.startsWith(lo) && lo.length >= 5) ? 0 : dist(lo, kl);
      if (d <= Math.max(1, Math.floor(kl.length / 5)) && (!best || d < best.d)) best = { k, d };
    }
    return best ? best.k : t.slice(0, 60);
  }
  function levelName(text) {
    const t = strip(String(text || '').replace(/\s+[vV✓✔]\s*$/, ''));
    return /\p{L}{3}/u.test(t) ? t.slice(0, 30) : '';
  }
  function number(text) {
    const m = String(text || '').replace(/[,.](?=\d{3}\b)/g, '').match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  function levels(names, costs) {
    const out = [];
    (names || []).forEach((n, i) => {
      const name = levelName(n);
      const cost = number((costs || [])[i]);
      if (name) out.push({ name, cost: cost > 0 && cost < 1000 ? cost : null });
    });
    return out;
  }
  function levelFor(list, cost) {
    if (!(cost > 0)) return '';
    const hit = (list || []).filter((l) => l.cost === cost);
    return hit.length === 1 ? hit[0].name : '';
  }
  function bossName(text) {
    const t = strip(text);
    return /\p{L}{3}/u.test(t) ? t.slice(0, 60) : '';
  }
  function teams(places, { minEmpty = 0.6 } = {}) {
    let unsure = 0;
    const out = (places || []).map((team) =>
      (team || [])
        .map((p) => {
          if (!p || !p.code) return null;
          if (p.sure) return p.code;
          if ((p.score || 0) >= minEmpty) unsure++;
          return null;
        })
        .filter(Boolean),
    );
    return { teams: out, unsure };
  }
  function stageInfo(stage, team, maxAge = 12 * 3600e3, now = Date.now()) {
    if (!stage || !team || !stage.content || norm(stage.content) !== norm(team.content) || !(now - (stage.at || 0) <= maxAge)) return { boss: '', level: '' };
    return { boss: stage.boss || '', level: levelFor(stage.levels, team.cost) };
  }

  const api = { contentName, levelName, number, levels, levelFor, bossName, teams, stageInfo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7PvEScreen = api;
})(typeof self !== 'undefined' ? self : this);
