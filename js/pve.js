/*
 * PvE & events: your own setups per content and stage (DEVLOG #124, first part of the roadmap's PvE module).
 * Pure (Node + browser). Browser: window.E7PvE. Storage: localStorage['e7-pve'] (js/pve-app.js).
 *
 * No guide data is shipped: which team clears what depends on your gear, and nothing here is copied from a guide.
 * Two sources, kept apart: 'my notes' (the setups you write: team, stat targets, note) and 'learned' (the runs you
 * log for a setup: cleared / failed). The content list is a starting list you can rename, extend or cut.
 *
 *   empty()                                   -> { version: 1, contents: [{ id, name, stages: [name] }], setups: [], runs: [] }
 *   normalize(raw)                            -> a store that is safe to use (bad parts dropped)
 *   addContent(s, name) / renameContent(s, id, name) / removeContent(s, id) / addStage(s, id, stage) / removeStage(s, id, stage)
 *   STATS                                     [{ key, ag, name, unit }]  the stat targets a hero can have (#128): speed, crit
 *                                             chance, crit damage, effectiveness, effect resistance, health; `ag` is the
 *                                             Gear page's Auto-gear name for it (spd, chc, chd, eff, efr, hp)
 *   saveSetup(s, { id?, contentId, stage, name, heroes: [codes, 1-5],
 *                  targets: { code: { speed, chc, chd, eff, efr, hp, note } }, note }, now) -> id | null
 *                                             (targets keep only positive numbers; an old store with speed only still works)
 *   removeSetup(s, id)
 *   logRun(s, setupId, 'clear' | 'fail', note, now) / removeRun(s, runId)
 *   record(s, setupId)                        -> { clears, fails, runs, rate (0..1 | null), last: { result, at } | null }
 *   ready(setup, { owned: Set | null, speeds: Map code -> speed, stats: Map code -> { chc, chd, eff, efr, hp } })
 *       -> { ok, missing: [codes not owned], short: [{ code, stat, need, have }],
 *            unknown: [codes with a target whose stat is not known] }   (unknown stays unknown: never counted as short)
 *   mine(code, key, { speeds, stats })       -> my value of one target stat (STATS key) | null when not known
 *   myHeroes(rta, snapshotStats)              -> { owned: Set | null, speeds: Map, stats: Map }  read from the RTA Helper's
 *                                                store (rta-helper-v2), never written: owned = gear.txt heroes + owned ticks;
 *                                                speed = gear.txt build (Fribbels) or the speed you typed (my speeds, wins);
 *                                                the other stats = gear.txt build + base stats (E7GearBuild.heroStats:
 *                                                no artifact, no exclusive equipment), only for heroes with a build
 *   gearLink(setup, code)                     -> 'gear.html#autogear=<code>&pve=<setup id>&spd=…&chc=…'  Auto-gear on the
 *                                                Gear page filled with this hero's targets (#128)
 *   readGearLink(hash)                        -> { code, setupId, min: { spd, chc, chd, eff, efr, hp } } | null
 *   list(s, contentId, stage, ctx)            -> setups of that content (and stage, when given), the ones you can field
 *                                                and that clear most first: [{ setup, record, ready }]
 *   summary(s)                                -> { contents, setups, runs, clears }
 * All changing functions change `s` in place and return something truthy when they did.
 */
