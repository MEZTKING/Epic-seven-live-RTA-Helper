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
 *   saveSetup(s, { id?, contentId, stage, name, heroes: [codes, 1-5], targets: { code: { speed, note } }, note }, now) -> id | null
 *   removeSetup(s, id)
 *   logRun(s, setupId, 'clear' | 'fail', note, now) / removeRun(s, runId)
 *   record(s, setupId)                        -> { clears, fails, runs, rate (0..1 | null), last: { result, at } | null }
 *   ready(setup, { owned: Set | null, speeds: Map code -> speed })
 *       -> { ok, missing: [codes not owned], short: [{ code, need, have }], unknown: [codes with a speed target but no known speed] }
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
      s.setups.push({ id: String(x.id), contentId: x.contentId, stage: clean(x.stage), name: clean(x.name), heroes: x.heroes.filter(Boolean).slice(0, 5), targets: x.targets && typeof x.targets === 'object' ? x.targets : {}, note: clean(x.note, 400), at: x.at || '' });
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
      const t = (d.targets || {})[c];
      if (!t) continue;
      const speed = Math.round(Number(t.speed)) || 0;
      const note = clean(t.note, 80);
      if (speed > 0 || note) targets[c] = { ...(speed > 0 ? { speed } : {}), ...(note ? { note } : {}) };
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
  function ready(setup, { owned = null, speeds = null } = {}) {
    const missing = owned ? setup.heroes.filter((c) => !owned.has(c)) : [];
    const short = [];
    const unknown = [];
    for (const c of setup.heroes) {
      const need = setup.targets[c] && setup.targets[c].speed;
      if (!need || missing.includes(c)) continue;
      const have = speeds && speeds.get(c);
      if (!have) unknown.push(c);
      else if (have < need) short.push({ code: c, need, have });
    }
    return { ok: !missing.length && !short.length, missing, short, unknown };
  }
  function list(s, contentId, stage, ctx = {}) {
    return s.setups
      .filter((x) => x.contentId === contentId && (!stage || x.stage === stage))
      .map((setup) => ({ setup, record: record(s, setup.id), ready: ready(setup, ctx) }))
      .sort((a, b) => Number(b.ready.ok) - Number(a.ready.ok) || (b.record.rate === null ? -1 : b.record.rate) - (a.record.rate === null ? -1 : a.record.rate) || b.record.clears - a.record.clears || a.setup.name.localeCompare(b.setup.name));
  }
  const summary = (s) => ({ contents: s.contents.length, setups: s.setups.length, runs: s.runs.length, clears: s.runs.filter((r) => r.result === 'clear').length });

  const api = { KEY: 'e7-pve', empty, normalize, addContent, renameContent, removeContent, addStage, removeStage, saveSetup, removeSetup, logRun, removeRun, record, ready, list, summary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7PvE = api;
})(typeof self !== 'undefined' ? self : this);
