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

  const api = { progress, myAttacks, text };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7GWPlan = api;
})(typeof self !== 'undefined' ? self : this);