(function (root) {
  'use strict';
  // A starting list (the owner's list in docs/ROADMAP.md plus the hunts). Every name can be changed on the page.
  const START = [
    ['Hunt', ['Wyvern', 'Golem', 'Banshee', 'Azimanak', 'Caides']],
    ['Limited event', []],
    ['Advent', []],
    ['Dimensional Exploration', []],
    ['Otherworldly Breach', []],
    ['Trial of Constellation', []],
    ['Strategic Archive', []],
    ['Abyss', []],
  ];
  const slug = (t) => String(t || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const clean = (t, max = 60) => String(t === undefined || t === null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, max);
  // the stat targets (#128); `speed` is the name the first version stored, the others are the Auto-gear names
  const STATS = [
    { key: 'speed', ag: 'spd', name: 'speed', unit: '' },
    { key: 'chc', ag: 'chc', name: 'crit chance', unit: '%' },
    { key: 'chd', ag: 'chd', name: 'crit damage', unit: '%' },
    { key: 'eff', ag: 'eff', name: 'effectiveness', unit: '%' },
    { key: 'efr', ag: 'efr', name: 'effect resistance', unit: '%' },
    { key: 'hp', ag: 'hp', name: 'health', unit: '' },
  ];
  /** A hero's targets: positive whole numbers and a short note, nothing else. null when there is nothing. */
  function cleanTarget(t) {
    if (!t || typeof t !== 'object') return null;
    const out = {};
    for (const { key } of STATS) {
      const v = Math.round(Number(t[key])) || 0;
      if (v > 0) out[key] = v;
    }
    const note = clean(t.note, 80);
    if (note) out.note = note;
    return Object.keys(out).length ? out : null;
  }
  const uid = (p, now) => `${p}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const empty = () => ({ version: 1, contents: START.map(([name, stages]) => ({ id: slug(name), name, stages: stages.slice() })), setups: [], runs: [] });
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.contents)) return empty();
    const s = { version: 1, contents: [], setups: [], runs: [] };
    const ids = new Set();
    for (const c of raw.contents) {
      if (!c || !clean(c.name) || !c.id || ids.has(c.id)) continue;
      ids.add(c.id);
      s.contents.push({ id: String(c.id), name: clean(c.name), stages: [...new Set((Array.isArray(c.stages) ? c.stages : []).map((x) => clean(x)).filter(Boolean))] });
    }
    const sids = new Set();
    for (const x of Array.isArray(raw.setups) ? raw.setups : []) {
      if (!x || !x.id || sids.has(x.id) || !ids.has(x.contentId) || !Array.isArray(x.heroes) || !x.heroes.length) continue;
      sids.add(x.id);
      const heroes = x.heroes.filter(Boolean).slice(0, 5);
      const targets = {};
      for (const c of heroes) {
        const t = cleanTarget(x.targets && typeof x.targets === 'object' ? x.targets[c] : null);
        if (t) targets[c] = t;
      }
      s.setups.push({ id: String(x.id), contentId: x.contentId, stage: clean(x.stage), name: clean(x.name), heroes, targets, note: clean(x.note, 400), at: x.at || '' });
    }
    for (const r of Array.isArray(raw.runs) ? raw.runs : []) if (r && r.id && sids.has(r.setupId) && (r.result === 'clear' || r.result === 'fail')) s.runs.push({ id: String(r.id), setupId: r.setupId, result: r.result, note: clean(r.note, 200), at: r.at || '' });
    return s;
  }

  function addContent(s, name) {
    name = clean(name);
    if (!name) return null;
    let id = slug(name) || 'content';
    for (let n = 2; s.contents.some((c) => c.id === id); n++) id = `${slug(name) || 'content'}-${n}`;
    s.contents.push({ id, name, stages: [] });
    return id;
  }
  function renameContent(s, id, name) {
    const c = s.contents.find((x) => x.id === id);
    name = clean(name);
    if (!c || !name) return false;
    c.name = name;
    return true;
  }
  function removeContent(s, id) {
    if (!s.contents.some((c) => c.id === id)) return false;
    const gone = new Set(s.setups.filter((x) => x.contentId === id).map((x) => x.id));
    s.contents = s.contents.filter((c) => c.id !== id);
    s.setups = s.setups.filter((x) => x.contentId !== id);
    s.runs = s.runs.filter((r) => !gone.has(r.setupId));
    return true;
  }
  function addStage(s, id, stage) {
    const c = s.contents.find((x) => x.id === id);
    stage = clean(stage);
    if (!c || !stage || c.stages.some((x) => x.toLowerCase() === stage.toLowerCase())) return false;
    c.stages.push(stage);
    return true;
  }
  function removeStage(s, id, stage) {
    const c = s.contents.find((x) => x.id === id);
    if (!c || !c.stages.includes(stage)) return false;
    c.stages = c.stages.filter((x) => x !== stage); // (setups keep the stage name they were written for)
    return true;
  }

  function saveSetup(s, d, now = Date.now()) {
    const heroes = [...new Set((d.heroes || []).filter(Boolean))].slice(0, 5);
    if (!heroes.length || !s.contents.some((c) => c.id === d.contentId)) return null;
    const targets = {};
    for (const c of heroes) {
      const t = cleanTarget((d.targets || {})[c]);
      if (t) targets[c] = t;
    }
    const stage = clean(d.stage);
    if (stage) addStage(s, d.contentId, stage);
    const rec = { id: d.id || uid('su', now), contentId: d.contentId, stage, name: clean(d.name) || 'Setup', heroes, targets, note: clean(d.note, 400), at: new Date(now).toISOString() };
    const i = s.setups.findIndex((x) => x.id === rec.id);
    if (i >= 0) s.setups[i] = rec;
    else s.setups.push(rec);
    return rec.id;
  }
  function removeSetup(s, id) {
    if (!s.setups.some((x) => x.id === id)) return false;
    s.setups = s.setups.filter((x) => x.id !== id);
    s.runs = s.runs.filter((r) => r.setupId !== id);
    return true;
  }
  function logRun(s, setupId, result, note = '', now = Date.now()) {
    if (!s.setups.some((x) => x.id === setupId) || (result !== 'clear' && result !== 'fail')) return null;
    const r = { id: uid('run', now), setupId, result, note: clean(note, 200), at: new Date(now).toISOString() };
    s.runs.push(r);
    if (s.runs.length > 5000) s.runs = s.runs.slice(-5000);
    return r.id;
  }
  function removeRun(s, id) {
    const n = s.runs.length;
    s.runs = s.runs.filter((r) => r.id !== id);
    return s.runs.length < n;
  }
  function record(s, setupId) {
    const rs = s.runs.filter((r) => r.setupId === setupId);
    const clears = rs.filter((r) => r.result === 'clear').length;
    const last = rs.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null;
    return { clears, fails: rs.length - clears, runs: rs.length, rate: rs.length ? clears / rs.length : null, last: last ? { result: last.result, at: last.at } : null };
  }
  function ready(setup, { owned = null, speeds = null, stats = null } = {}) {
    const missing = owned ? setup.heroes.filter((c) => !owned.has(c)) : [];
    const short = [];
    const unknown = [];
    for (const c of setup.heroes) {
      const t = setup.targets[c];
      if (!t || missing.includes(c)) continue;
      let blind = false;
      for (const { key } of STATS) {
        const need = t[key];
        if (!need) continue;
        const have = mine(c, key, { speeds, stats });
        if (have === null) blind = true;
        else if (have < need) short.push({ code: c, stat: key, need, have });
      }
      if (blind) unknown.push(c);
    }
    return { ok: !missing.length && !short.length, missing, short, unknown };
  }
  /** My value of one stat of a hero, or null when it is not known (no speed / no health is "not known"; 0 % effectiveness is a value). */
  function mine(code, key, { speeds = null, stats = null } = {}) {
    if (key === 'speed') {
      const v = (speeds && speeds.get(code)) || (stats && stats.get(code) && stats.get(code).spd);
      return v > 0 ? v : null;
    }
    const st = stats && stats.get(code);
    const v = st ? st[key] : undefined;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && (key !== 'hp' || v > 0) ? v : null;
  }

  function myHeroes(rta, snapshotStats) {
    const G = typeof module !== 'undefined' && module.exports ? require('./gear.js') : root.RTAGear;
    const B = typeof module !== 'undefined' && module.exports ? require('./gearbuild.js') : root.E7GearBuild;
    const s = rta && typeof rta === 'object' ? rta : {};
    const f = s.fribbels || {};
    const owned = new Set([...(Array.isArray(f.heroes) ? f.heroes : []).map((h) => h && h.code).filter(Boolean), ...(Array.isArray(s.manualOwned) ? s.manualOwned : [])]);
    const base = { ...(snapshotStats || {}), ...((s.fribbelsData && s.fribbelsData.stats) || {}) };
    const speeds = new Map();
    const stats = new Map();
    for (const [code, b] of Object.entries(f.builds || {})) {
      if (!b) continue;
      if (G) {
        const r = G.computeBuild(code, b, base);
        if (r.speed) speeds.set(code, r.speed);
      }
      if (B && base[code]) {
        const h = B.heroStats(base[code], b.items || []);
        if (h) stats.set(code, { spd: h.spd, chc: h.chc, chd: h.chd, eff: h.eff, efr: h.efr, hp: h.hp });
      }
    }
    for (const [code, v] of Object.entries(s.mySpeeds || {})) if (Number(v) > 0) speeds.set(code, Number(v));
    return { owned: owned.size ? owned : null, speeds, stats };
  }

  /** The Auto-gear minimums of a hero in a setup ({ spd, chc, … }). */
  function gearMin(setup, code) {
    const t = (setup && setup.targets && setup.targets[code]) || {};
    const min = {};
    for (const { key, ag } of STATS) if (t[key] > 0) min[ag] = t[key];
    return min;
  }
  function gearLink(setup, code) {
    const q = [`autogear=${encodeURIComponent(code)}`];
    if (setup && setup.id) q.push(`pve=${encodeURIComponent(setup.id)}`);
    for (const [k, v] of Object.entries(gearMin(setup, code))) q.push(`${k}=${v}`);
    return `gear.html#${q.join('&')}`;
  }
  function readGearLink(hash) {
    const h = String(hash || '').replace(/^.*?#/, '');
    if (!/(^|&)autogear=/.test(h)) return null;
    const p = {};
    for (const part of h.split('&')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      try {
        p[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
      } catch (_) { /* a broken part is skipped */ }
    }
    const code = String(p.autogear || '').trim();
    if (!/^[a-z0-9_-]{1,20}$/i.test(code)) return null;
    const min = {};
    for (const { ag } of STATS) {
      const v = Math.round(Number(p[ag])) || 0;
      if (v > 0) min[ag] = v;
    }
    return { code, setupId: p.pve ? String(p.pve).slice(0, 80) : '', min };
  }
  function list(s, contentId, stage, ctx = {}) {
    return s.setups
      .filter((x) => x.contentId === contentId && (!stage || x.stage === stage))
      .map((setup) => ({ setup, record: record(s, setup.id), ready: ready(setup, ctx) }))
      .sort((a, b) => Number(b.ready.ok) - Number(a.ready.ok) || (b.record.rate === null ? -1 : b.record.rate) - (a.record.rate === null ? -1 : a.record.rate) || b.record.clears - a.record.clears || a.setup.name.localeCompare(b.setup.name));
  }
  const summary = (s) => ({ contents: s.contents.length, setups: s.setups.length, runs: s.runs.length, clears: s.runs.filter((r) => r.result === 'clear').length });

  const api = { KEY: 'e7-pve', STATS, empty, normalize, addContent, renameContent, removeContent, addStage, removeStage, saveSetup, removeSetup, logRun, removeRun, record, ready, mine, myHeroes, gearMin, gearLink, readGearLink, list, summary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7PvE = api;
})(typeof self !== 'undefined' ? self : this);
