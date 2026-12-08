/*
 * RTA: the after-match review (DEVLOG #116). Pure (Node + browser). Browser: window.E7RtaReview.
 * A finished match's draft, replayed against the model fitted on top players' games (js/topmodel.js Engine; source
 * 'top players'): at each of my picks, what the model would have taken from the heroes I own and what my pick cost
 * by its numbers; whether a later enemy pick answered mine; my ban against the best ban; the expected win chance the
 * draft ended with. The model knows top players' 5 v 5 games, not my gear or how the battle was played: the review
 * says where the DRAFT may have lost the game, and says so when the draft was fine.
 *
 *   review(match, engine, { owned: Set | null, costly: 2.5 }) -> null (no model / no teams) | {
 *     meFirst, ordered (the picks are in pick order: from the draft, not from the battle's CR bar),
 *     picks: [{ slot, code, known, rank, of, gainPp, cost, verdict: 'best' | 'fine' | 'costly' | 'unknown',
 *               better: [{ code, pp }], into: [{ code, pp }] (enemy heroes already picked that are good against it),
 *               answeredBy: [{ code, pp }] (enemy heroes picked after it that are) }]   (only when ordered)
 *     ban:   null | { code, rank, of, cost, best: { code, pp }, verdict }      my ban of their five
 *     theirBan: null | { code, expected }                                      what they banned, what the model expected
 *     wrDraft (before the bans), wrPlayed (the 4 v 4 that was played), pFirst (I move first; null when not counted),
 *     costTotal, worst: null | { kind: 'pick' | 'ban', slot, code, cost },
 *     verdict: 'draft-ahead' | 'draft-even' | 'draft-behind', lines: [text]
 *   }
 * match: the RTA Helper's match record { result, firstPick: 'me' | 'opp', myPicks, oppPicks, myPrebans, oppPrebans,
 *        iBanned, theyBanned, teamsFrom }.
 */
