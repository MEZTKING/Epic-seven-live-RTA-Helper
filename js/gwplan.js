/*
 * Guild War: the war plan (DEVLOG #114). Pure (Node + browser). Browser: window.E7GWPlan.
 * From this war's enemy defenses (scouted by hand or by snaps of each player's page): how far the scouting is, which
 * attacks to make with the attacks you have left, and the whole enemy side as text to paste for the guild.
 *
 *   progress(statuses, { teamsPerDefense })
 *        statuses = GW.warSummary(...).targets: [{ target, cleared, teams: [{ cleared }] }]
 *        -> { total, scouted, partly, unscouted, cleared, standing, byFort: [{ fort, total, scouted, cleared }] }
 *           scouted = every team of the defense has 3 heroes; partly = some heroes known
 *   myAttacks(statuses, { left, used, ideas, me, teamsPerDefense })
 *        the best `left` attacks, one after another, each with the heroes the ones before it left over (in the game a
 *        hero attacks once per war; `used` = the heroes of my attacks so far, [] when that rule is off).
 *        ideas(target, standing: [codes | null, …], exclude: Set) -> { teams: [{ team, score, reasons } | null, …] } | null
 *        (js/gwsuggest.js suggestBoth through the page). Defenders assigned to me come first, those assigned to
 *        somebody else are left out, a defense needs an idea for EVERY team still standing.
 *        -> [{ target, score, teams: [{ no, defense, attack, reasons } …] }]
 *   text(statuses, { enemyGuild, forts, nameOf, teamsPerDefense }) -> the enemy side as plain text (for a chat)
 *
 * The plan on the game (DEVLOG #126): a small card with my next attacks, shown on the overlay only while a Guild War
 * screen is on the game.
 *   card(plan, { left, nameOf, basis, max, empty }) -> { title, lines } (the first `max` attacks of myAttacks, each
 *        round with the team to use; the last line names the sources; `empty` = why nothing is planned, if known)
 *   gateStep(st, type, data, now, { holdMs, awayMs }) -> st   gateOn(st, now, { holdMs }) -> is a Guild War screen up?
 *        st starts as GATE0. Fed with the game watcher's events: the screen detector's 'screen:changed' (a taught
 *        Guild War screen: on; another taught screen: off), the Guild War readers (their facts and the 'guild:here'
 *        "still on this screen" beat of the overview and map readers: on for holdMs), other modules' readers (RTA
 *        draft / battle, gear, arena: off), the standby page (no war: off), 'vision:stopped' (off). An "away" of a
 *        Guild War reader (its page was left) ends it awayMs later unless another sign comes. Events read from a quick
 *        snap (data.snap) say nothing about what is on the game now and are skipped.
 */
