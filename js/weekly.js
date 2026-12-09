/*
 * "This week" on the home page (DEVLOG #125). Pure (Node + browser). Browser: window.E7Weekly.
 * The last 7 days across the modules, counted from what is kept on this PC only (each module's own storage key; nothing
 * is fetched, nothing is merged: one part per module, each says where it comes from).
 *
 *   build(read, now) -> { since, parts: [{ id, label, from, won, lost, text }], guildShared, empty }
 *       read(key) -> the parsed value of that storage key (or null); now: ms
 *     rta    'rta-helper-v2'.matches   your own matches (`date`); played for fun and imported data sets are left out
 *     arena  'e7-arena'.fights         (`at`, ms); played for fun left out
 *     guild  'rta-guild-<guildCode>'   attack records logged by you ('e7-guild-conn'.myName, `at`), as kept on this PC.
 *                                      A guild shared live keeps its records online (Firebase), not here: guildShared
 *                                      is then true and only what this PC still holds is counted.
 *     pve    'e7-pve'.runs             cleared / failed (`at`)
 *   A part with nothing in the week is left out; empty: no part at all.
 */
(function (root) {
  'use strict';
  const DAY = 24 * 60 * 60 * 1000;
  const toMs = (at) => (typeof at === 'number' ? at : Date.parse(at || ''));
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const list = (x) => (Array.isArray(x) ? x : []);
  const name = (s) => String(s || '').trim().toLowerCase();

  function build(read, now = Date.now()) {
    const get = (k) => {
      try {
        return read(k);
      } catch (_) {
        return null;
      }
    };
    const since = now - 7 * DAY;
    const inWeek = (at) => {
      const t = toMs(at);
      return Number.isFinite(t) && t >= since && t <= now + 5 * 60 * 1000;
    };
    const parts = [];
    const add = (id, label, from, won, lost, text) => {
      if (won + lost > 0) parts.push({ id, label, from, won, lost, text });
    };
    const wl = (xs, win, loss) => [xs.filter((x) => x.result === win).length, xs.filter((x) => x.result === loss).length];

    const rta = get('rta-helper-v2');
    const mine = list(rta && rta.matches).filter((m) => m && !m.fun && !/^import:/.test(String(m.source || '')) && inWeek(m.date));
    const [rw, rl] = wl(mine, 'win', 'loss');
    add('rta', 'RTA', 'your matches (RTA page)', rw, rl, `${rw} won, ${rl} lost`);

    const ar = get('e7-arena');
    const fights = list(ar && ar.fights).filter((f) => f && !f.fun && inWeek(f.at));
    const [aw, al] = wl(fights, 'win', 'loss');
    add('arena', 'Arena', 'fights logged from the game (Arena page)', aw, al, `${aw} won, ${al} lost`);

    const conn = get('e7-guild-conn') || {};
    const guildShared = !!(conn.guildCode && conn.config);
    if (conn.guildCode && name(conn.myName)) {
      // newest copy of each record wins (as js/guildwar.js buildState does); deleted ones do not count
      const byId = new Map();
      for (const r of list(get(`rta-guild-${conn.guildCode}`))) {
        if (!r || !r.id) continue;
        const prev = byId.get(r.id);
        if (!prev || String(r.updatedAt || '') >= String(prev.updatedAt || '')) byId.set(r.id, r);
      }
      const att = [...byId.values()].filter((r) => r.type === 'attack' && !r.deleted && name(r.by) === name(conn.myName) && inWeek(r.at));
      const [gw, gl] = wl(att, 'win', 'loss');
      add('guild', 'Guild War', guildShared ? 'your attacks still kept on this PC (the guild shares the rest online)' : 'your attacks (Guild War page, this PC)', gw, gl, `${plural(gw + gl, 'attack')}: ${gw} won, ${gl} lost`);
    }

    const pve = get('e7-pve');
    const runs = list(pve && pve.runs).filter((r) => r && inWeek(r.at));
    const [pc, pf] = wl(runs, 'clear', 'fail');
    add('pve', 'PvE', 'runs you logged (PvE page)', pc, pf, `${plural(pc + pf, 'run')}: ${pc} cleared, ${pf} failed`);

    return { since, parts, guildShared, empty: !parts.length };
  }

  const api = { build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7Weekly = api;
})(typeof self !== 'undefined' ? self : this);
