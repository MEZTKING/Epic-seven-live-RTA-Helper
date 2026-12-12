// Unit tests for js/settiers.js (DEVLOG #132): set tier lists picked by hand, and how the Gear Sorter uses them.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/settiers.js');
const S = require('../js/gearsort.js');
const T0 = Date.parse('2026-12-11T10:00:00Z');

// the lists that come with the app are on by default: these tests switch them off to look at their own lists only
const noBuiltins = (s) => {
  for (const b of T.BUILTIN) T.setOn(s, b.id, false);
  return s;
};
function sample() {
  const s = noBuiltins(T.empty());
  const wulf = T.addList(s, { name: 'Wulf video, Dec 2026', url: 'https://example.com/v' }, T0);
  const r1 = T.addRow(s, wulf.id, { set: 'WeakeningSet', use: 'rta', grade: 'good' }, T0);
  T.addHero(s, wulf.id, r1.id, 'c1001');
  T.addHero(s, wulf.id, r1.id, 'c1002');
  assert.equal(T.addHero(s, wulf.id, r1.id, 'c1001'), false, 'a hero is on a row once');
  const r2 = T.addRow(s, wulf.id, { set: 'FervorSet', use: 'gw', grade: 'niche' }, T0);
  T.addHero(s, wulf.id, r2.id, 'c1001');
  const mine = T.addList(s, { name: 'My picks', trust: 1.5 }, T0);
  const r3 = T.addRow(s, mine.id, { set: 'WeakeningSet', use: 'pve', grade: 'top' }, T0);
  T.addHero(s, mine.id, r3.id, 'c1001');
  const r4 = T.addRow(s, mine.id, { set: 'SpeedSet', use: 'any', grade: 'avoid' }, T0);
  T.addHero(s, mine.id, r4.id, 'c1002');
  return { s, wulf, mine, r1, r2, r3, r4 };
}

test('lists, rows and heroes are kept apart per source and survive a round trip', () => {
  const { s, wulf } = sample();
  const back = T.normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.lists.length, 2);
  assert.equal(back.lists[0].name, 'Wulf video, Dec 2026');
  assert.equal(back.lists[1].trust, 1.5);
  assert.deepEqual(back.lists[0].rows[0].heroes, ['c1001', 'c1002']);
  assert.deepEqual(T.count(back), { lists: 2 + T.BUILTIN.length, own: 2, on: 2, rows: 4 + 19, picks: 5 + 62 + 84 });
  // junk in storage is cleaned, not trusted
  const junk = T.normalize({ lists: [{ name: '', trust: 7, rows: [{ set: 'SpeedSet', use: 'pvp', grade: 'S', heroes: ['c1', 'c1', 3] }, { use: 'rta' }] }], uses: { rta: false } });
  assert.equal(junk.lists[0].name, 'Tier list');
  assert.equal(junk.lists[0].trust, 1);
  assert.deepEqual(junk.lists[0].rows, [{ id: junk.lists[0].rows[0].id, set: 'SpeedSet', use: 'any', grade: 'good', heroes: ['c1'] }]);
  assert.deepEqual(junk.uses, { rta: false, pve: true, gw: true });
  // edit and delete
  T.setRow(s, wulf.id, wulf.rows[0].id, { grade: 'top' });
  assert.equal(wulf.rows[0].grade, 'top');
  T.removeHero(s, wulf.id, wulf.rows[0].id, 'c1002');
  assert.deepEqual(wulf.rows[0].heroes, ['c1001']);
  T.removeRow(s, wulf.id, wulf.rows[1].id);
  assert.equal(wulf.rows.length, 1);
  T.removeList(s, wulf.id);
  assert.equal(s.lists.length, 1);
});