(function (root) {
  'use strict';
  // enemy picks already made when my slot i is chosen: as first pick / as second pick (as js/topmodel.js OPP_SEEN)
  const OPP_SEEN = { true: [0, 2, 2, 4, 4], false: [1, 1, 3, 3, 5] };
  const r1 = (x) => Math.round(x * 10) / 10;

  function review(match, engine, { owned = null, costly = 2.5 } = {}) {
    if (!match || !engine || !engine.ready) return null;
    const mine = (match.myPicks || []).filter(Boolean);
    const enemy = (match.oppPicks || []).filter(Boolean);
    if (mine.length < 4 || enemy.length < 4) return null;
    const m = engine.model;
    const meFirst = match.firstPick === 'me';
    const taken = [...(match.myPrebans || []), ...(match.oppPrebans || [])].filter(Boolean);
    const ordered = mine.length === 5 && enemy.length === 5 && match.teamsFrom !== 'cr bar';
    const out = { meFirst, ordered, picks: [], ban: null, theirBan: null, wrDraft: null, wrPlayed: null, pFirst: null, costTotal: 0, worst: null, verdict: 'draft-even', lines: [] };

    if (ordered) {
      for (let i = 0; i < 5; i++) {
        const seenN = OPP_SEEN[meFirst][i];
        const seen = enemy.slice(0, seenN);
        const before = mine.slice(0, i);
        const res = engine.rows(before, seen, taken, meFirst, i, 5 - seenN);
        const row = res.rows.get(mine[i]);
        const later = new Set(mine.slice(i + 1));
        // what I could have taken instead: my heroes that were free then (not the ones I picked later anyway)
        const pool = [...res.rows.values()].filter((r) => r.code === mine[i] || (!later.has(r.code) && (!owned || owned.has(r.code)))).sort((a, b) => b.key - a.key);
        const p = { slot: i + 1, code: mine[i], known: !!row, rank: null, of: pool.length, gainPp: null, cost: 0, verdict: 'unknown', better: [], into: [], answeredBy: [] };
        if (row) {
          p.rank = pool.indexOf(row) + 1;
          p.gainPp = row.pp;
          p.cost = Math.max(0, m.pp(pool[0].key - row.key));
          p.better = pool.slice(0, 3).filter((r) => r !== row && m.pp(r.key - row.key) >= 1).slice(0, 2).map((r) => ({ code: r.code, pp: m.pp(r.key - row.key) }));
          p.verdict = p.rank === 1 || p.cost < 1 ? 'best' : p.cost >= costly ? 'costly' : 'fine';
        }
        // enemy heroes that are good against it: already on the board (picked into them), or picked after it
        enemy.forEach((e, k) => {
          const v = m.ctrOf(mine[i], e) || 0;
          if (m.pp(v) <= -1.5) (k < seenN ? p.into : p.answeredBy).push({ code: e, pp: m.pp(v) });
        });
        p.into.sort((a, b) => a.pp - b.pp);
        p.answeredBy.sort((a, b) => a.pp - b.pp);
        out.picks.push(p);
      }
    }

    if (mine.length === 5 && enemy.length === 5) {
      out.wrDraft = m.winrate(mine, enemy, meFirst);
      const b = engine.bans(mine, enemy, meFirst);
      const my = match.iBanned ? b.rows.find((r) => r.code === match.iBanned) : null;
      if (my && b.rows.length) {
        const cost = Math.max(0, m.pp(b.rows[0].gain - my.gain));
        out.ban = { code: my.code, rank: b.rows.indexOf(my) + 1, of: b.rows.length, cost, best: { code: b.rows[0].code, pp: m.pp(b.rows[0].gain - my.gain) }, verdict: b.rows[0] === my || cost < 1 ? 'best' : cost >= costly ? 'costly' : 'fine' };
      }
      if (match.theyBanned) out.theirBan = { code: match.theyBanned, expected: b.theirBan || null };
    }
    const played = mine.filter((c) => c !== match.theyBanned);
    const foes = enemy.filter((c) => c !== match.iBanned);
    out.wrPlayed = m.winrate(played, foes, meFirst);
    if (m.hasTurn) out.pFirst = m.pFirst(played, foes);

    const costs = [...out.picks.filter((p) => p.known).map((p) => ({ kind: 'pick', slot: p.slot, code: p.code, cost: p.cost })), ...(out.ban ? [{ kind: 'ban', slot: 0, code: out.ban.code, cost: out.ban.cost }] : [])];
    out.costTotal = r1(costs.reduce((a, c) => a + c.cost, 0));
    const worst = costs.sort((a, b) => b.cost - a.cost)[0];
    out.worst = worst && worst.cost >= costly ? worst : null;
    out.verdict = out.wrPlayed >= 0.54 ? 'draft-ahead' : out.wrPlayed <= 0.46 ? 'draft-behind' : 'draft-even';

    // the short story
    const pct = (x) => `${Math.round(x * 100)}%`;
    const L = out.lines;
    const won = match.result === 'win';
    L.push(`After the draft and bans the model gave you ${pct(out.wrPlayed)}${out.wrDraft !== null && Math.abs(out.wrDraft - out.wrPlayed) >= 0.03 ? ` (${pct(out.wrDraft)} before the bans)` : ''}.`);
    if (out.verdict === 'draft-ahead') L.push(won ? 'The draft was ahead and you won it.' : 'The draft was ahead: this one was lost in the battle (gear, turn order or play), not in the picks.');
    else if (out.verdict === 'draft-behind') L.push(won ? 'The draft was behind and you won anyway.' : 'The draft was behind before the first turn.');
    else L.push(won ? 'An even draft, won in the battle.' : 'An even draft: nothing in the picks decided it.');
    if (out.worst) L.push(out.worst.kind === 'ban' ? `The costliest choice was the ban: about ${out.worst.cost} points of win chance.` : `The costliest choice was pick ${out.worst.slot}: about ${out.worst.cost} points of win chance.`);
    else if (ordered && costs.length) L.push('No single pick or ban cost much by the model.');
    if (!ordered) L.push('The pick order of this match is not known (the teams were read from the battle), so the picks are not judged one by one.');
    return out;
  }

  const api = { review, OPP_SEEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7RtaReview = api;
})(typeof self !== 'undefined' ? self : this);
