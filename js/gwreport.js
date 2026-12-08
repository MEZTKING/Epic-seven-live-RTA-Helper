/*
 * Guild War: the end-of-war report (DEVLOG #115). Pure (Node + browser). Browser: window.E7GWReport.
 * From the guild's own records of one war (js/guildwar.js: targets, attacks, defenses; source 'guild records'): how it
 * went, who attacked, which of our defenses held, what beat us, and what to change for the next war. Only what was
 * logged (read from the game's battle windows or typed in): a battle nobody opened is not in it; the report says how
 * much it has to go on.
 *
 *   build(state, warId, { rules, nameOf }) -> null | {
 *     war: { enemyGuild, season, startedAt, status },
 *     attack:  { tokensUsed, tokensTotal, rounds, wins, losses, defenders, cleared, teamsCleared, teamsTotal },
 *     defense: { rounds, held, lost },
 *     members: [{ name, used, left, rounds, wins, losses, held, lost }]          most wins first
 *     unused:  [{ name, left }]                                                 members with attacks left
 *     ourDefenses:  [{ member, team, heroes, held, lost, games }]               the ones that fell most first
 *     beatUs:       [{ heroes, wins, games, attackers: [names] }]               enemy attack teams, most wins first
 *     threats:      [{ code, wins, games }]                                     enemy heroes in the teams that beat us
 *     bestAttacks:  [{ heroes, wins, games, by: [names] }]                      our attack teams, most wins first
 *     stoppedUs:    [{ heroes, losses, games, players: [names] }]               enemy defenses we lost to most
 *     standing:     [{ player, tower, teams: [1, 2] }]                          enemy teams not cleared
 *     advice:       [text]                                                      what to change, from the above
 *   }
 *   text(report, { nameOf }) -> the report as plain text (for the guild's chat)
 */
