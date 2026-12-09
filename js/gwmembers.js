/*
 * Guild War: the members over several wars (DEVLOG #120). Pure (Node + browser). Browser: window.E7GWMembers.
 * js/gwreport.js looks at one war; this lines the last wars up per member: attacks used and left unused, round
 * results, how their defense did, and who keeps leaving attacks unused. From the guild's own records only (source
 * 'guild records'): an attack nobody logged looks like an unused one, so a war in which less than a third of all
 * attacks was logged is "thin": it is shown, but never counted as somebody's unused attacks.
 *
 *   build(state, { rules, last = 5 }) -> {
 *     wars:    [{ id, enemyGuild, startedAt, used, total, thin }]            newest first, at most `last`, wars with records
 *     members: [{ name, wars (not thin), used, possible, unused, idleWars, rounds, wins, losses, held, lost,
 *                 perWar: [{ used, wins, rounds } per war of `wars`], flag: null | 'idle' | 'unused' | 'strong' }]
 *     lines:   [text]
 *   }
 *   text(report) -> plain text for the guild's chat
 * Needs js/gwreport.js (and through it js/guildwar.js).
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const RPOF = () => (node ? require('./gwreport.js') : root.E7GWReport);
  const GWOF = () => (node ? require('./guildwar.js') : root.RTAGuildWar);
  const pk = (n) => String(n || '').trim().toLowerCase();
  const THIN = 1 / 3;

  function build(state, { rules = null, last = 5 } = {}) {
    const RP = RPOF();
    rules = rules || GWOF().DEFAULT_RULES;
    const active = new Set([...state.attacks.map((a) => a.warId), ...state.defenses.map((d) => d.warId)]);
    const wars = (state.wars || [])
      .filter((w) => active.has(w.id))
      .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))
      .slice(0, last);
    const known = new Map(state.members.map((m) => [pk(m.name), m.name]));
    const mm = new Map([...known].map(([k, name]) => [k, { name, wars: 0, used: 0, possible: 0, unused: 0, idleWars: 0, rounds: 0, wins: 0, losses: 0, held: 0, lost: 0, perWar: [], flag: null }]));
    const out = { wars: [], members: [], lines: [] };
    wars.forEach((w, i) => {
      const r = RP.build(state, w.id, { rules });
      const thin = !r.attack.tokensTotal || r.attack.tokensUsed / r.attack.tokensTotal < THIN;
      out.wars.push({ id: w.id, enemyGuild: w.enemyGuild || '', startedAt: w.startedAt || '', used: r.attack.tokensUsed, total: r.attack.tokensTotal, thin });
      for (const s of r.members) {
        const m = mm.get(pk(s.name));
        if (!m) continue; // (someone who left the guild: not in the members list any more)
        m.perWar[i] = { used: s.used, wins: s.wins, rounds: s.rounds };
        m.rounds += s.rounds; m.wins += s.wins; m.losses += s.losses; m.held += s.held; m.lost += s.lost;
        m.used += s.used;
        if (!thin) {
          m.wars++;
          m.possible += rules.attacksPerMember;
          m.unused += s.left;
          if (s.used === 0) m.idleWars++;
        }
      }
    });
    for (const m of mm.values()) {
      for (let i = 0; i < out.wars.length; i++) if (!m.perWar[i]) m.perWar[i] = { used: 0, wins: 0, rounds: 0 };
      if (m.wars >= 2 && m.idleWars === m.wars) m.flag = 'idle';
      else if (m.wars >= 2 && m.unused / m.possible >= 0.4) m.flag = 'unused';
      else if (m.rounds >= 6 && m.wins / m.rounds >= 0.75 && m.unused === 0) m.flag = 'strong';
    }
    out.members = [...mm.values()].sort((a, b) => b.wins - a.wins || b.used - a.used || a.name.localeCompare(b.name));
    const counted = out.wars.filter((w) => !w.thin).length;
    const L = out.lines;
    if (!out.wars.length) return out;
    L.push(`${out.wars.length} war${out.wars.length === 1 ? '' : 's'} with records${counted < out.wars.length ? `, ${out.wars.length - counted} of them thin (few attacks logged: not counted as unused attacks)` : ''}.`);
    const idle = out.members.filter((m) => m.flag === 'idle').map((m) => m.name);
    const unused = out.members.filter((m) => m.flag === 'unused').sort((a, b) => b.unused - a.unused).map((m) => `${m.name} (${m.unused} of ${m.possible})`);
    const strong = out.members.filter((m) => m.flag === 'strong').map((m) => `${m.name} (${m.wins}-${m.losses})`);
    if (idle.length) L.push(`No attack logged in any counted war: ${idle.join(', ')}.`);
    if (unused.length) L.push(`Often leave attacks unused: ${unused.join(', ')}.`);
    if (strong.length) L.push(`Use every attack and win most rounds: ${strong.join(', ')}.`);
    return out;
  }

  function text(r) {
    const L = [`Guild War members over the last ${r.wars.length} war${r.wars.length === 1 ? '' : 's'}`];
    L.push(...r.lines);
    for (const m of r.members) L.push(`${m.name}: attacks ${m.used}${m.possible ? `, unused ${m.unused} of ${m.possible}` : ''}, rounds ${m.wins}-${m.losses}, defense held ${m.held} / lost ${m.lost}`);
    L.push('(only what was logged in Orbis Lens)');
    return L.join('\n');
  }

  const api = { build, text };
  if (node) module.exports = api;
  else root.E7GWMembers = api;
})(typeof self !== 'undefined' ? self : this);
