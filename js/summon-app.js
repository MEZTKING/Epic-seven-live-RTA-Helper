/*
 * Summon page (DEVLOG #133): the simulator (js/summon.js), the planner, the rates (yours over the built-in ones) and
 * the pools. Pools come from CeciliaBot's public hero / artifact lists (fetched here, kept on this PC for a week in
 * localStorage['e7-summon-pools']; nothing is sent but the request), else from the app's own hero list.
 * Settings and the simulated summons: localStorage['e7-summon'].
 */
(function () {
  'use strict';
  const M = window.E7Summon;
  const R = window.RTARoster;
  const SRC = window.RTASources || {};
  const $ = (q) => document.querySelector(q);
  if (!M || !R || !$('#sm-banner')) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const API = 'https://cecilia-bot-api.vercel.app/api/v1/getList?list=';
  const WEEK = 7 * 24 * 3600e3;
  const HEROES = SRC.allHeroes || (SRC.officialSnapshot && SRC.officialSnapshot.heroes) || [];
  const ARTS = ((SRC.fribbelsSnapshot && SRC.fribbelsSnapshot.artifacts) || []).map((a) => ({ code: a.code, name: a.name, rarity: a.rarity }));
  const fallback = { heroes: HEROES, artifacts: ARTS };

  const load = () => {
    try {
      return M.normalize(JSON.parse(localStorage.getItem(M.KEY) || 'null'));
    } catch (_) {
      return M.empty();
    }
  };
  let st = load();
  const save = () => {
    try {
      localStorage.setItem(M.KEY, JSON.stringify(st));
    } catch (_) { /* full: kept for this visit only */ }
  };

  // ---- pools -----------------------------------------------------------------------------------------------------------
  let lists = null; // { fetchedAt, heroes, artifacts }
  let P = M.pools(null, fallback);
  try {
    lists = JSON.parse(localStorage.getItem(M.POOL_KEY) || 'null');
  } catch (_) { /* none */ }
  const usePools = () => {
    P = M.pools(lists, fallback);
    fillLists();
    renderPools();
    render();
  };
  async function fetchLists(force) {
    if (!force && lists && Date.now() - lists.fetchedAt < WEEK) return;
    $('#sm-pools').textContent = 'Getting the newest hero and artifact lists…';
    try {
      const [h, a] = await Promise.all(['hero', 'artifact'].map((l) => fetch(API + l).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))));
      if (!Array.isArray(h) || h.length < 100) throw new Error('the hero list looks incomplete');
      lists = {
        fetchedAt: Date.now(),
        heroes: h.map((x) => ({ id: x.id, name: x.name, rarity: x.rarity, attribute: x.attribute, tags: x.tags || [] })),
        artifacts: (Array.isArray(a) ? a : []).map((x) => ({ id: x.id, name: x.name, rarity: x.rarity, tags: x.tags || [] })),
      };
      try {
        localStorage.setItem(M.POOL_KEY, JSON.stringify(lists));
      } catch (_) { /* full */ }
    } catch (e) {
      lists = lists || null;
      P.error = e.message;
    }
    usePools();
  }
  const byName = (name, list) => {
    const n = R.normName(name || '');
    return n ? list.find((h) => R.normName(h.name) === n) || null : null;
  };
  const all5 = () => {
    const seen = new Map();
    for (const h of (lists && lists.heroes) || []) if (h.rarity === 5) seen.set(h.id, { code: h.id, name: h.name, stars: 5 });
    for (const h of HEROES) if (Number(h.grade) === 5 && !seen.has(h.code)) seen.set(h.code, { code: h.code, name: h.name, stars: 5 });
    return [...seen.values()];
  };
  const heroOf = (code) => all5().find((h) => h.code === code) || HEROES.map((h) => ({ code: h.code, name: h.name, stars: h.grade })).find((h) => h.code === code) || null;
  function fillLists() {
    const opt = (l) => l.map((h) => `<option value="${esc(h.name)}"></option>`).join('');
    $('#sm-h5').innerHTML = opt(P.hero[5]);
    $('#sm-ml5').innerHTML = opt(P.ml[5]);
    $('#sm-all5').innerHTML = opt(all5());
  }
  function renderPools() {
    const n = (l) => l.length;
    const when = lists && lists.fetchedAt ? new Date(lists.fetchedAt).toLocaleDateString() : '';
    $('#sm-pools').innerHTML = `${P.from === 'ceciliabot' ? `From CeciliaBot's hero and artifact lists <span class="src other">ceciliabot</span> (fetched ${esc(when)}): limited, collab, specialty-change and event heroes left out.` : `From the app's own hero list <span class="src official">official</span> (CeciliaBot's lists could not be had${P.error ? ': ' + esc(P.error) : ''}): by element only, so limited and collab heroes may come out too.`}
      <div>5★ heroes ${n(P.hero[5])} · 5★ Moonlight ${n(P.ml[5])} · 4★ heroes ${n(P.hero[4])} · 4★ Moonlight ${n(P.ml[4])} · 3★ heroes ${n(P.hero[3])} · artifacts 5★ ${n(P.art[5])} / 4★ ${n(P.art[4])} / 3★ ${n(P.art[3])}</div>
      ${P.unchecked && P.unchecked.length ? `<div>Newer than the lists (put in by element, not checked): ${P.unchecked.map((h) => esc(h.name)).join(', ')}</div>` : ''}`;
  }

  // ---- banner choice ---------------------------------------------------------------------------------------------------
  $('#sm-banner').innerHTML = Object.entries(M.BANNERS).map(([k, b]) => `<option value="${k}">${esc(b.name)}</option>`).join('');
  const B = () => M.BANNERS[st.banner];
  function renderExtra() {
    const b = B();
    const val = (c) => esc((heroOf(c) || {}).name || '');
    let h = '';
    if (b.needs === 'featured') h = `<label>Featured 5★ hero <input data-sm="featured" list="sm-all5" value="${val(st.featured)}" placeholder="Type a hero" autocomplete="off" /></label>`;
    else if (b.needs === 'featuredMl') h = `<label>Featured 5★ Moonlight hero <input data-sm="featured" list="sm-ml5" value="${val(st.featured)}" placeholder="Type a hero" autocomplete="off" /></label>`;
    else if (b.needs === 'chosen') h = [0, 1, 2].map((i) => `<label>Hero ${i + 1} <input data-sm="chosen" data-i="${i}" list="sm-all5" value="${val(st.chosen[i])}" placeholder="5★ hero" autocomplete="off" /></label>`).join('');
    else if (b.needs === 'wish') h = `<span class="hint">Wish list (optional, up to 7 heroes: every 5★ hero is one of them):</span> ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<input class="sm-wish" data-sm="wish" data-i="${i}" list="sm-h5" value="${val(st.wish[i])}" placeholder="${i + 1}" autocomplete="off" />`).join('')}`;
    $('#sm-extra').innerHTML = h;
    $('#sm-p-item').textContent = b.cost.item;
    $('#sm-p-stones-l').classList.toggle('hidden', !b.cost.skystones);
    $('#sm-p-since-l').classList.toggle('hidden', !b.pity);
  }
  $('#sm-banner').addEventListener('change', (e) => {
    st.banner = e.target.value;
    save();
    renderExtra();
    render();
  });
  $('#sm-extra').addEventListener('change', (e) => {
    const t = e.target;
    const h = byName(t.value, t.dataset.sm === 'wish' ? P.hero[5] : st.banner === 'mystic' ? P.ml[5] : all5());
    t.classList.toggle('bad', !!t.value.trim() && !h);
    if (t.dataset.sm === 'featured') st.featured = h ? h.code : '';
    else {
      const l = st[t.dataset.sm].slice();
      l[Number(t.dataset.i)] = h ? h.code : '';
      st[t.dataset.sm] = l.filter(Boolean);
    }
    save();
    render();
  });
  const opts = () => {
    const f = heroOf(st.featured);
    return { featured: f ? { code: f.code, name: f.name, stars: 5 } : null, chosen: st.chosen.map(heroOf).filter(Boolean), wish: st.wish.map(heroOf).filter(Boolean), mine: st.mine, pools: P };
  };

  // ---- summon ----------------------------------------------------------------------------------------------------------
  let last = [];
  function doPull(n) {
    const b = B();
    if (b.needs === 'featured' || b.needs === 'featuredMl') {
      if (!st.featured) return ($('#sm-tally').innerHTML = '<span class="warn">Choose the featured hero first.</span>');
    }
    if (b.needs === 'chosen' && st.chosen.length < 3) return ($('#sm-tally').innerHTML = '<span class="warn">Choose your three heroes first.</span>');
    const s = (st.sim[st.banner] = st.sim[st.banner] || M.newState());
    const got = M.pullMany(st.banner, s, n, opts());
    s.log = [...(s.log || []), ...got.filter((x) => x.stars === 5 && !x.art).map((x) => ({ code: x.code, name: x.name, n: s.pulls, f: x.featured, p: x.pity }))].slice(-60);
    last = n > 10 ? got.filter((x) => x.stars >= 4 && !x.art).slice(-30) : got;
    save();
    render();
  }
  $('#sm-1').addEventListener('click', () => doPull(1));
  $('#sm-10').addEventListener('click', () => doPull(10));
  $('#sm-100').addEventListener('click', () => doPull(100));
  $('#sm-reset').addEventListener('click', () => {
    delete st.sim[st.banner];
    last = [];
    save();
    render();
  });
  const tile = (x) => {
    const pic = !x.art && x.code ? `<img class="pt" loading="lazy" alt="" src="${esc(R.PORTRAIT_URL(x.code))}" onerror="this.classList.add('broken')" />` : `<div class="sm-art">${x.art ? '◆' : '?'}</div>`;
    return `<div class="sm-tile s${x.stars}${x.featured ? ' feat' : ''}${x.ml ? ' ml' : ''}${x.free ? ' free' : ''}" title="${esc(x.name)}${x.pity ? ' (by the pity)' : ''}${x.free ? ' (free summon)' : ''}">${pic}<div class="sm-stars">${'★'.repeat(x.stars)}</div><div class="sm-name">${esc(x.name)}</div>${x.featured ? '<div class="sm-badge">featured</div>' : x.ml ? '<div class="sm-badge ml">Moonlight</div>' : ''}</div>`;
  };
  function render() {
    const b = B();
    $('#sm-banner').value = st.banner;
    const s = st.sim[st.banner] || M.newState();
    const stones = b.cost.skystones ? ` (≈ ${(s.pulls * b.cost.skystones).toLocaleString()} Skystones)` : '';
    $('#sm-tally').innerHTML = s.pulls
      ? `<b>${s.pulls}</b> summons · ${s.spent.toLocaleString()} ${esc(b.cost.item)}${stones} · <b>${s.fives}</b> 5★ hero${s.fives === 1 ? '' : 'es'}${st.featured && (b.needs === 'featured' || b.needs === 'featuredMl') ? ` · featured <b>${s.featured}</b>` : ''}${b.pity ? ` · pity counter <b>${s.since}</b>/${b.pity}` : ''}${s.bonus ? ` · ${s.bonus} free summon${s.bonus === 1 ? '' : 's'}` : ''}`
      : '<span class="hint">No summons yet on this one.</span>';
    $('#sm-out').innerHTML = last.map(tile).join('');
    const log = s.log || [];
    $('#sm-best').innerHTML = log.length ? log.slice().reverse().map((x) => `<div>summon ${x.n}: ${R.PORTRAIT_URL && x.code ? `<img class="pt sm" alt="" src="${esc(R.PORTRAIT_URL(x.code))}" onerror="this.classList.add('broken')" />` : ''} ${esc(x.name)}${x.f ? ' <b>(featured)</b>' : ''}${x.p ? ' (pity)' : ''}</div>`).join('') : 'None yet.';
    renderRates();
    renderPlan();
  }

  // ---- planner ---------------------------------------------------------------------------------------------------------
  const pct = (x) => (x >= 0.9995 ? '100 %' : x < 0.0005 ? '0 %' : `${(x * 100).toFixed(x < 0.1 ? 1 : 0)} %`);
  function renderPlan() {
    const b = B();
    const plan = (st.plan[st.banner] = st.plan[st.banner] || {});
    for (const [id, k] of [['#sm-p-items', 'items'], ['#sm-p-stones', 'skystones'], ['#sm-p-since', 'since']]) if (document.activeElement !== $(id)) $(id).value = plan[k] || '';
    const have = M.budget(st.banner, plan);
    const rate = M.rateFor(st.banner, opts());
    const since = b.pity ? Math.min(b.pity, Number(plan.since) || 0) : 0;
    const what = b.needs === 'featured' || b.needs === 'featuredMl' ? (heroOf(st.featured) || {}).name || 'the featured hero' : b.needs === 'chosen' ? 'one chosen hero (each)' : b.needs === 'wish' ? (st.wish.length ? 'one hero of your wish list (each)' : 'one particular 5★ hero') : 'one particular 5★ Moonlight hero';
    const e = M.expected(rate, b.pity, since);
    const marks = [10, 30, 50, 100, b.pity ? b.pity + 1 - since : 200, 300].filter((n, i, a) => n > 0 && a.indexOf(n) === i).sort((x, y) => x - y);
    const per = b.cost.per;
    $('#sm-plan').innerHTML = `<p>Chance per summon for <b>${esc(what)}</b>: <b>${rate.toFixed(rate < 0.1 ? 3 : 2)} %</b>${b.pity ? `; sure on summon <b>${e.max}</b> from here (pity ${b.pity}, ${since} done)` : ' (no pity on this summon)'}.</p>
      <p>With what you have: <b>${have.pulls}</b> summons${have.fromStones ? ` (${have.fromItems} from ${esc(b.cost.item)}, ${have.fromStones} from Skystones)` : ''} → chance <b>${pct(M.chanceWithin(have.pulls, rate, b.pity, since))}</b>.</p>
      <p>On average it takes <b>${Number.isFinite(e.avg) ? Math.round(e.avg) : '—'}</b> summons (${Number.isFinite(e.avg) ? Math.round(e.avg * per).toLocaleString() : '—'} ${esc(b.cost.item)})${b.pity ? `, at most ${e.max} (${(e.max * per).toLocaleString()})` : `; half the players have it after ${M.pullsFor(0.5, rate)} summons, 9 in 10 after ${M.pullsFor(0.9, rate)}`}.</p>
      <table class="mini"><tr><th>Summons</th>${marks.map((n) => `<th>${n}</th>`).join('')}</tr><tr><td>${esc(b.cost.item)}</td>${marks.map((n) => `<td>${(n * per).toLocaleString()}</td>`).join('')}</tr><tr><td>Chance</td>${marks.map((n) => `<td>${pct(M.chanceWithin(n, rate, b.pity, since))}</td>`).join('')}</tr></table>`;
  }
  for (const [id, k] of [['#sm-p-items', 'items'], ['#sm-p-stones', 'skystones'], ['#sm-p-since', 'since']])
    $(id).addEventListener('input', (e) => {
      const plan = (st.plan[st.banner] = st.plan[st.banner] || {});
      plan[k] = Math.max(0, Number(e.target.value) || 0);
      save();
      renderPlan();
    });

  // ---- rates -----------------------------------------------------------------------------------------------------------
  function renderRates() {
    const b = B();
    const rows = M.ratesOf(st.banner, st.mine);
    $('#sm-rates-src').innerHTML = b.sure ? '<span class="src official">game notice</span>' : '<span class="src other">community guides · not confirmed</span>';
    const sum = M.total(rows);
    $('#sm-rates').innerHTML = `<p class="hint">Source: ${esc(b.source)}. ${b.sure ? '' : 'Check them against the game\'s Drop Rate screen (Summon → the banner → Drop Rate) and type the right ones: yours are kept as <span class="src notes">my numbers</span>.'}</p>
      <table class="mini"><tr><th>Result</th><th>Rate %</th><th></th></tr>${rows.map((r) => `<tr><td>${esc(r.label)}</td><td><input class="sm-rate" type="number" step="0.001" min="0" max="100" data-k="${r.k}" value="${r.rate}" /></td><td>${r.mine ? '<span class="src notes">my numbers</span>' : r.rest ? '<span class="hint">what is left</span>' : ''}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td class="${Math.abs(sum - 100) > 0.001 ? 'warn' : ''}">${sum} %</td><td></td></tr></table>
      ${b.pity ? `<p class="hint">Pity: if ${b.pity} summons in a row don't give the featured hero, the next one does; the count starts again when it comes.</p>` : ''}${b.bonusEvery ? `<p class="hint">After every ${b.bonusEvery} summons: one free summon that is a 4★ or 5★ Moonlight hero.</p>` : ''}
      <div class="btn-row"><button class="btn" id="sm-rates-reset"${st.mine[st.banner] ? '' : ' disabled'}>Back to the built-in numbers</button></div>`;
  }
  $('#sm-rates').addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    const v = Number(e.target.value);
    if (!(v >= 0 && v <= 100)) return renderRates();
    st.mine[st.banner] = { ...(st.mine[st.banner] || {}), [k]: v };
    save();
    render();
  });
  $('#sm-rates').addEventListener('click', (e) => {
    if (e.target.id !== 'sm-rates-reset') return;
    delete st.mine[st.banner];
    save();
    render();
  });
  $('#sm-refresh').addEventListener('click', () => fetchLists(true));

  usePools();
  renderExtra();
  render();
  fetchLists(false).then(() => renderExtra());
})();