(function (root) {
  'use strict';
  const GWOF = () => (typeof module !== 'undefined' && module.exports ? require('./guildwar.js') : root.RTAGuildWar); // (looked up when used: script order)
  const key = (hs) => (hs || []).filter(Boolean).slice().sort().join('+');
  const pk = (n) => String(n || '').trim().toLowerCase();

  function build(state, warId, { rules = null, nameOf = (c) => c } = {}) {
    const GW = GWOF();
    rules = rules || GW.DEFAULT_RULES;
    const war = (state.wars || []).find((w) => w.id === warId);
    if (!war) return null;
    const sum = GW.warSummary(state, warId, rules);
    const attacks = state.attacks.filter((a) => a.warId === warId);
    const defenses = state.defenses.filter((d) => d.warId === warId);
    const targetsById = new Map(state.targets.map((t) => [t.id, t]));
    const used = GW.attacksUsed(state.attacks, warId);

    // members
    const mm = new Map();
    const get = (n) => {
      const k = pk(n);
      if (!mm.has(k)) mm.set(k, { name: n, used: 0, left: rules.attacksPerMember, rounds: 0, wins: 0, losses: 0, held: 0, lost: 0 });
      return mm.get(k);
    };
    for (const m of state.members) get(m.name);
    for (const a of attacks) {
      const s = get(a.by);
      s.rounds++;
      if (a.result === 'win') s.wins++;
      else s.losses++;
    }
    for (const d of defenses) {
      const s = get(d.member);
      if (d.result === 'held') s.held++;
      else s.lost++;
    }
    for (const s of mm.values()) {
      s.used = used.get(pk(s.name)) || 0;
      s.left = Math.max(0, rules.attacksPerMember - s.used);
    }
    const members = [...mm.values()].sort((a, b) => b.wins - a.wins || b.rounds + b.held + b.lost - (a.rounds + a.held + a.lost) || a.name.localeCompare(b.name));
    const known = new Set(state.members.map((m) => pk(m.name)));
    const unused = members.filter((m) => m.left > 0 && known.has(pk(m.name))).map((m) => ({ name: m.name, left: m.left })).sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));

    // our defenses, and the enemy teams that attacked them
    const od = new Map();
    const bu = new Map();
    const th = new Map();
    for (const d of defenses) {
      const k = `${pk(d.member)}|${d.team}`;
      const x = od.get(k) || { member: d.member, team: Number(d.team) || 1, heroes: [], held: 0, lost: 0, games: 0 };
      if ((d.heroes || []).length) x.heroes = d.heroes; // (the line-up of the newest record that has one)
      x.games++;
      if (d.result === 'held') x.held++;
      else x.lost++;
      od.set(k, x);
      const ah = (d.attackerHeroes || []).filter(Boolean);
      if (ah.length >= 2) {
        const y = bu.get(key(ah)) || { heroes: ah, wins: 0, games: 0, attackers: [] };
        y.games++;
        if (d.result !== 'held') y.wins++;
        if (d.attacker && !y.attackers.includes(d.attacker)) y.attackers.push(d.attacker);
        bu.set(key(ah), y);
        for (const c of new Set(ah)) {
          const z = th.get(c) || { code: c, wins: 0, games: 0 };
          z.games++;
          if (d.result !== 'held') z.wins++;
          th.set(c, z);
        }
      }
    }
    // a member's saved defense fills in the heroes when no record had them
    for (const x of od.values()) {
      if (x.heroes.length) continue;
      const m = state.members.find((y) => pk(y.name) === pk(x.member));
      x.heroes = (((m && m.defense) || [])[x.team - 1] || {}).heroes || [];
    }
    const ourDefenses = [...od.values()].sort((a, b) => b.lost - a.lost || a.held - b.held || a.member.localeCompare(b.member) || a.team - b.team);
    const beatUs = [...bu.values()].filter((x) => x.wins > 0).sort((a, b) => b.wins - a.wins || a.games - b.games);
    const threats = [...th.values()].filter((x) => x.wins >= 2).sort((a, b) => b.wins - a.wins || a.games - b.games).slice(0, 8);

    // our attacks
    const ba = new Map();
    const su = new Map();
    for (const a of attacks) {
      const hs = (a.heroes || []).filter(Boolean);
      if (hs.length >= 2) {
        const x = ba.get(key(hs)) || { heroes: hs, wins: 0, games: 0, by: [] };
        x.games++;
        if (a.result === 'win') x.wins++;
        if (a.by && !x.by.includes(a.by)) x.by.push(a.by);
        ba.set(key(hs), x);
      }
      const def = GW.defenseOf(a, targetsById);
      if (def && def.length >= 2) {
        const t = targetsById.get(a.targetId);
        const y = su.get(key(def)) || { heroes: def, losses: 0, games: 0, players: [] };
        y.games++;
        if (a.result !== 'win') y.losses++;
        if (t && t.player && !y.players.includes(t.player)) y.players.push(t.player);
        su.set(key(def), y);
      }
    }
    const bestAttacks = [...ba.values()].filter((x) => x.wins > 0).sort((a, b) => b.wins - a.wins || a.games - b.games).slice(0, 8);
    const stoppedUs = [...su.values()].filter((x) => x.losses > 0).sort((a, b) => b.losses - a.losses || b.games - a.games).slice(0, 8);
    const standing = sum.targets
      .filter((s) => !s.cleared)
      .map((s) => ({ player: s.target.player, tower: s.target.tower || '', teams: s.teams.map((t, i) => (t.cleared ? 0 : i + 1)).filter(Boolean) }))
      .sort((a, b) => a.tower.localeCompare(b.tower) || a.player.localeCompare(b.player));

    const wins = attacks.filter((a) => a.result === 'win').length;
    const held = defenses.filter((d) => d.result === 'held').length;
    const report = {
      war: { enemyGuild: war.enemyGuild || '', season: war.season || '', startedAt: war.startedAt || '', status: war.status || 'active' },
      attack: { tokensUsed: members.reduce((n, m) => n + m.used, 0), tokensTotal: state.members.length * rules.attacksPerMember, rounds: attacks.length, wins, losses: attacks.length - wins, defenders: sum.targets.length, cleared: sum.cleared, teamsCleared: sum.teamsCleared, teamsTotal: sum.teamsTotal },
      defense: { rounds: defenses.length, held, lost: defenses.length - held },
      members,
      unused,
      ourDefenses,
      beatUs: beatUs.slice(0, 8),
      threats,
      bestAttacks,
      stoppedUs,
      standing,
      advice: [],
    };

    // what to change: only from clear cases (a single battle proves little)
    const names = (hs) => hs.map(nameOf).join(', ');
    const adv = report.advice;
    for (const d of ourDefenses) {
      if (d.games >= 3 && d.lost / d.games >= 0.75) adv.push(`${d.member}'s round ${d.team} defense${d.heroes.length ? ` (${names(d.heroes)})` : ''} lost ${d.lost} of ${d.games}: worth changing.`);
    }
    const solid = ourDefenses.filter((d) => d.games >= 3 && d.held / d.games >= 0.6).sort((a, b) => b.held / b.games - a.held / a.games || b.games - a.games);
    for (const d of solid.slice(0, 3)) adv.push(`${d.member}'s round ${d.team} defense${d.heroes.length ? ` (${names(d.heroes)})` : ''} held ${d.held} of ${d.games}: keep it, others can copy it.`);
    if (threats.length) adv.push(`Enemy heroes in the teams that beat us most: ${threats.slice(0, 4).map((t) => `${nameOf(t.code)} (${t.wins} of ${t.games})`).join(', ')}. Defenses that handle them are worth building.`);
    for (const s of stoppedUs.filter((x) => x.losses >= 2).slice(0, 2)) adv.push(`We lost ${s.losses} of ${s.games} attacks against ${names(s.heroes)}: agree on a counter before the next war.`);
    for (const b of bestAttacks.filter((x) => x.wins >= 2 && x.wins === x.games).slice(0, 2)) adv.push(`${names(b.heroes)} won ${b.wins} of ${b.games} attacks: a team to use again.`);
    if (unused.length && report.attack.tokensTotal) {
      const n = unused.reduce((a, m) => a + m.left, 0);
      adv.push(`${n} attack${n === 1 ? '' : 's'} of ${report.attack.tokensTotal} not logged as used (${unused.length} member${unused.length === 1 ? '' : 's'}). Attacks nobody opened in the app are not counted, so check before asking.`);
    }
    return report;
  }

  function text(r, { nameOf = (c) => c } = {}) {
    if (!r) return '';
    const names = (hs) => hs.map(nameOf).join(', ');
    const L = [`Guild War vs ${r.war.enemyGuild || '?'}${r.war.season ? ` (${r.war.season})` : ''}: report${r.war.status === 'done' ? '' : ' so far'}`];
    L.push(`Attack: ${r.attack.wins}-${r.attack.losses} in rounds, ${r.attack.cleared}/${r.attack.defenders} defenders cleared, ${r.attack.tokensUsed}/${r.attack.tokensTotal} attacks used`);
    L.push(`Defense: held ${r.defense.held}, lost ${r.defense.lost}`);
    const act = r.members.filter((m) => m.rounds || m.held || m.lost);
    if (act.length) {
      L.push('', 'Members (rounds won-lost · attacks used · defense held/lost)');
      for (const m of act) L.push(`• ${m.name}: ${m.wins}-${m.losses} · ${m.used} used · ${m.held}/${m.lost}`);
    }
    if (r.unused.length) L.push('', `Attacks not logged as used: ${r.unused.map((m) => `${m.name} (${m.left})`).join(', ')}`);
    if (r.ourDefenses.length) {
      L.push('', 'Our defenses (held-lost)');
      for (const d of r.ourDefenses.slice(0, 12)) L.push(`• ${d.member} R${d.team}: ${d.held}-${d.lost}${d.heroes.length ? ` · ${names(d.heroes)}` : ''}`);
    }
    if (r.beatUs.length) {
      L.push('', 'Enemy teams that beat us');
      for (const b of r.beatUs.slice(0, 6)) L.push(`• ${names(b.heroes)}: ${b.wins} of ${b.games}`);
    }
    if (r.bestAttacks.length) {
      L.push('', 'Our best attack teams');
      for (const b of r.bestAttacks.slice(0, 6)) L.push(`• ${names(b.heroes)}: ${b.wins} of ${b.games}`);
    }
    if (r.advice.length) {
      L.push('', 'For the next war');
      for (const a of r.advice) L.push(`• ${a}`);
    }
    return L.join('\n');
  }

  const api = { build, text };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7GWReport = api;
})(typeof self !== 'undefined' ? self : this);
