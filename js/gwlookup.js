/*
 * Guild War: look up all enemies of a war on the official record site in one go (DEVLOG #126). Pure (Node + browser).
 * Browser: window.E7GWLookup. The lookups themselves run in js/records-app.js (E7RecordsApp.lookup, desktop only), one
 * player at a time; this module only decides who still needs one, in which order, and the short line on each card.
 *
 *   pending(statuses, { cached, now, maxAgeMs, forts }) -> [names] still to look up, each player once
 *        statuses = GW.warSummary(...).targets: [{ target: { player, tower, keep }, cleared }]
 *        cached(name) -> the record cache entry ({ at, missing?, summary? }) or null; an entry younger than maxAgeMs
 *        (default 12 h, as js/records-app.js) counts as looked up, also "not found".
 *        Order: defenders still standing first, then the fortresses in the game's order (`forts`), the keep last.
 *   summary(entry, { nameOf, picks }) -> one short line (grade, games, win rate, most picked heroes) or ''
 *   progress(done, total) -> "3 of 12"
 */
(function (root) {
  'use strict';
  const key = (s) => String(s || '').trim().toLowerCase();
  const FRESH_MS = 12 * 3600 * 1000;

  function pending(statuses, { cached = () => null, now = Date.now(), maxAgeMs = FRESH_MS, forts = [] } = {}) {
    const rank = (t) => {
      const i = forts.indexOf(t.tower);
      return i < 0 ? forts.length : i;
    };
    const list = [...(statuses || [])]
      .filter((s) => s && s.target && String(s.target.player || '').trim().length >= 2)
      .sort((a, b) => Number(!!a.cleared) - Number(!!b.cleared) || rank(a.target) - rank(b.target) || String(a.target.tower || '').localeCompare(String(b.target.tower || '')) || Number(!!a.target.keep) - Number(!!b.target.keep));
    const seen = new Set();
    const out = [];
    for (const s of list) {
      const name = String(s.target.player).trim();
      const k = key(name);
      if (seen.has(k)) continue;
      seen.add(k);
      const e = cached(name);
      const at = e && Date.parse(e.at);
      if (e && Number.isFinite(at) && now - at < maxAgeMs) continue;
      out.push(name);
    }
    return out;
  }

  const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
  function summary(entry, { nameOf = (c) => c, picks = 3 } = {}) {
    if (!entry) return '';
    if (entry.missing) return 'not found on the record site (the name may be spelled differently there)';
    const s = entry.summary;
    if (!s || !s.games) return `${entry.grade ? cap(entry.grade) + ' · ' : ''}no arena games on record`;
    const top = (s.picks || []).slice(0, picks).map((p) => nameOf(p.code));
    return `${entry.grade ? cap(entry.grade) + ' · ' : ''}${s.games} arena games, ${Math.round((s.wins / s.games) * 100)}% won${top.length ? ` · most picked: ${top.join(', ')}` : ''}`;
  }

  const progress = (done, total) => `${done} of ${total}`;

  const api = { pending, summary, progress, FRESH_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7GWLookup = api;
})(typeof self !== 'undefined' ? self : this);
