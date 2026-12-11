// Unit tests for js/summon.js (DEVLOG #133): rates, pools, pity and the planner.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/summon.js');

// a small CeciliaBot-shaped list (made up names; the tags as CeciliaBot uses them)
const cb = {
  heroes: [
    ...Array.from({ length: 98 }, (_, i) => ({ id: 'c' + (3000 + i), name: 'Three ' + i, rarity: 3, attribute: ['fire', 'light'][i % 2], tags: [0] })),
    { id: 'c1', name: 'Fire Five', rarity: 5, attribute: 'fire', tags: [0] },
    { id: 'c2', name: 'Ice Five', rarity: 5, attribute: 'ice', tags: [0, 3, 4] },
    { id: 'c3', name: 'Light Five', rarity: 5, attribute: 'light', tags: [0, 200] },
    { id: 'c4', name: 'Dark Four', rarity: 4, attribute: 'dark', tags: [0] },
    { id: 'c5', name: 'Wind Four', rarity: 4, attribute: 'wind', tags: [0] },
    { id: 'c6', name: 'Limited Five', rarity: 5, attribute: 'fire', tags: [0, 1] },
    { id: 'c7', name: 'Collab Five', rarity: 5, attribute: 'ice', tags: [0, 2] },
    { id: 'c8', name: 'Specialty Three', rarity: 3, attribute: 'fire', tags: [0, 3, 5] },
    { id: 'c9', name: 'Story Hero', rarity: 3, attribute: 'fire', tags: [3] },
  ],
  artifacts: [
    { id: 'a1', name: 'Art Five', rarity: 5, tags: [0] },
    { id: 'a2', name: 'Art Four', rarity: 4, tags: [0, 100] },
    { id: 'a3', name: 'Art Three', rarity: 3, tags: ['Covenant/Mystic Summons'] },
    { id: 'a4', name: 'Event Art', rarity: 5, tags: [0, 8] },
  ],
};

test('pools: Moonlight = light / dark 4-5★; limited, collab, specialty change, story and event left out', () => {
  const P = S.pools(cb);
  assert.equal(P.from, 'ceciliabot');
  assert.deepEqual(P.hero[5].map((h) => h.code), ['c1', 'c2']);
  assert.deepEqual(P.ml[5].map((h) => h.code), ['c3']);
  assert.deepEqual(P.ml[4].map((h) => h.code), ['c4']);
  assert.deepEqual(P.hero[4].map((h) => h.code), ['c5']);
  assert.equal(P.hero[3].length, 98); // 3★ of every element, no specialty change / story hero
  assert.deepEqual(P.art[5].map((a) => a.code), ['a1']);
  assert.deepEqual(P.art[3].map((a) => a.code), ['a3']);
  // a hero newer than the lists comes in by element, marked
  const N = S.pools(cb, { heroes: [{ code: 'c1', name: 'Fire Five', grade: 5, element: 'fire' }, { code: 'c99', name: 'Brand New', grade: 5, element: 'light' }] });
  assert.deepEqual(N.unchecked.map((h) => h.code), ['c99']);
  assert.deepEqual(N.ml[5].map((h) => h.code), ['c3', 'c99']);
  // without the lists: the app's own hero list by element
  const F = S.pools(null, { heroes: [{ code: 'x', name: 'X', grade: 5, element: 'dark' }, { code: 'y', name: 'Y', grade: 5, element: 'wind' }] });
  assert.equal(F.from, 'hero list');
  assert.deepEqual([F.ml[5].length, F.hero[5].length], [1, 1]);
});

test('rates add up to 100 %; your own numbers win and the "rest" row follows', () => {
  for (const k of Object.keys(S.BANNERS)) assert.equal(S.total(S.ratesOf(k)), 100, k);
  const r = S.ratesOf('covenant', { covenant: { h5: 1.5 } });
  assert.equal(r.find((x) => x.k === 'h5').rate, 1.5);
  assert.equal(r.find((x) => x.k === 'h3').rate, 40.1);
  assert.equal(S.total(r), 100);
  assert.equal(S.BANNERS.limited.sure, true);
  assert.equal(S.BANNERS.covenant.sure, false);
});

