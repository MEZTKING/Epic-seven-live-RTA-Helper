/*
 * RTA: the ban forecast (DEVLOG #127; E7DaT's ban model, simplified). Pure (Node + browser). Browser: window.E7BanForecast.
 * Once both sides have picked five, each side bans one hero of the other side (never the third pick). Which of MY five
 * will the opponent ban? Three sources, kept apart and each labelled:
 *   'top players'     the model fitted on top players' games (js/topmodel.js Engine): the opponent bans the hero of mine
 *                     whose loss helps them most. Turned into chances by a softmax over that gain and the hero's usual
 *                     ban rate, its two weights fitted on the stored games (calibrate). Without a fit: a ranking only.
 *   'official record' this opponent's own games: how often they banned a hero when it stood on the other side
 *   'learned'         my own matches: how often opponents banned each of my heroes
 *
 *   options(engine, mine, enemy, meFirst, rule)      -> [{ code, loss (log-odds I lose), lossPp, wrIf }] (bannable only)
 *   calibrate(engine, rows, { max, minEvents })      -> null | { beta, gamma, n, logLoss, logLoss0, top1, top1Base }
 *   chances(engine, mine, enemy, meFirst, fit, rule) -> { kind: 'chance' | 'ranking', rows: [{ code, p, rank, loss, lossPp, wrIf }] }
 *   banHabits(rows)            the looked-up player (side A of js/records.js rows) -> [{ code, seen, banned }]
 *   myBanned(matches)          my matches -> [{ code, seen, banned }] (opponents' bans of my heroes)
 *   fromCounts(list, bannable) -> null | [{ code, p, seen, banned }]
 *   forecast({ mine, enemy, meFirst, engine, fit, rule, record: { name, bans }, matches }) -> null | {
 *     guard, bannable, rows: [{ code, model, record, learned }], kind, fit, recordName, lines: [{ source, text }] }
 * mine / enemy: the five picks of each side IN PICK ORDER (the third one cannot be banned).
 */