(function (root) {
  'use strict';
  const key = (s) => String(s || '').trim().toLowerCase();
  const heroesOf = (tm) => ((tm && tm.heroes) || []).filter(Boolean);
  const full = (tm) => heroesOf(tm).length >= 3;

  function progress(statuses, { teamsPerDefense = 2 } = {}) {
    const out = { total: 0, scouted: 0, partly: 0, unscouted: 0, cleared: 0, standing: 0, byFort: [] };
    const forts = new Map();
    for (const s of statuses || []) {
      const t = s.target;
      const teams = (t.teams || []).slice(0, teamsPerDefense);
      const all = teams.length >= teamsPerDefense && teams.every(full);
      const some = teams.some((tm) => heroesOf(tm).length > 0);
      out.total++;
      if (all) out.scouted++;
      else if (some) out.partly++;
      else out.unscouted++;
      if (s.cleared) out.cleared++;
      else out.standing++;
      const f = t.tower || '';
      if (!forts.has(f)) forts.set(f, { fort: f, total: 0, scouted: 0, cleared: 0 });
      const x = forts.get(f);
      x.total++;
      if (all) x.scouted++;
      if (s.cleared) x.cleared++;
    }
    out.byFort = [...forts.values()];
    return out;
  }

  function myAttacks(statuses, { left = 3, used = [], ideas, me = '', teamsPerDefense = 2 } = {}) {
    if (!ideas || left <= 0) return [];
    const taken = new Set(used);
    let open = (statuses || []).filter((s) => !s.cleared && (!s.target.assignedTo || key(s.target.assignedTo) === key(me)));
    const out = [];
    while (out.length < left && open.length) {
      let best = null;
      for (const s of open) {
        const t = s.target;
        // the teams still standing, each with its 3 heroes known (an unscouted team cannot be planned for)
        const standing = (t.teams || []).slice(0, teamsPerDefense).map((tm, i) => (!(s.teams[i] && s.teams[i].cleared) && full(tm) ? heroesOf(tm) : null));
        const need = Array.from({ length: teamsPerDefense }, (_, i) => !(s.teams[i] && s.teams[i].cleared));
        if (!need.some(Boolean) || need.some((n, i) => n && !standing[i])) continue;
        const r = ideas(t, standing, taken);
        if (!r || need.some((n, i) => n && !(r.teams && r.teams[i]))) continue;
        const teams = r.teams.map((x, i) => (x && need[i] ? { no: i + 1, defense: standing[i], attack: x.team, score: x.score, reasons: x.reasons || [] } : null)).filter(Boolean);
        // the average over its teams, so a defense with one team left is not better just for that; mine first
        const score = teams.reduce((a, x) => a + x.score, 0) / teams.length + (t.assignedTo && key(t.assignedTo) === key(me) ? 100 : 0);
        if (!best || score > best.score) best = { target: t, score, teams, status: s };
      }
      if (!best) break;
      for (const x of best.teams) for (const c of x.attack) taken.add(c);
      open = open.filter((s) => s !== best.status);
      out.push({ target: best.target, score: best.score, teams: best.teams.map(({ no, defense, attack, reasons }) => ({ no, defense, attack, reasons })) });
    }
    return out;
  }

  function text(statuses, { enemyGuild = '', forts = [], nameOf = (c) => c, teamsPerDefense = 2 } = {}) {
    const rank = (t) => {
      const i = forts.indexOf(t.tower);
      return i < 0 ? forts.length : i;
    };
    const list = [...(statuses || [])].sort((a, b) => rank(a.target) - rank(b.target) || String(a.target.tower || '').localeCompare(String(b.target.tower || '')) || Number(!!a.target.keep) - Number(!!b.target.keep));
    const lines = [`Guild War${enemyGuild ? ` vs ${enemyGuild}` : ''}: enemy defenses`];
    let fort = null;
    for (const s of list) {
      const t = s.target;
      if ((t.tower || '') !== fort) {
        fort = t.tower || '';
        lines.push('', fort || 'Fortress not known');
      }
      const teams = Array.from({ length: teamsPerDefense }, (_, i) => {
        const hs = heroesOf((t.teams || [])[i]);
        const st = s.teams[i] || {};
        return `R${i + 1}${st.cleared ? ' ✓' : ''}: ${hs.length ? hs.map(nameOf).join(', ') : '?'}`;
      });
      lines.push(`${s.cleared ? '✓' : '•'} ${t.player}${t.keep ? ' (keep)' : ''}${t.assignedTo ? ` → ${t.assignedTo}` : ''} | ${teams.join(' | ')}`);
    }
    return lines.join('\n');
  }

  function card(plan, { left = 0, nameOf = (c) => c, basis = [], max = 3, empty = '' } = {}) {
    const n = Math.max(0, left);
    if (n <= 0) return { title: 'Guild War: no attacks left', lines: ['You have used all your attacks this war.'] };
    const list = (plan || []).slice(0, Math.max(1, max));
    const title = `My next attacks · ${n} left`;
    if (!list.length) return { title, lines: [empty || 'Nothing planned yet: no scouted enemy defense your heroes can take.'] };
    const lines = [];
    list.forEach((x, i) => {
      const t = x.target || {};
      lines.push(`${i + 1}. ${t.player || '?'}${t.tower ? ` · ${t.tower}` : ''}${t.keep ? ' (keep)' : ''}`);
      for (const tm of x.teams || []) lines.push(`   Round ${tm.no}: ${(tm.attack || []).map(nameOf).join(', ')}`);
    });
    if (basis.length) lines.push(`From your heroes · ${basis.join(', ')}`);
    return { title, lines };
  }

  // ---- is a Guild War screen on the game? (for the plan card on the overlay) --------------------------------------
  const GATE0 = Object.freeze({ gw: false, at: 0, screen: null });
  const GW_SIGN = /^guild:(here|forts|fortress|name-read|defense|offense|result|battle|note)$/;
  const OTHER_SIGN = /^(gear:(item|grid|hero|craft)|arena:(opponents|prep|result)|rta:(draft|battle|cr|art))$/;
  function gateStep(st, type, data, now, { holdMs = 20000, awayMs = 6000 } = {}) {
    const s = st || GATE0;
    const d = data && typeof data === 'object' ? data : {};
    if (d.snap) return s; // a picture kept by a quick snap: not what is on the game now
    const off = (screen = s.screen) => ({ gw: false, at: 0, screen });
    const on = (screen = s.screen) => ({ gw: true, at: now, screen });
    const byScreen = (screen) => {
      if (screen && /^gw-/.test(screen)) return on(screen);
      if (screen) return off(screen);
      return { ...s, screen: null };
    };
    if (type === 'screen:changed') return byScreen(d.screen || null);
    if (type === 'vision:status') {
      if (d.watching === false) return off(null);
      // (sent often: only a detected screen that is new counts, e.g. for a page opened while it is on; the screen
      // detector's changes, also to "none", come as 'screen:changed')
      return d.screen && d.screen !== s.screen ? byScreen(d.screen) : s;
    }
    if (type === 'vision:stopped' || type === 'guild:standby') return off(type === 'vision:stopped' ? null : s.screen);
    if (type === 'rta:stage') return d.stage && d.stage !== 'idle' ? off() : s;
    if (OTHER_SIGN.test(type)) return off();
    if (GW_SIGN.test(type)) {
      if (d.away) return s.gw ? { ...s, at: Math.min(s.at, now - holdMs + awayMs) } : s;
      return on();
    }
    return s;
  }
  function gateOn(st, now, { holdMs = 20000 } = {}) {
    const s = st || GATE0;
    if (s.screen && /^gw-/.test(s.screen)) return true;
    return !!s.gw && now - s.at < holdMs;
  }

  const api = { progress, myAttacks, text, card, GATE0, gateStep, gateOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7GWPlan = api;
})(typeof self !== 'undefined' ? self : this);