test('rate-up banner: 1 % featured (one per ~70 with the pity), the 121st summon gives it, the counter starts again', () => {
  const P = S.pools(cb);
  const featured = { code: 'c6', name: 'Limited Five', stars: 5 };
  const rng = S.rngFrom(7);
  // the counter at 120 summons without it: the next one is the hero, by the pity
  const st = { ...S.newState(), since: 120 };
  const r = S.pull('limited', st, { featured, pools: P, rng });
  assert.equal(r.code, 'c6');
  assert.equal(r.pity, true);
  assert.equal(st.since, 0);
  // long run: never more than 121 summons between two; about 1 per 100 plus the pity
  const big = S.newState();
  let gap = 0;
  let worst = 0;
  for (let i = 0; i < 100000; i++) {
    const x = S.pull('limited', big, { featured, pools: P, rng });
    gap++;
    if (x.featured) {
      worst = Math.max(worst, gap);
      gap = 0;
    }
  }
  assert.ok(worst <= 121, 'worst gap ' + worst);
  assert.ok(big.featured > 1350 && big.featured < 1500, 'featured ' + big.featured); // one per ~70.4 summons with the pity
  assert.equal(big.spent, 500000); // 5 bookmarks a summon
});

test('Moonlight summon: a free 4-5★ Moonlight summon after every 20', () => {
  const P = S.pools(cb);
  const st = S.newState();
  const out = S.pullMany('galaxy', st, 40, { pools: P, rng: S.rngFrom(3) });
  assert.equal(out.length, 42);
  const free = out.filter((x) => x.free);
  assert.equal(free.length, 2);
  assert.ok(free.every((x) => x.ml && x.stars >= 4));
  assert.equal(st.pulls, 40);
  assert.equal(st.bonus, 2);
});

test('planner: chance within n summons, average with the pity, budget', () => {
  assert.equal(S.chanceWithin(120, 1, 120, 0), 1 - Math.pow(0.99, 120));
  assert.equal(S.chanceWithin(121, 1, 120, 0), 1);
  assert.equal(S.chanceWithin(21, 1, 120, 100), 1); // 100 done: the 21st is sure
  assert.ok(Math.abs(S.chanceWithin(69, 1) - 0.5) < 0.01);
  assert.equal(S.pullsFor(0.5, 1), 69);
  const e = S.expected(1, 120, 0);
  assert.equal(e.max, 121);
  assert.ok(e.avg > 70 && e.avg < 72, String(e.avg)); // 100 × (1 − 0.99^121) ≈ 70.4
  assert.deepEqual(S.budget('limited', { items: 333, skystones: 1000 }), { pulls: 76, fromItems: 66, fromStones: 10 });
  assert.equal(S.budget('mystic', { items: 1000 }).pulls, 20);
  const P = S.pools(cb);
  assert.equal(S.rateFor('covenant', { pools: P }), 1.25 / 2);
  assert.equal(S.rateFor('covenant', { pools: P, wish: ['c1', 'c2', 'x', 'y', 'z'] }), 0.25);
  assert.equal(S.rateFor('custom'), 1 / 3);
  assert.equal(S.rateFor('mystic'), 0.625);
});

test('stored settings are cleaned', () => {
  const s = S.normalize({ banner: 'nope', chosen: ['a', 'b', 'c', 'd'], wish: [1, 'w'], mine: { limited: { feat: 2, zz: 3 }, covenant: { h5: 500 } }, sim: { limited: { pulls: 4 } } });
  assert.equal(s.banner, 'limited');
  assert.deepEqual(s.chosen, ['a', 'b', 'c']);
  assert.deepEqual(s.wish, ['w']);
  assert.deepEqual(s.mine, { limited: { feat: 2 } });
  assert.equal(s.sim.limited.pulls, 4);
  assert.equal(s.sim.limited.since, 0);
});
