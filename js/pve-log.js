/*
 * PvE teams read from the game (DEVLOG #130), kept next to the game watcher (vision.html / live.html) so a team is
 * taken even when the PvE page is closed. Listens to js/vision/readers/pve-team.js:
 *   'pve:stage' -> localStorage['e7-pve-screen'] = { content, boss, levels: [{ name, cost }], at }  (the last difficulty
 *                  screen: which boss, what each difficulty costs)
 *   'pve:team'  -> the teams (only when every hero on the screen was recognised for sure) go into the PvE store
 *                  localStorage['e7-pve'] with E7PvE.fromGame: content from the screen's title, boss and difficulty
 *                  from the last difficulty screen of that content (the Start button's cost picks the difficulty).
 *   'pve:expedition' / 'pve:boss' (#131) -> localStorage['e7-pve-progress'] (js/pveprogress.js): the Expedition posters,
 *                  sweeps and refresh; which Trial of Constellation boss is CLEAR at which difficulty
 * Publishes 'pve:saved' { id, created, changed, content, stage, heroes } for the Live panel and the PvE page.
 * On this PC only; source label 'read from the game'.
 */
(function () {
  'use strict';
  const P = window.E7PvE;
  const PS = window.E7PvEScreen;
  const B = window.E7Bus;
  if (!P || !PS || !B) return;
  const SCREEN = 'e7-pve-screen';
  const get = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch (_) {
      return null;
    }
  };
  const put = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (_) {
      return false; // storage full
    }
  };
  B.on('pve:stage', (d) => {
    if (!d || d.snap || !d.content || !d.boss) return;
    put(SCREEN, { content: d.content, boss: d.boss, levels: Array.isArray(d.levels) ? d.levels : [], at: Date.now() });
  });
  B.on('pve:team', (d) => {
    if (!d || !d.content || !Array.isArray(d.places)) return;
    const got = PS.teams(d.places);
    if (got.unsure || !got.teams.some((t) => t.length)) return; // (a hero not recognised: nothing is taken)
    const where = PS.stageInfo(get(SCREEN), d);
    const store = P.normalize(get(P.KEY));
    const r = P.fromGame(store, { content: d.content, boss: where.boss, level: where.level, teams: got.teams });
    if (!r || !put(P.KEY, store)) return;
    const u = store.setups.find((x) => x.id === r.id);
    B.publish('pve:saved', { ...r, content: d.content, stage: u ? u.stage : '', heroes: u ? u.heroes : [] });
  });
  // Expedition and Trial of Constellation (DEVLOG #131): what the screens show, in localStorage['e7-pve-progress']
  const G = window.E7PvEProgress;
  const progress = () => (G ? G.normalize(get(G.KEY)) : null);
  B.on('pve:expedition', (d) => {
    const p = progress();
    if (!p || !d || !G.expedition(p, d) || !put(G.KEY, p)) return;
    B.publish('pve:progress', { what: 'expedition', posters: p.expedition.posters.length });
  });
  B.on('pve:boss', (d) => {
    const p = progress();
    if (!p || !d) return;
    const b = G.seeBoss(p, d);
    if (!b || !put(G.KEY, p)) return;
    B.publish('pve:progress', { what: 'constellation', diff: b.diff, slot: b.slot, clear: b.clear });
  });
})();
