/*
 * RTA draft practice (DEVLOG #123). Pure (Node + browser). Browser: window.E7Practice.
 * A recorded draft (a top player's game from the official records, or one of my own matches) is replayed from one
 * seat: before each of that seat's five picks you see the board as it was and guess the pick; then you are shown what
 * the player took and what the top-player model (js/topmodel.js Engine; source 'top players') ranks first. Last comes
 * the ban of one of their five. Nothing is sent anywhere and nothing is learned from the guesses: it is a drill.
 *
 *   fromRow(row)        a row of js/records.js (seat A) -> draft | null
 *   fromMatch(match)    one of my recorded matches (pick order known) -> draft | null
 *   draft = { meFirst, mine: [5], enemy: [5], taken: [pre-banned codes], won, iBanned, theyBanned, from: 'top' | 'mine' }
 *   board(draft, i)     -> { slot: i + 1, before: [my picks so far], seen: [their picks so far], actual }
 *   judgePick(draft, i, guess, engine) -> { actual, guess, top: [{ code, pp }], guessRank, actualRank, of,
 *                                           points: 0 | 1 | 2, verdict: 'same' | 'model' | 'close' | 'off' | 'unknown' }
 *   judgeBan(draft, guess, engine)     -> { actual, guess, best, guessRank, of, points, verdict }
 *   MAX = 12 (five picks and the ban, two points each)
 * Points: 2 = the player's own pick or the model's first choice; 1 = among the model's best three; 0 otherwise.
 */
(function (root) {
  'use strict';
  const OPP_SEEN = { true: [0, 2, 2, 4, 4], false: [1, 1, 3, 3, 5] };
  const five = (a) => Array.isArray(a) && a.filter(Boolean).length === 5;

  function fromRow(row) {
    if (!row || !row.a || !row.b || !five(row.a.picks) || !five(row.b.picks) || row.aFirst === null || row.aFirst === undefined) return null;
    return { meFirst: !!row.aFirst, mine: row.a.picks.slice(), enemy: row.b.picks.slice(), taken: [...(row.a.prebans || []), ...(row.b.prebans || [])].filter(Boolean), won: !!row.aWin, iBanned: row.b.ban || null, theyBanned: row.a.ban || null, from: 'top' };
  }
  function fromMatch(m) {
    if (!m || !five(m.myPicks) || !five(m.oppPicks) || m.teamsFrom === 'cr bar' || !m.firstPick) return null;
    return { meFirst: m.firstPick === 'me', mine: m.myPicks.slice(), enemy: m.oppPicks.slice(), taken: [...(m.myPrebans || []), ...(m.oppPrebans || [])].filter(Boolean), won: m.result === 'win', iBanned: m.iBanned || null, theyBanned: m.theyBanned || null, from: 'mine' };
  }
  function board(d, i) {
    const n = OPP_SEEN[d.meFirst][i];
    return { slot: i + 1, before: d.mine.slice(0, i), seen: d.enemy.slice(0, n), actual: d.mine[i] };
  }
  /** Heroes that cannot be guessed at pick i: on the board already or pre-banned. */
  function gone(d, i) {
    const b = board(d, i);
    return new Set([...b.before, ...b.seen, ...d.taken]);
  }
  function judgePick(d, i, guess, engine) {
    const b = board(d, i);
    const out = { actual: b.actual, guess, top: [], guessRank: null, actualRank: null, of: 0, points: 0, verdict: 'unknown' };
    const same = guess === b.actual;
    if (engine && engine.ready) {
      const res = engine.rows(b.before, b.seen, d.taken, d.meFirst, i, 5 - b.seen.length);
      const pool = [...res.rows.values()].sort((x, y) => y.key - x.key);
      const m = engine.model;
      out.of = pool.length;
      out.top = pool.slice(0, 3).map((r) => ({ code: r.code, pp: Math.round(m.pp(r.key - (pool[2] || pool[pool.length - 1]).key) * 10) / 10 }));
      const rank = (c) => {
        const k = pool.findIndex((r) => r.code === c);
        return k < 0 ? null : k + 1;
      };
      out.guessRank = rank(guess);
      out.actualRank = rank(b.actual);
      if (same) Object.assign(out, { points: 2, verdict: 'same' });
      else if (out.guessRank === 1) Object.assign(out, { points: 2, verdict: 'model' });
      else if (out.guessRank && out.guessRank <= 3) Object.assign(out, { points: 1, verdict: 'close' });
      else Object.assign(out, { points: 0, verdict: out.guessRank ? 'off' : 'unknown' });
    } else if (same) Object.assign(out, { points: 2, verdict: 'same' });
    else out.verdict = 'off';
    return out;
  }
  function judgeBan(d, guess, engine) {
    const out = { actual: d.iBanned, guess, best: null, guessRank: null, of: 5, points: 0, verdict: 'off' };
    if (engine && engine.ready) {
      const b = engine.bans(d.mine, d.enemy, d.meFirst);
      if (b.rows.length) {
        out.best = b.rows[0].code;
        const k = b.rows.findIndex((r) => r.code === guess);
        out.guessRank = k < 0 ? null : k + 1;
        out.of = b.rows.length;
      }
    }
    if (guess && guess === d.iBanned) Object.assign(out, { points: 2, verdict: 'same' });
    else if (out.guessRank === 1) Object.assign(out, { points: 2, verdict: 'model' });
    else if (out.guessRank === 2) Object.assign(out, { points: 1, verdict: 'close' });
    return out;
  }

  const api = { fromRow, fromMatch, board, gone, judgePick, judgeBan, MAX: 12, OPP_SEEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7Practice = api;
})(typeof self !== 'undefined' ? self : this);
