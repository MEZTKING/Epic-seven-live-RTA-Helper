/*
 * Guild War scouting from quick snaps (DEVLOG #114). Runs where the game watcher runs (vision.html / live.html).
 * A snap of an enemy player's page is read by two readers: the name (guild-name.js) and the defense teams
 * (guild-defense.js). Their events carry the snap's number (`snap`, js/vision/hub.js); when the snap has been read
 * (vision:snap-read) the two are put together:
 *     guild:scouted { qid, at, name: { text, options, pic }, teams: [[{ code, sure } | null ×3], […]] }
 * The Guild War page saves it as that player's defense by itself (js/guild-watch.js -> GuildApp.defenseFromSnap). That
 * page may be closed while you play, so every one waits in localStorage 'e7-gw-scouted' until it is taken (12 h, at
 * most 40). Fortress maps read from snaps wait the same way in 'e7-gw-fortseen' (at most 8): they give the defenders'
 * names and fortresses that the defenses are attached to.
 * Only what the readers read from the screen; nothing is sent anywhere.
 */
(function () {
  'use strict';
  const bus = window.E7Bus;
  if (!bus || !window.E7Vision || !window.E7Vision.isHost) return;
  const SCOUTED = 'e7-gw-scouted';
  const FORTS = 'e7-gw-fortseen';
  const fresh = (x) => x && Date.now() - Date.parse(x.at || 0) < 12 * 3600 * 1000;
  const load = (k) => {
    try {
      return (JSON.parse(localStorage.getItem(k) || '[]') || []).filter(fresh);
    } catch (_) {
      return [];
    }
  };
  const save = (k, list, max) => {
    try {
      localStorage.setItem(k, JSON.stringify(list.slice(-max)));
    } catch (_) { /* storage full: the event alone still works while the page is open */ }
  };
  let seq = 0;
  const qid = (p) => `${p}-${Date.now().toString(36)}-${++seq}`;

  const bySnap = new Map(); // snap number -> { name, teams }
  const of = (n) => {
    if (!bySnap.has(n)) bySnap.set(n, {});
    return bySnap.get(n);
  };
  bus.on('guild:name-read', (d) => {
    if (d && d.snap && !d.away && (d.text || d.pic)) of(d.snap).name = { text: d.text || '', options: (d.options || []).slice(0, 3), pic: d.text && d.text.length >= 2 ? '' : d.pic || '' };
  });
  bus.on('guild:defense', (d) => {
    if (d && d.snap && Array.isArray(d.teams)) of(d.snap).teams = d.teams.map((t) => (t || []).map((x) => (x ? { code: x.code, sure: !!x.sure } : null)));
  });
  bus.on('guild:fortress', (d) => {
    if (!d || !d.snap || d.away || !Array.isArray(d.players)) return;
    // (the name pictures only for names that could not be read: storage is small)
    const slim = (p) => (p ? { ...p, pic: p.name ? '' : p.pic || '' } : p);
    const x = { qid: qid('fort'), at: new Date().toISOString(), d: { ...d, players: d.players.map(slim), keep: slim(d.keep) } };
    const same = (y) => y.d.side === d.side && y.d.index === d.index && y.d.fort === d.fort;
    save(FORTS, [...load(FORTS).filter((y) => !same(y)), x], 8);
    bus.publish('guild:fort-queued', { qid: x.qid });
  });
  bus.on('vision:snap-read', (d) => {
    const s = d && bySnap.get(d.snap);
    if (!d) return;
    bySnap.delete(d.snap);
    for (const k of bySnap.keys()) if (k < d.snap - 5) bySnap.delete(k); // (never read to the end)
    if (!s || !s.teams) return; // not a player's page with a defense
    const out = { qid: qid('scout'), at: new Date().toISOString(), name: s.name || { text: '', options: [], pic: '' }, teams: s.teams };
    save(SCOUTED, [...load(SCOUTED), out], 40);
    bus.publish('guild:scouted', out);
  });
  window.E7GWScout = { SCOUTED, FORTS, load, save };
})();
