// Browser end-to-end test (Playwright). Run all with: bash tests/check-all.sh
// DEVLOG #126: the war plan ON THE GAME (overlay layer 'guild-plan'): "my next attacks" (player, fortress, each round
// with the team to use, attacks left, the sources) in a small card, only while a Guild War screen is on the game:
//  - Guild War readers (their facts and the overview / map readers' "still here" beat) show it; it goes 20 s after the
//    last sign, 6 s after a Guild War page is left, at once when another module's reader speaks (RTA draft, gear)
//  - the screen detector: a taught Guild War screen shows it for as long as it is on; another taught screen hides it
//  - a quick snap's picture does not count; the "Show my next attacks on the game" switch turns it off
//  - the pop-out shows the same plan
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  const errs = [];
  const gp = await ctx.newPage();
  gp.on('pageerror', (e) => errs.push('guild: ' + e.message));
  gp.on('dialog', (d) => d.accept());
  await gp.goto(BASE + 'guild.html');
  // my heroes (15 with 4+ items, as after a gear.txt import), a guild, a war with three scouted enemies
  await gp.evaluate(async () => {
    localStorage.clear();
    const H = window.RTASources.allHeroes;
    const mine = [...H.filter((h) => ['warrior', 'mage', 'assassin', 'ranger'].includes(h.role)).slice(0, 10), ...H.filter((h) => h.role === 'knight').slice(0, 3), ...H.filter((h) => h.role === 'manauser').slice(0, 2)];
    localStorage.setItem('rta-gear-v1', JSON.stringify({ items: mine.flatMap((h) => [1, 2, 3, 4].map((i) => ({ id: h.code + i, equipped: h.code }))) }));
    localStorage.setItem('e7-gw-heroprefs', JSON.stringify(Object.fromEntries(mine.map((h) => [h.code, 1]))));
    localStorage.setItem('e7-guild-conn', JSON.stringify({ guildCode: 'testplanov1234567', guildName: 'TestHome', myName: 'Ann' }));
    const own = new Set(mine.map((h) => h.code));
    const foes = H.filter((h) => !own.has(h.code)).slice(40, 58).map((h) => h.code);
    const bk = await window.RTASync.local('testplanov1234567');
    const t = (o) => bk.put({ updatedBy: 'Ann', ...o });
    await t({ id: 'm-ann', type: 'member', name: 'Ann' });
    await t({ id: 'w-now', type: 'war', enemyGuild: 'Test Foes', startedAt: new Date().toISOString(), status: 'active' });
    for (let i = 0; i < 3; i++) await t({ id: `t${i + 1}`, type: 'target', warId: 'w-now', player: `Rival${i + 1}`, tower: ['Stinger Fortress', 'Darkwood Fortress', 'Vortex Fortress'][i], teams: [{ heroes: foes.slice(i * 6, i * 6 + 3) }, { heroes: foes.slice(i * 6 + 3, i * 6 + 6) }] });
  });
  await gp.reload();
  await gp.waitForFunction(() => window.GuildApp && window.GuildApp.state.targets.length === 3, null, { timeout: 15000 }).catch(() => {});
  await gp.click('.tab[data-tab=war]');
  // (the switch is for the desktop app; a plain browser hides desktop-only controls on the guildmates' page)
  await gp.evaluate(() => document.documentElement.classList.remove('web-guild'));
  const p = await gp.evaluate(() => { const x = window.GuildApp.planNow(); return x && { left: x.left, attacks: x.plan.map((a) => `${a.target.player}: rounds ${a.teams.map((t) => t.no).join('+')}`), basis: x.basis }; });
  console.log('the plan:', JSON.stringify(p));
  // the overlay page and the watcher's status (no real capture here)
  const ov = await ctx.newPage();
  ov.on('pageerror', (e) => errs.push('overlay: ' + e.message));
  await ov.goto(BASE + 'overlay.html');
  await ov.waitForTimeout(400);
  const lv = await ctx.newPage();
  lv.on('pageerror', (e) => errs.push('live: ' + e.message));
  await lv.goto(BASE + 'live.html');
  // the watcher "watching" a blank picture (no reader finds anything on it; the events below stand for what they read)
  await lv.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; window.E7Vision._useSource(c); setInterval(() => window.E7Vision.status(), 2000); });
  await gp.waitForTimeout(600);
  const pub = (type, data) => lv.evaluate(({ type, data }) => window.E7Bus.publish(type, data), { type, data });
  const card = () => ov.evaluate(() => {
    const it = ((window.E7OverlayView && window.E7OverlayView.layers['guild-plan']) || [])[0];
    const el = document.querySelector('.ov-card.ov-plan');
    return it ? `"${it.title}", ${(it.lines || []).length} lines${el ? ` (drawn at ${Math.round(el.getBoundingClientRect().left)},${Math.round(el.getBoundingClientRect().top)})` : ' (not drawn)'}` : '(none)';
  });
  let full = false;
  const step = async (what, type, data, ms = 900) => {
    if (type) await pub(type, data);
    await ov.waitForTimeout(ms);
    const g = await gp.evaluate(() => window.GuildWatch.planGate());
    console.log(`${what}:`, await card(), `· guild page: Guild War screen ${g.on ? 'yes' : 'no'}${g.screen ? ` (detector: ${g.screen})` : ''}`);
    if (!full && /lines/.test(await card())) {
      full = true;
      console.log('   ', JSON.stringify(await ov.evaluate(() => window.E7OverlayView.layers['guild-plan'][0].lines)));
    }
  };
  await step('nothing from the game yet', null, null, 300);
  await step('the overview is on the game (its reader\'s beat)', 'guild:here', { screen: 'gw-overview' });
  await step('an RTA draft is read', 'rta:stage', { stage: 'pick' });
  await step('a player\'s page (the name reader)', 'guild:name-read', { text: 'Rival1', rect: { x: 0.107, y: 0.213, w: 0.085, h: 0.039 }, options: [] });
  await pub('guild:name-read', { text: 'Rival1', rect: { x: 0.107, y: 0.213, w: 0.085, h: 0.039 }, options: [] }); // (read twice: the card next to the name)
  await ov.waitForTimeout(900);
  console.log('   the enemy card next to the name is there too:', await ov.evaluate(() => ((window.E7OverlayView.layers.guild || [])[0] || {}).title || '(none)'));
  await step('the page was left (2 s later)', 'guild:name-read', { text: '', away: true }, 2000);
  await step('... 8 s later, no other sign', null, null, 6500);
  await step('the screen detector: a fortress map (taught)', 'screen:changed', { screen: 'gw-map', label: 'Guild War fortress map' });
  await step('... 25 s later (a taught screen holds)', null, null, 25000);
  await step('the screen detector: the RTA lobby (taught)', 'screen:changed', { screen: 'rta-lobby', label: 'RTA menu' });
  await step('a fortress map read from a quick snap', 'guild:fortress', { side: 'enemy', index: 0, fort: 'Stinger Fortress', players: [], snap: 4 });
  await step('a gear item after a Guild War sign', 'guild:here', { screen: 'gw-map' }, 600);
  await step('   ... then gear', 'gear:item', { big: false });
  await step('the overview again', 'guild:here', { screen: 'gw-overview' });
  await gp.click('#plan-overlay');
  await step('"Show my next attacks on the game" off', null, null, 900);
  await gp.click('#plan-overlay');
  await step('... on again', null, null, 2500);
  await step('22 s without a Guild War sign', null, null, 22500);
  // a won attack: one round fewer, one attack fewer
  await pub('guild:here', { screen: 'gw-overview' });
  await gp.evaluate(async () => {
    const A = window.GuildApp;
    const x = A.planNow().plan[0];
    await A.logQuick(x.target, x.teams[0].no, 'win', x.teams[0].attack);
  });
  await step('after logging a win', null, null, 1200);
  // the pop-out shows the plan too
  const [pop] = await Promise.all([ctx.waitForEvent('page'), gp.click('#gw-pip')]);
  await pop.waitForTimeout(800);
  console.log('pop-out:', JSON.stringify(await pop.evaluate(() => [...document.querySelectorAll('.pip-plan > *')].map((e) => e.textContent.trim()))));
  await step('the standby page (no war)', 'guild:standby', { endsIn: null });
  console.log('errors:', errs);
  await b.close();
})();