test('look-ups and the Gear Sorter map: strongest rating wins, every list is named, off lists and contents count for nothing', () => {
  const { s, wulf } = sample();
  const h = T.forHero(s, 'c1001');
  assert.deepEqual(h.map((x) => [x.set, x.grade, x.bonus, x.source]), [
    ['WeakeningSet', 'top', 12, 'My picks'], // top 8 × trust 1.5
    ['WeakeningSet', 'good', 6, 'Wulf video, Dec 2026'],
    ['FervorSet', 'niche', 3, 'Wulf video, Dec 2026'],
  ]);
  assert.deepEqual(T.forSet(s, 'WeakeningSet').map((x) => x.code), ['c1001', 'c1001', 'c1002']);
  const m = T.sortMap(s);
  assert.equal(m.c1001.WeakeningSet.bonus, 12);
  assert.equal(m.c1001.WeakeningSet.why, 'Weakening set: top for PvE (My picks); good for RTA (Wulf video, Dec 2026)');
  assert.equal(m.c1002.SpeedSet.bonus, -6); // avoid −4 × 1.5
  assert.equal(m.c1002.SpeedSet.why, 'Speed set: avoid (My picks)');
  // PvE not counted: only the RTA rating stays
  s.uses.pve = false;
  assert.equal(T.sortMap(s).c1001.WeakeningSet.bonus, 6);
  // a list switched off gives nothing
  wulf.on = false;
  assert.equal(T.sortMap(s).c1001, undefined);
  assert.deepEqual(T.forSet(s, 'WeakeningSet'), []);
});

test('Gear Sorter: a spare item of a set rated for a hero you gear is kept for them, and the reason names the list', () => {
  const sub = (type, value, rolls) => ({ type, value, rolls });
  const subs = [sub('AttackPercent', 6, 1), sub('HealthPercent', 6, 1), sub('Health', 180, 1), sub('Defense', 30, 1)];
  const worn = { id: 'w', gear: 'Helmet', set: 'HealthSet', rank: 'Epic', level: 85, enhance: 15, main: { type: 'Health', value: 2700 }, subs, equipped: 'c2007' };
  const spare = { ...worn, id: 's', set: 'WeakeningSet', equipped: null };
  const heroes = [{ code: 'c2007', role: 'warrior' }];
  const plain = S.evaluateAll([worn, spare], heroes);
  const r0 = plain.results.find((r) => r.item.id === 's');
  assert.equal(r0.verdict, 'extract');
  assert.equal(r0.best[0].delta, 0);

  const s = noBuiltins(T.empty());
  const l = T.addList(s, { name: 'Wulf video' }, T0);
  const row = T.addRow(s, l.id, { set: 'WeakeningSet', use: 'rta', grade: 'good' }, T0);
  T.addHero(s, l.id, row.id, 'c2007');
  const ev = S.evaluateAll([worn, spare], heroes, {}, S.DEFAULT_RULES, { tiers: T.sortMap(s) });
  const r = ev.results.find((x) => x.item.id === 's');
  assert.equal(r.verdict, 'keep');
  assert.equal(r.best[0].delta, 6);
  assert.match(r.reason, /Upgrade for a hero.*Weakening set: good for RTA \(Wulf video\)/);
  assert.equal(r.tier, 'Weakening set: good for RTA (Wulf video)');
  // "Avoid": that set fits the hero worse than the same numbers in another set
  T.setRow(s, l.id, row.id, { grade: 'avoid' });
  const bad = S.evaluateAll([worn, spare], heroes, {}, S.DEFAULT_RULES, { tiers: T.sortMap(s) }).results.find((x) => x.item.id === 's');
  assert.equal(bad.best[0].delta, -4);
  assert.equal(bad.verdict, 'extract');
});

