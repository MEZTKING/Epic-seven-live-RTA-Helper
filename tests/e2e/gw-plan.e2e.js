// Browser end-to-end test (Playwright). Run all with: bash tests/check-all.sh  (needs internet: text reader, portraits)
// DEVLOG #114: the war plan from quick snaps. The owner's screens (names replaced):
//  1) a war is running; the Guild War page is CLOSED. The watcher reads a fortress map and a player's page live (as
//     it does while you look at them), then each is snapped (right-click / Ctrl+Shift+D): the map and the defense
//     wait in storage
//  2) the Guild War page opens: the map's defenders are saved with their fortress, the snapped defense is saved on
//     its player by itself (no "Save as" button), and the war plan card shows the scouting and my attacks
//  3) my attacks: no hero twice, heroes of an attack logged earlier are left out; the text for the guild's chat
//  4) a snap with a hero not sure: listed under "need a look", nothing wrong saved
const __path = require('path');
const __fs = require('fs');
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const FX = __path.join(__dirname, '..', 'fixtures', 'screens');
const { chromium } = require('playwright');
const { autoAsk } = require('./_ask.js');
const dataUrl = (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,` + __fs.readFileSync(__path.join(FX, f)).toString('base64');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  await ctx.addInitScript(() => {
    const LIST = ['りょうちゃん', 'ミカちゃま', 'sukiyaki2417', 'sukiyaki2418', '和也', 'さくら', 'ティーナ', '龙猫乐乐'];
    const dist = (a, c) => { const A = [...a.toLowerCase()], C = [...c.toLowerCase()]; let prev = [0, ...C.map((_, j) => j + 1)]; for (let i = 0; i < A.length; i++) { const cur = [i + 1]; for (let j = 0; j < C.length; j++) cur.push(Math.min(prev[j + 1] + 1, cur[j] + 1, prev[j] + (A[i] === C[j] ? 0 : 1))); prev = cur; } return prev[C.length]; };
    window.__e7RecordsTest = { find: async () => [], game: async () => ({}), near: async (world, text) => LIST.map((name) => ({ name, d: dist(text, name), rank: 70 })).filter((x) => x.d <= 2).sort((x, y) => x.d - y.d).slice(0, 3) };
  });
  const errs = [];
  const openGuild = async () => {
    const gp = await ctx.newPage();
    gp.on('pageerror', (e) => errs.push('guild: ' + e.message));
    gp.on('dialog', (d) => d.accept());
    await gp.goto(BASE + 'guild.html');
    return gp;
  };
  let gp = await openGuild();
  await gp.evaluate(() => localStorage.clear());
  // my heroes: 15 with 4+ items on them (as after a gear.txt import)
  await gp.evaluate(() => {
    const H = window.RTASources.allHeroes.filter((h) => ['warrior', 'mage', 'knight', 'manauser', 'assassin', 'ranger'].includes(h.role));
    const mine = [...H.filter((h) => ['warrior', 'mage', 'assassin', 'ranger'].includes(h.role)).slice(0, 10), ...H.filter((h) => h.role === 'knight').slice(0, 3), ...H.filter((h) => h.role === 'manauser').slice(0, 2)];
    localStorage.setItem('rta-gear-v1', JSON.stringify({ items: mine.flatMap((h) => [1, 2, 3, 4].map((i) => ({ id: h.code + i, equipped: h.code }))) }));
    localStorage.setItem('e7-gw-heroprefs', JSON.stringify(Object.fromEntries(mine.map((h) => [h.code, 1])))); // (something to go on without the model)
  });
  await gp.reload();
  await gp.click('.tab[data-tab=setup]');
  await gp.fill('#my-name', 'Ann');
  await gp.press('#my-name', 'Tab');
  await gp.fill('#guild-name', 'TestHome');
  await gp.click('#guild-create');
  await gp.waitForFunction(() => /TestHome.*you are Ann/.test(document.querySelector('#conn-status').textContent), null, { timeout: 15000 }).catch(() => {});
  await gp.click('.tab[data-tab=war]');
  const lv = await ctx.newPage();
  lv.on('pageerror', (e) => errs.push('live: ' + e.message));
  await lv.goto(BASE + 'live.html');
  const show = (file, until, rounds = 8) =>
    lv.evaluate(
      async ({ url, until, rounds }) => {
        const im = new Image();
        await new Promise((r) => { im.onload = r; im.src = url; });
        window.E7Vision._useSource(im);
        window.__pics = window.__pics || {};
        const got = {};
        const offs = ['guild:forts', 'guild:fortress', 'guild:defense', 'guild:name-read'].map((t) => window.E7Bus.on(t, (d) => (got[t.slice(6)] = d)));
        for (let i = 0; i < rounds; i++) {
          await window.E7Vision.tick(true);
          await new Promise((res) => setTimeout(res, 400));
          if (until && until.every((u) => got[u])) break;
        }
        for (const off of offs) off();
        return Object.keys(got);
      },
      { url: dataUrl(file), until: until || null, rounds },
    );
  const snapNow = () =>
    lv.evaluate(async () => {
      const done = new Promise((res) => {
        const off = window.E7Bus.on('vision:snaps-done', () => (off(), res()));
      });
      const ok = window.E7Vision.snap();
      await done;
      return ok;
    });
  await show('steam-gw-overview-war-wide.jpg', ['forts']);
  await gp.waitForFunction(() => window.GuildApp.state.wars.length > 0, null, { timeout: 15000 }).catch(() => {});
  console.log('war:', JSON.stringify(await gp.evaluate(() => window.GuildApp.state.wars.map((w) => `${w.enemyGuild}:${w.status}`))));
  await gp.close();

  // 1) the Guild War page is closed: the map and a player's page, read live and then snapped
  console.log('map read live:', JSON.stringify(await show('steam-gw-map-mixed-scripts-wide.jpg', ['fortress'], 40)), '· snap:', await snapNow());
  console.log('page read live:', JSON.stringify((await show('steam-gw-stronghold-cjk-wide.jpg', ['defense', 'name-read'], 150)).sort()), '· snap:', await snapNow());
  const waiting = await lv.evaluate(() => ({ maps: JSON.parse(localStorage.getItem('e7-gw-fortseen') || '[]').map((x) => `${x.d.fort}: ${x.d.players.length} defenders`), defenses: JSON.parse(localStorage.getItem('e7-gw-scouted') || '[]').map((x) => `${x.name.text}: ${x.teams.map((t) => t.filter((h) => h && h.sure).length).join('+')} heroes sure`) }));
  console.log('waiting for the Guild War page:', JSON.stringify(waiting));

  // 2) the page opens
  gp = await openGuild();
  await gp.waitForFunction(() => window.GuildApp && window.GuildApp.state.targets.some((t) => (t.teams || []).some((tm) => (tm.heroes || []).length === 3)), null, { timeout: 30000 }).catch(() => {});
  await gp.click('.tab[data-tab=war]');
  const H = await gp.evaluate(() => Object.fromEntries(window.RTASources.allHeroes.map((h) => [h.code, h.name])));
  const st = await gp.evaluate(() => ({
    targets: window.GuildApp.state.targets.map((t) => `${t.player}${t.keep ? ' (keep)' : ''} @ ${t.tower || '?'}: ${(t.teams || []).map((tm) => (tm.heroes || []).length).join('+') || '0'}`),
    left: { maps: JSON.parse(localStorage.getItem('e7-gw-fortseen') || '[]').length, defenses: JSON.parse(localStorage.getItem('e7-gw-scouted') || '[]').length },
  }));
  console.log('saved by itself:', JSON.stringify(st.targets), '· still waiting:', JSON.stringify(st.left));
  const card = async () => (await gp.textContent('#war-plan')).replace(/\s+/g, ' ').trim();
  console.log('plan card:', (await card()).slice(0, 330));

  // 3) my attacks: no hero twice; an attack logged earlier takes its heroes out
  const plan = () => gp.evaluate(() => [...document.querySelectorAll('#war-plan .gw-plan-row')].map((r) => ({ who: r.querySelector('[data-history]').textContent, teams: [...r.querySelectorAll('.gw-plan-team')].map((t) => [...t.querySelectorAll('[data-hero]')].map((c) => c.dataset.hero)) })));
  const p1 = await plan();
  const flat = p1.flatMap((x) => x.teams.flat());
  console.log('my attacks:', JSON.stringify(p1.map((x) => `${x.who}: ${x.teams.map((t) => t.map((c) => H[c]).join(' + ')).join(' | ')}`)), '· heroes', flat.length, '· no hero twice:', new Set(flat).size === flat.length);
  // a second scouted defender, typed in (as a guildmate would have scouted it)
  await gp.evaluate(async (first) => {
    const A = window.GuildApp;
    const t = A.state.targets.find((x) => x.warId === A.warId && !(x.teams || []).some((tm) => (tm.heroes || []).length));
    const own = new Set(JSON.parse(localStorage.getItem('rta-gear-v1')).items.map((i) => i.equipped));
    const foes = window.RTASources.allHeroes.filter((h) => !own.has(h.code)).slice(40, 46).map((h) => h.code);
    window.__second = t.player;
    await A.defenseFromSnap({ name: { text: t.player, options: [] }, teams: [foes.slice(0, 3), foes.slice(3)].map((x) => x.map((code) => ({ code, sure: true }))) });
  }, p1[0]);
  await gp.waitForTimeout(400);
  const p2 = await plan();
  const flat2 = p2.flatMap((x) => x.teams.flat());
  console.log('with a second defense scouted:', p2.length, 'attacks planned ·', flat2.length, 'heroes · no hero twice:', new Set(flat2).size === flat2.length);
  // log the first planned attack's round 1 as won: its heroes are used, the plan moves on
  await gp.click('#war-plan .gw-plan-row [data-attack]');
  await gp.evaluate((team) => document.querySelectorAll('#atk-heroes .h3').forEach((el, i) => (el.value = team[i])), p2[0].teams[0].map((c) => H[c]));
  await gp.click('#attack-form [data-res=win]');
  await gp.waitForSelector('#attack-dialog', { state: 'hidden', timeout: 15000 }).catch(() => {});
  await gp.waitForTimeout(400);
  const p3 = await plan();
  const usedAgain = p3.flatMap((x) => x.teams.flat()).filter((c) => p2[0].teams[0].includes(c));
  console.log('after logging round 1 as won:', JSON.stringify(p3.map((x) => `${x.who}: rounds ${x.teams.length}`)), '· its heroes planned again:', usedAgain.length, '·', ((await card()).match(/Already used this war[^.]*?: [^☐]*?(?= A hero)/) || [''])[0].slice(0, 20) ? 'used heroes listed' : 'used heroes NOT listed');
  await gp.click('#plan-once');
  await gp.waitForTimeout(300);
  console.log('rule off ("a hero attacks only once"): used heroes listed:', /Already used this war/.test(await card()));
  await gp.click('#plan-once');
  await gp.click('#plan-copy');
  await gp.waitForTimeout(200);
  const txt = await gp.evaluate(() => window.__gwPlanText || '');
  console.log('text for the guild:', JSON.stringify(txt.split('\n').slice(0, 3)), '· lines', txt.split('\n').length, '· the scouted teams in it:', /R1( ✓)?: [A-Z]/.test(txt));

  // 4) a snap with a hero not sure, and one whose name was not read
  await gp.evaluate(async () => {
    const A = window.GuildApp;
    const t = A.state.targets.find((x) => x.warId === A.warId && !(x.teams || []).some((tm) => (tm.heroes || []).length));
    window.__third = t.player;
    const c = window.RTASources.allHeroes.slice(60, 66).map((h) => h.code);
    await A.defenseFromSnap({ name: { text: t.player, options: [] }, teams: [[{ code: c[0], sure: true }, { code: c[1], sure: true }, { code: c[2], sure: false }], [{ code: c[3], sure: true }, { code: c[4], sure: true }, { code: c[5], sure: true }]] });
    await A.defenseFromSnap({ name: { text: '', options: [] }, teams: [c.slice(0, 3), c.slice(3)].map((x) => x.map((code) => ({ code, sure: true }))) });
  });
  await gp.waitForTimeout(300);
  const look = await gp.evaluate(() => ({ line: (document.querySelector('#war-plan .ins.warn') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), saved: (window.GuildApp.state.targets.find((t) => t.player === window.__third).teams || []).map((tm) => (tm.heroes || []).length) }));
  console.log('need a look:', look.line.replace(await gp.evaluate(() => window.__third), '<player>'), '· saved of that player: rounds', JSON.stringify(look.saved));
  await gp.click('#war-plan [data-plan-fix]');
  console.log('"fix" opens the defense form:', await gp.evaluate(() => document.querySelector('#target-dialog').open), '· player filled:', (await gp.inputValue('#target-form [name=player]')) === (await gp.evaluate(() => window.__third)));
  console.log('errors:', errs);
  await b.close();
})();