(function (root) {
  'use strict';
  const GUARD = 2; // the third pick of a side cannot be banned (js/topmodel.js BAN_GUARD_SLOT)
  const MIN_EVENTS = 200; // as E7DaT's ban model: fewer stored bans and the weights are not fitted
  const PRIOR_K = 4; // counts: a hero seen this many times weighs as much as the even split
  const clean = (a) => (a || []).filter(Boolean);
  const guardOf = (picks) => (picks.length === 5 ? picks[GUARD] : null);
  const bannableOf = (picks) => picks.filter((c, i) => !(picks.length === 5 && i === GUARD));
  const pct = (x) => `${Math.round(x * 100)}%`;
  const logQ = (q) => Math.log(Math.min(0.9, Math.max(0.02, typeof q === 'number' ? q : 0.25)));

  /** My bannable heroes with what each one's loss costs me by the model, and my win chance if it is banned (my best ban). */
  function options(engine, mine, enemy, meFirst = null, rule = null) {
    if (!engine || !engine.model) return [];
    mine = clean(mine);
    enemy = clean(enemy);
    const m = engine.model;
    const z0 = m.logit(mine, enemy, meFirst, rule);
    const mineBan = enemy.length === 5 ? bannableOf(enemy) : enemy;
    return bannableOf(mine).map((h) => {
      const after = mine.filter((x) => x !== h);
      const loss = z0 - m.logit(after, enemy, meFirst, rule);
      let best = mineBan.length ? -Infinity : m.logit(after, enemy, meFirst, rule);
      for (const e of mineBan) best = Math.max(best, m.logit(after, enemy.filter((x) => x !== e), meFirst, rule));
      return { code: h, loss, lossPp: m.pp(loss), wrIf: m.wr(best), qban: engine.h && engine.h[h] && typeof engine.h[h].qban === 'number' ? engine.h[h].qban : 0.25 };
    });
  }

  function softmax(xs) {
    const top = Math.max(...xs);
    const e = xs.map((x) => Math.exp(x - top));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / s);
  }

  /**
   * Fit the two weights of P(ban h) ∝ exp(β·loss_h + γ·log qban_h) on stored games (both bans of every game; the
   * newest `max` games). Maximum likelihood by Newton's method; a weight that would come out below 0 is kept at 0.
   * null when fewer than minEvents bans can be used.
   */
  function calibrate(engine, rows, { max = 4000, minEvents = MIN_EVENTS } = {}) {
    if (!engine || !engine.model || !rows || !rows.length) return null;
    const list = rows.length > max ? [...rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, max) : rows;
    const ev = []; // { x: [loss], q: [log qban], y: index chosen }
    for (const r of list) {
      if (!r || !r.a || !r.b) continue;
      for (const [own, other, first] of [[r.a, r.b, r.aFirst], [r.b, r.a, r.aFirst === null || r.aFirst === undefined ? null : !r.aFirst]]) {
        const mine = clean(own.picks);
        const enemy = clean(other.picks);
        if (mine.length !== 5 || enemy.length !== 5 || !own.ban) continue;
        const opts = bannableOf(mine);
        const y = opts.indexOf(own.ban);
        if (y < 0) continue;
        const m = engine.model;
        const z0 = m.logit(mine, enemy, first, r.rule || null);
        ev.push({ x: opts.map((h) => z0 - m.logit(mine.filter((c) => c !== h), enemy, first, r.rule || null)), q: opts.map((h) => logQ(engine.h && engine.h[h] ? engine.h[h].qban : 0.25)), y });
      }
    }
    if (ev.length < minEvents) return null;
    const ll = (b, g) => {
      let s = 0;
      for (const e of ev) s += Math.log(Math.max(1e-12, softmax(e.x.map((x, i) => b * x + g * e.q[i]))[e.y]));
      return s;
    };
    // Newton on (β, γ); free = which weights are fitted (the others stay 0)
    const fit = (free) => {
      let w = [0, 0];
      for (let it = 0; it < 30; it++) {
        const gr = [0, 0];
        const H = [[0, 0], [0, 0]];
        for (const e of ev) {
          const p = softmax(e.x.map((x, i) => w[0] * x + w[1] * e.q[i]));
          const f = e.x.map((x, i) => [x, e.q[i]]);
          const mean = [0, 1].map((k) => f.reduce((s, fi, i) => s + p[i] * fi[k], 0));
          for (const k of [0, 1]) gr[k] += f[e.y][k] - mean[k];
          for (const a of [0, 1]) for (const c of [0, 1]) H[a][c] -= f.reduce((s, fi, i) => s + p[i] * fi[a] * fi[c], 0) - mean[a] * mean[c];
        }
        let step = [0, 0];
        if (free[0] && free[1]) {
          const det = H[0][0] * H[1][1] - H[0][1] * H[1][0];
          if (Math.abs(det) < 1e-12) break;
          step = [-(H[1][1] * gr[0] - H[0][1] * gr[1]) / det, -(-H[1][0] * gr[0] + H[0][0] * gr[1]) / det];
        } else {
          for (const k of [0, 1]) if (free[k] && H[k][k] < -1e-12) step[k] = -gr[k] / H[k][k];
        }
        // step halving keeps every step an improvement
        const before = ll(w[0], w[1]);
        let t = 1;
        let next = w;
        while (t > 1e-3) {
          next = [w[0] + t * step[0], w[1] + t * step[1]];
          if (ll(next[0], next[1]) >= before - 1e-9) break;
          t /= 2;
        }
        const moved = Math.abs(next[0] - w[0]) + Math.abs(next[1] - w[1]);
        w = next;
        if (moved < 1e-5) break;
      }
      return w;
    };
    let w = fit([true, true]);
    if (w[0] < 0 || w[1] < 0) {
      const a = fit([true, false]);
      const b = fit([false, true]);
      const cands = [[Math.max(0, a[0]), 0], [0, Math.max(0, b[1])], [0, 0]];
      w = cands.sort((p, q) => ll(q[0], q[1]) - ll(p[0], p[1]))[0];
    }
    let top1 = 0;
    let base = 0;
    let l0 = 0;
    for (const e of ev) {
      const p = softmax(e.x.map((x, i) => w[0] * x + w[1] * e.q[i]));
      if (p.indexOf(Math.max(...p)) === e.y) top1++;
      base += 1 / p.length;
      l0 += Math.log(p.length);
    }
    const r4 = (x) => Math.round(x * 10000) / 10000;
    return { beta: r4(w[0]), gamma: r4(w[1]), n: ev.length, logLoss: r4(-ll(w[0], w[1]) / ev.length), logLoss0: r4(l0 / ev.length), top1: r4(top1 / ev.length), top1Base: r4(base / ev.length) };
  }

  /** The model's forecast of their ban: chances when a fit is given, else a ranking by what the loss costs me. */
  function chances(engine, mine, enemy, meFirst = null, fit = null, rule = null) {
    const opts = options(engine, mine, enemy, meFirst, rule);
    if (!opts.length) return { kind: 'ranking', rows: [] };
    const byLoss = [...opts].sort((a, b) => b.loss - a.loss);
    byLoss.forEach((o, i) => (o.rank = i + 1));
    if (!fit) return { kind: 'ranking', rows: byLoss.map((o) => ({ ...o, p: null })) };
    const p = softmax(opts.map((o) => fit.beta * o.loss + fit.gamma * logQ(o.qban)));
    const rows = opts.map((o, i) => ({ ...o, p: p[i] })).sort((a, b) => b.p - a.p);
    return { kind: 'chance', rows };
  }

  /** How often the looked-up player (side A) banned each hero that stood on the other side at a bannable place. */
  function banHabits(rows) {
    const seen = new Map();
    const banned = new Map();
    for (const r of rows || []) {
      if (!r || !r.b || !r.b.ban) continue; // their ban not known
      const picks = clean(r.b.picks);
      for (const c of bannableOf(picks)) seen.set(c, (seen.get(c) || 0) + 1);
      if (picks.includes(r.b.ban)) banned.set(r.b.ban, (banned.get(r.b.ban) || 0) + 1);
    }
    return [...seen.entries()].map(([code, n]) => ({ code, seen: n, banned: banned.get(code) || 0 })).sort((x, y) => y.banned - x.banned || y.seen - x.seen);
  }

  /** My matches: how often the opponent banned each of my heroes (only matches where their ban is known). */
  function myBanned(matches) {
    const seen = new Map();
    const banned = new Map();
    for (const m of matches || []) {
      if (!m || !m.theyBanned) continue;
      const picks = clean(m.myPicks);
      if (!picks.includes(m.theyBanned)) continue;
      // the pick order is known unless the teams were read from the battle's CR bar
      const list = m.teamsFrom === 'cr bar' ? picks : bannableOf(picks);
      for (const c of list) seen.set(c, (seen.get(c) || 0) + 1);
      banned.set(m.theyBanned, (banned.get(m.theyBanned) || 0) + 1);
    }
    return [...seen.entries()].map(([code, n]) => ({ code, seen: n, banned: banned.get(code) || 0 })).sort((x, y) => y.banned - x.banned || y.seen - x.seen);
  }

  /** Counts -> chances among my bannable heroes: each hero's ban share (pulled towards the even split) and normalised. */
  function fromCounts(list, bannable, minSeen = 3) {
    if (!list || !bannable.length) return null;
    const by = new Map(list.map((x) => [x.code, x]));
    const even = 1 / bannable.length;
    const rows = bannable.map((code) => {
      const x = by.get(code) || { seen: 0, banned: 0 };
      return { code, seen: x.seen, banned: x.banned, r: (x.banned + PRIOR_K * even) / (x.seen + PRIOR_K) };
    });
    if (rows.reduce((s, x) => s + x.seen, 0) < minSeen) return null;
    const total = rows.reduce((s, x) => s + x.r, 0);
    return rows.map((x) => ({ code: x.code, p: x.r / total, seen: x.seen, banned: x.banned }));
  }

  /**
   * Everything the draft page shows about their ban. names: code -> name (for the lines).
   * record: { name, bans: banHabits(...) } of this opponent, matches: my matches (the 'learned' source).
   */
  function forecast({ mine, enemy, meFirst = null, engine = null, fit = null, rule = null, record = null, matches = null, nameOf = (c) => c } = {}) {
    mine = clean(mine);
    enemy = clean(enemy);
    if (mine.length !== 5 || enemy.length !== 5) return null;
    const bannable = bannableOf(mine);
    const guard = guardOf(mine);
    const M = engine && engine.ready ? chances(engine, mine, enemy, meFirst, fit, rule) : null;
    const rec = record && record.bans ? fromCounts(record.bans, bannable) : null;
    const lrn = matches ? fromCounts(myBanned(matches), bannable) : null;
    const pick = (arr, c) => (arr ? arr.find((x) => x.code === c) || null : null);
    const order = M && M.rows.length ? M.rows.map((r) => r.code) : [...bannable].sort((a, b) => ((pick(rec || lrn, b) || {}).p || 0) - ((pick(rec || lrn, a) || {}).p || 0));
    const rows = order.map((code) => ({ code, model: M ? pick(M.rows, code) : null, record: pick(rec, code), learned: pick(lrn, code) }));
    const lines = [];
    const n = (c) => nameOf(c);
    const wrIf = (c) => {
      const r = M && pick(M.rows, c);
      return r ? r.wrIf : null;
    };
    if (M && M.rows.length) {
      const [a, b] = M.rows;
      const key = [...M.rows].sort((x, y) => y.loss - x.loss)[0];
      if (M.kind === 'chance') lines.push({ source: 'top players', text: `Most likely they ban your ${n(a.code)} (${pct(a.p)})${b ? `, then ${n(b.code)} (${pct(b.p)})` : ''}.` });
      else lines.push({ source: 'top players', text: `Losing ${n(a.code)} hurts your team most (${a.lossPp.toFixed(1)} points of win chance), so expect them to ban it${b ? `; next ${n(b.code)}` : ''}. (A ranking: too few stored games to put chances on it.)` });
      lines.push({ source: 'top players', text: `If they ban ${n(a.code)}, your team keeps ${pct(a.wrIf)} win chance by the model (with your best ban)${b ? `; ${pct(b.wrIf)} if they ban ${n(b.code)} instead` : ''}.` });
      if (key.code === a.code && key.lossPp >= 3) lines.push({ source: 'top players', text: `${n(key.code)} is your key hero: plan the battle without it.` });
      else if (key.code !== a.code && key.lossPp >= 3) lines.push({ source: 'top players', text: `Your key hero by the model is ${n(key.code)} (losing it costs ${key.lossPp.toFixed(1)} points), but top players ban it less often.` });
    }
    if (rec) {
      const t = [...rec].sort((x, y) => y.p - x.p)[0];
      const who = record.name || 'This player';
      if (t.banned) {
        const w = wrIf(t.code);
        lines.push({ source: 'official record', text: `${who} banned ${n(t.code)} in ${t.banned} of ${t.seen} recorded games where it was on the other side${M && M.rows[0] && M.rows[0].code !== t.code && w !== null ? `; if they ban it, you keep ${pct(w)}` : ''}.` });
      } else lines.push({ source: 'official record', text: `${who} never banned any of these heroes in their recorded games (${rec.reduce((s, x) => s + x.seen, 0)} times on the other side).` });
    }
    if (lrn) {
      const t = [...lrn].sort((x, y) => y.p - x.p)[0];
      if (t.banned) lines.push({ source: 'learned', text: `In your matches opponents banned ${n(t.code)} ${t.banned} of ${t.seen} times.` });
    }
    return { guard, bannable, rows, kind: M ? M.kind : null, fit: fit || null, recordName: record ? record.name || '' : '', lines };
  }

  const api = { GUARD, MIN_EVENTS, options, calibrate, chances, banHabits, myBanned, fromCounts, forecast };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7BanForecast = api;
})(typeof self !== 'undefined' ? self : this);