test('built-in lists (DEVLOG #134): on by default, own source names, only on / off and trust stored, copy to edit', () => {
  const s = T.empty();
  const ids = T.BUILTIN.map((b) => b.id);
  assert.deepEqual(T.all(s).map((l) => [l.id, l.builtin, l.on, l.trust]), ids.map((id) => [id, true, true, 1]));
  // the owner's pictures: Weakening good for RTA (Ambitious Tywin), Fervor good for PvE (Lilibet), Riposte BIS (Fern)
  const m = T.sortMap(s);
  assert.equal(m.c2042.WeakeningSet.grade, 'good');
  assert.equal(m.c2042.WeakeningSet.why, 'Weakening set: good for RTA (New Sets tier list (video, Dec 2026))');
  assert.equal(m.c1095.FervorSet.use, 'pve');
  assert.equal(m.c1173.RiposteSet.grade, 'top');
  assert.equal(m.c1173.RiposteSet.bonus, 8);
  // the owner's later corrections: Kiris (the unknown elf) in Weakening Good PvE, Setsuka (not Requiem Roana) Riposte BIS
  assert.equal(m.c3063.WeakeningSet.use, 'pve');
  assert.equal(m.c1176.RiposteSet.grade, 'top');
  assert.equal(m.c2102 && m.c2102.RiposteSet, undefined);
  // the fourth picture with the owner's corrections (DEVLOG #135): Belian / Summer Break Charlotte / Champion Zerato
  // in Pursuit "usable due to artifact", Briar Witch Iseria in Special Tech; the "procs the set" row (DEVLOG #137) is
  // "Triggers it for others": shown in look-ups, never a reason to keep the set for that hero
  assert.equal(m.c1117.PursuitSet.grade, 'niche');
  assert.equal(m.c5009.PursuitSet.grade, 'niche');
  assert.equal(m.c2010.PursuitSet.why, 'Pursuit set: niche (New Set Users (DiscordWulf video, Dec 2026))');
  assert.equal(m.c2024.PursuitSet.grade, 'niche');
  assert.equal(m.c1067.WarfareSet.grade, 'top');
  for (const c of ['c1049', 'c1176', 'c1144']) assert.equal(m[c] && m[c].PursuitSet, undefined, `${c} only gives the effect`);
  assert.deepEqual(T.forHero(s, 'c1049').map((x) => [x.set, x.grade, x.bonus]), [['PursuitSet', 'helps', 0]]);
  assert.deepEqual(T.forHero(s, 'c1176').map((x) => [x.set, x.grade]), [['RiposteSet', 'top'], ['PursuitSet', 'helps']]);
  assert.ok(T.forSet(s, 'PursuitSet').some((x) => x.code === 'c6050' && x.grade === 'helps'));
  assert.equal(T.GRADES.helps, 'Triggers it for others');
  // every hero code is a real-looking code, no hero twice in a row
  for (const b of T.BUILTIN) for (const r of b.rows) {
    assert.ok(r.heroes.every((c) => /^c\d{4}$/.test(c)), `${b.id} ${r.set}`);
    assert.equal(new Set(r.heroes).size, r.heroes.length);
  }
  // switching off / trust is all that is stored; the rows are never copied into the owner's lists
  T.setOn(s, ids[0], false);
  T.setTrust(s, ids[1], 1.5);
  const back = T.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.lists, []);
  assert.deepEqual(back.builtins, { [ids[0]]: { on: false, trust: 1 }, [ids[1]]: { on: true, trust: 1.5 } });
  assert.equal(T.sortMap(back).c2042, undefined);
  assert.equal(T.sortMap(back).c1173.RiposteSet.bonus, 12);
  // the PvE switch also counts for built-in rows; "any content" rows stay
  back.uses.pve = false;
  assert.equal(T.sortMap(back).c1095, undefined);
  // make my own copy: an ordinary list with the same rows, the original switched off
  const cp = T.copyList(back, ids[1], T0);
  assert.equal(cp.name, 'Riposte / Reversal tier list (video, Dec 2026) (my copy)');
  assert.equal(cp.builtin, undefined);
  assert.equal(cp.rows.length, 6);
  assert.equal(T.all(back).find((l) => l.id === ids[1]).on, false);
  assert.equal(T.sortMap(back).c1173.RiposteSet.source, cp.name);
  T.addHero(back, cp.id, cp.rows[0].id, 'c9999');
  assert.ok(!T.BUILTIN[1].rows[0].heroes.includes('c9999'), 'the built-in list itself never changes');
});
