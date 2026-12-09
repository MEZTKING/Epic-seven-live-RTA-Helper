// Browser end-to-end test (Playwright). Run all with: bash tests/e2e/run-all.sh
// DEVLOG #45, the win-rate model fitted on top players' games, inside the page. 6,000 MADE-UP games between real hero
// codes are put into the records database, with planted effects:
//   A strong · B + C strong together · D beats E · second-pick players pre-ban P a lot · first-pick players open with O
//  1) the model is fitted in a worker and described on the Data tab (with its self-check)
//  2) draft (my turn): suggestion reasons from the model (labelled 'top players'), the win-chance line
//  3) pre-ban ideas from what top players pre-ban
//  4) final ban: the third pick cannot be banned; the model's ban; "they will likely ban"
//  5) after a restart the stored model is used (no second fit); switching the source off removes its reasons
//  6) the statistics tab "Top players" (DEVLOG #47)
const BASE = process.env.E7_BASE || 'http://localhost:8766/';
const { chromium } = require('playwright');
const { autoAsk } = require('./_ask.js');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 950 } });
  await autoAsk(ctx);
  await ctx.addInitScript(() => {
    // the desktop bridge stand-in (no lookups are made in this test)
    window.__e7RecordsTest = { find: async () => [], game: async () => ({}) };
    const W = window.Worker;
    window.__workers = 0;
    window.Worker = function (url, o) {
      window.__workers++;
      return new W(url, o);
    };
  });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('rta: ' + e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + 'rta.html');
  await p.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('e7-records'); q.onsuccess = q.onerror = q.onblocked = r; }); });
  // (the oldest quarter of the games belongs to the season before; season names as the record site lists them)
  await p.evaluate(() => localStorage.setItem('e7-records-seasons', JSON.stringify({ at: new Date().toISOString(), list: [{ code: 'pvp_rta_ss20', name: 'Summer 2026', start: '2026-05-02 00:00:00', end: '' }, { code: 'pvp_rta_ss21', name: 'Fall 2026', start: '2026-08-08 00:00:00', end: '' }] })));
  await p.reload();
  await p.waitForFunction(() => window.RTAApp && window.RTAApp.cache.heroes.length > 100 && window.E7RecordsApp);

  // made-up games between real heroes
  const names = await p.evaluate(async () => {
    let s = 7;
    const R = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const codes = window.RTAApp.cache.heroes.slice(0, 40).map((h) => h.code);
    const [A, B, C, D, E, , , , P, O] = codes;
    // a dozen more pairs and counters among the other heroes, so that pair terms are worth keeping (as in real games)
    const more = [];
    for (let k = 0; k < 24; k++) more.push([codes[5 + Math.floor(R() * 15)], codes[5 + Math.floor(R() * 15)], k % 2 ? 'syn' : 'ctr']);
    const z1 = (team, other) => {
      let z = (team.includes(A) ? 0.6 : 0) + (team.includes(B) && team.includes(C) ? 0.9 : 0) + (team.includes(D) && other.includes(E) ? 0.9 : 0);
      for (const [x, y, kind] of more) if (x !== y && team.includes(x) && (kind === 'syn' ? team : other).includes(y)) z += 0.7;
      return z;
    };
    const rows = [];
    for (let g = 0; g < 6000; g++) {
      const aFirst = R() < 0.5;
      const pre = (second) => {
        const out = second && R() < 0.6 ? [P] : [];
        while (out.length < 2) {
          const c = codes[20 + Math.floor(R() * 20)];
          if (!out.includes(c)) out.push(c);
        }
        return out;
      };
      const preA = pre(!aFirst);
      const preB = pre(aFirst);
      const gone = new Set([...preA, ...preB]);
      const draft = (first) => {
        const want = [];
        if (first && R() < 0.5) want.push(O, B);
        if (R() < 0.35) want.push(A);
        if (R() < 0.3) want.push(B, C);
        if (R() < 0.25) want.push(D);
        if (R() < 0.25) want.push(E);
        const picks = [];
        for (const c of want) if (!gone.has(c) && !picks.includes(c) && picks.length < 5) picks.push(c);
        while (picks.length < 5) {
          const c = codes[Math.floor(R() * 20)];
          if (!gone.has(c) && !picks.includes(c)) picks.push(c);
        }
        for (const c of picks) gone.add(c);
        return picks;
      };
      const pa = draft(aFirst);
      const pb = draft(!aFirst);
      const banA = pa[[0, 1, 3, 4][Math.floor(R() * 4)]];
      const banB = pb[[0, 1, 3, 4][Math.floor(R() * 4)]];
      const ta = pa.filter((h) => h !== banA);
      const tb = pb.filter((h) => h !== banB);
      // start readiness: the planted opener O is always the fastest; the others by a fixed order (DEVLOG #51)
      const en = (picks) => Object.fromEntries(picks.map((c) => [c, c === O ? 100 : 50 + codes.indexOf(c)]));
      const z = z1(ta, tb) - z1(tb, ta) + (aFirst ? 0.15 : -0.15);
      const day = `2026-11-${String(1 + Math.floor((g / 6000) * 12)).padStart(2, '0')}`;
      rows.push({ seq: 'x' + g, day, date: `${day}T10:00:${String(g % 60).padStart(2, '0')}Z`, season: g < 1500 ? 'pvp_rta_ss20' : 'pvp_rta_ss21', rule: '', aGrade: 'legend', bGrade: g % 3 ? 'legend' : 'emperor', aFirst, aWin: R() < 1 / (1 + Math.exp(-z)), aNick: 1000 + Math.floor(R() * 150), aWorld: 'world_global', bNick: 2000 + Math.floor(R() * 150), bWorld: 'world_kor', a: { picks: pa, ban: banA, prebans: preA, builds: Object.fromEntries(pa.map((c) => [c, { artifact: g % 4 ? 'art-one' : 'art-two', sets: g % 4 ? ['set_speed', 'set_immune'] : ['set_max_hp', 'set_res'] }])), energy: en(pa) }, b: { picks: pb, ban: banB, prebans: preB, builds: {}, energy: en(pb) } });
    }
    await window.E7RecordsApp._store.addBattles(rows);
    await window.E7RecordsApp.rebuildTop();
    const n = (c) => window.RTAApp.nameOf(c);
    return { codes, A: n(A), B: n(B), C: n(C), D: n(D), E: n(E), P: n(P), O: n(O) };
  });
  const [A, B, C, D, E, , , , P, O] = names.codes;
  console.log('planted:', JSON.stringify({ strong: names.A, pair: [names.B, names.C], counter: `${names.D} beats ${names.E}`, preban: names.P, opener: names.O }));

  // 1) fitted, described
  await p.waitForFunction(() => window.E7RecordsApp.topModel());
  console.log('workers started for the fit:', await p.evaluate(() => window.__workers));
  await p.click('.tab[data-tab=data]');
  console.log('Data tab:', (await p.textContent('#rec-model')).replace(/\s+/g, ' ').slice(0, 300));

  // 2) draft: I am first pick and hold B; they hold a filler. C should come with a model reason naming B.
  await p.click('.tab[data-tab=draft]');
  const filler = names.codes[15];
  const filler2 = names.codes[19];
  await p.evaluate(([B2, f, f2]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: [B2], opp: [f, f2] } }, 'me'), { newMatch: true }), [B, filler, filler2]);
  await p.waitForTimeout(400);
  const reasonsFor = (code) => p.evaluate((c) => {
    const A2 = window.RTAApp;
    const d = A2.store.draft;
    const list = window.RTALogic.suggestPicks(d, A2.cache.heroes, A2.suggestionContext(), 400);
    const i = list.findIndex((x) => x.hero.code === c);
    return i < 0 ? null : { rank: i + 1, reasons: list[i].reasons.filter((r) => r.source === 'top players').map((r) => `${r.text} (${r.value > 0 ? '+' : ''}${r.value})`) };
  }, code);
  console.log('status:', (await p.textContent('#draft-status')).replace(/\s+/g, ' ').trim().slice(0, 70));
  console.log(`${names.C} (pairs with my ${names.B}):`, JSON.stringify(await reasonsFor(C)));
  console.log(`${names.A} (strong):`, JSON.stringify(await reasonsFor(A)));
  console.log('suggestion list shows the model:', /Top-player model/.test(await p.textContent('#suggest-list')));
  console.log('win chance line:', (await p.textContent('#top-model-line')).replace(/\s+/g, ' ').trim());
  // whole-team plans (DEVLOG #52): I hold B, two picks now, two later
  await p.waitForSelector('#team-plans');
  const plans = await p.evaluate(() => [...document.querySelectorAll('#team-plans .plan-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  console.log('team plans:', JSON.stringify(plans, null, 1));
  console.log(`  plan A picks ${names.C} now (pairs with my ${names.B}):`, new RegExp('now[^·]*' + names.C).test(plans[0] || ''), '· two plans:', plans.length === 2, '·', (await p.textContent('#team-plans .why')).replace(/\s+/g, ' ').trim().slice(0, 90));
  await p.click('#team-plans .plan-row button[data-code]');
  await p.waitForTimeout(300);
  console.log('  clicking a planned hero picks it:', await p.evaluate(() => window.RTALogic.draftView(window.RTAApp.store.draft).picks.me.length), 'picks on my side');
  await p.evaluate(([B2, f, f2]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: [B2], opp: [f, f2] } }, 'me'), { newMatch: true }), [B, filler, filler2]);
  await p.waitForTimeout(300);
  // turn order (DEVLOG #51): the planted opener O pulls the first turn to my side
  const oReasons = await reasonsFor(O);
  console.log(`${names.O} (always the fastest):`, JSON.stringify(oReasons && oReasons.reasons.filter((r) => /move first|first turn/.test(r))));
  // their D on the board -> my E gets a counter warning inside the model reason
  await p.evaluate(([B2, D2, f2]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: [B2], opp: [D2, f2] } }, 'me'), { newMatch: true }), [B, D, filler2]);
  await p.waitForTimeout(300);
  console.log(`${names.E} against their ${names.D}:`, JSON.stringify(await reasonsFor(E)));

  // 3) pre-bans
  const pre = await p.evaluate((P2) => {
    const A2 = window.RTAApp;
    const d = window.RTALogic.newDraft('opp');
    const list = window.RTALogic.suggestPrebans(d, A2.cache.heroes, A2.suggestionContext(), 40);
    const i = list.findIndex((x) => x.hero.code === P2);
    return i < 0 ? null : { rank: i + 1, reasons: list[i].reasons.filter((r) => r.source === 'top players').map((r) => r.text) };
  }, P);
  console.log(`pre-ban idea ${names.P}:`, JSON.stringify(pre));

  // 4) final ban: 5 v 5, their third pick is A (strong, but it cannot be banned); their D beats my E
  const mine = [names.codes[11], names.codes[12], names.codes[13], names.codes[14], E];
  const theirs = [D, names.codes[16], A, names.codes[17], names.codes[18]];
  await p.evaluate(([m, t]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: m, opp: t } }, 'me'), { newMatch: true }), [mine, theirs]);
  await p.waitForTimeout(400);
  console.log('status:', (await p.textContent('#draft-status')).replace(/\s+/g, ' ').trim().slice(0, 70));
  const ban = await p.evaluate(() => {
    const A2 = window.RTAApp;
    return window.RTALogic.suggestPostban(A2.store.draft, A2.cache.heroes, A2.suggestionContext(), 'me').map((x) => `${x.hero.name}: ${x.reasons.filter((r) => r.source === 'top players' || r.source === 'game rule').map((r) => r.text).join(' | ')}`);
  });
  console.log('ban ranking:', JSON.stringify(ban, null, 1));
  console.log('win chance line:', (await p.textContent('#top-model-line')).replace(/\s+/g, ' ').trim());
  // 4b) the ban forecast (DEVLOG #127): which of MY five they will likely ban. The made-up games ban at random, so the
  //     fitted chances stay near an even split; this opponent's own record and my matches are their own columns.
  {
    await p.waitForFunction(() => window.E7RecordsApp.banFit && window.E7RecordsApp.banFit(), null, { timeout: 20000 }).catch(() => {});
    const fit = await p.evaluate(() => window.E7RecordsApp.banFit());
    console.log('ban forecast fit:', fit ? `${fit.n} bans · weights ${fit.beta.toFixed(2)} / ${fit.gamma.toFixed(2)} · top guess right ${Math.round(fit.top1 * 100)}% (even ${Math.round(fit.top1Base * 100)}%)` : 'none');
    const table = () => p.evaluate(() => {
      const el = document.querySelector('#ban-forecast');
      if (!el) return null;
      return {
        head: [...el.querySelectorAll('thead th')].map((t) => t.textContent.trim()),
        rows: [...el.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')),
        lines: [...el.querySelectorAll('.banfc-line')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
      };
    });
    const t1 = await table();
    console.log('ban forecast:', JSON.stringify(t1 && t1.head));
    for (const r of (t1 && t1.rows) || []) console.log('  ', r);
    for (const l of (t1 && t1.lines) || []) console.log('  ', l);
    const sum = await p.evaluate(() => { const f = window.RTAApp.banForecast(); return f && f.rows.reduce((s, r) => s + (r.model && r.model.p || 0), 0); });
    console.log('  chances add up to 1:', Math.abs(sum - 1) < 1e-6, '· third pick shown as safe:', ((t1 && t1.rows) || []).some((r) => /cannot be banned/.test(r)));
    // a looked-up opponent (made-up name; their games are some of the stored ones) who bans my E whenever it shows up,
    // and three of my own matches where E was banned
    const myTeam = [names.codes[11], names.codes[12], names.codes[13], names.codes[14], E];
    await p.evaluate(async ([E2, team]) => {
      let k = 0;
      const rows = (await window.E7RecordsApp.topGames()).slice(0, 40).map((r) => {
        if (k >= 6 || r.a.picks.includes(E2) || r.b.picks.includes(E2)) return r;
        k++;
        return { ...r, b: { ...r.b, picks: [...r.b.picks.slice(0, 4), E2], ban: E2 } };
      });
      const entry = { name: 'Opponent7', world: 'world_global', nickNo: 1, grade: 'legend', summary: window.E7Records.summary(rows), bans: window.E7BanForecast.banHabits(rows), at: new Date().toISOString() };
      localStorage.setItem('e7-records-players', JSON.stringify({ opponent7: entry }));
      const A = window.RTAApp;
      for (let i = 0; i < 3; i++) A.store.matches.push({ id: 'bf' + i, source: 'manual', date: `2026-11-1${i}T10:00:00Z`, result: 'loss', opponent: 'Opponent7', firstPick: 'me', myPrebans: [], oppPrebans: [], myPicks: team, oppPicks: [], theyBanned: E2, teamsFrom: 'draft', notes: '' });
      A.save();
      A.rederive();
      A.store.draft.opponent = 'Opponent7';
      A.save();
      A.renderDraft();
    }, [E, myTeam]);
    await p.waitForTimeout(300);
    const t2 = await table();
    console.log('with the opponent\'s record and my matches:', JSON.stringify(t2 && t2.head));
    for (const r of (t2 && t2.rows) || []) console.log('  ', r);
    for (const l of (t2 && t2.lines) || []) console.log('  ', l);
    const opp = (await p.textContent('#records-opp')).replace(/\s+/g, ' ');
    console.log('opponent panel, per hero:', (opp.match(/Their win rate with:[^]*?(?=Against|$)/) || ['(none)'])[0].trim().slice(0, 200));
    console.log('  against my heroes:', (opp.match(/Against your heroes:[^↻]*/) || ['(none)'])[0].trim().slice(0, 220));
    // Players tab: the looked-up player's official record under my own notes on them
    await p.click('.tab[data-tab=players]');
    await p.click('#pl-rows tr[data-name="opponent7"]');
    console.log('  Players tab, their record:', (((await p.textContent('#pl-detail .pl-record').catch(() => '(none)')) || '').replace(/\s+/g, ' ').match(/Their win rate with: [^,]*|\(none\)/) || ['(missing)'])[0]);
    await p.click('.tab[data-tab=draft]');
    // the overlay's ban card carries the forecast (step: my ban)
    const ovl = await p.evaluate(() => { const f = window.RTAApp.banForecast(); return f && f.kind ? `They may ban your ${f.rows.slice(0, 2).map((r) => window.RTAApp.nameOf(r.code)).join(' · ')}` : null; });
    console.log('  overlay line starts:', ovl);
    // their ban entered -> the forecast goes away
    await p.evaluate(([m, t]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: m, opp: t }, postbans: { me: [t[4]], opp: [m[0]] } }, 'me')), [mine, theirs]);
    await p.waitForTimeout(300);
    console.log('  after their ban: forecast hidden:', await p.evaluate(() => !document.querySelector('#ban-forecast')));
    await p.evaluate(([m, t]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: m, opp: t } }, 'me')), [mine, theirs]);
    await p.evaluate(() => {
      const A = window.RTAApp;
      A.store.matches = A.store.matches.filter((m) => !String(m.id).startsWith('bf'));
      A.store.draft.opponent = '';
      localStorage.removeItem('e7-records-players');
      A.save();
      A.rederive();
    });
  }

  // 6) the statistics tab (DEVLOG #47): tiles, the hero table (sortable, searchable), a hero's details, the lists
  await p.click('.tab[data-tab=top]');
  await p.waitForSelector('#top-stats .ts-table tbody tr');
  await p.waitForTimeout(1200); // builds are read from the stored games
  const tile = (i) => p.evaluate((k) => { const t = document.querySelectorAll('#top-stats .ts-tile')[k]; return `${t.children[0].textContent}: ${t.children[1].textContent}`; }, i);
  console.log('statistics tiles:', [await tile(0), await tile(1), await tile(2), await tile(3)].join(' · '));
  const firstRows = () => p.evaluate(() => [...document.querySelectorAll('#top-stats .ts-table tbody tr')].slice(0, 3).map((tr) => tr.children[0].textContent.trim()));
  console.log('table, most picked first:', JSON.stringify(await firstRows()), '· rows', await p.locator('#top-stats .ts-table tbody tr').count());
  await p.click('#top-stats th[data-sort=pp]');
  console.log(`sorted by strength (planted strong hero ${names.A}):`, JSON.stringify(await firstRows()));
  await p.click('#top-stats th[data-sort=prebanSecond]');
  console.log(`sorted by pre-bans of second-pick players (planted ${names.P}):`, JSON.stringify((await firstRows())[0]));
  await p.fill('#ts-q', names.C.slice(0, 5));
  await p.waitForTimeout(200);
  console.log(`search "${names.C.slice(0, 5)}":`, JSON.stringify(await firstRows()), '· the box keeps the focus:', await p.evaluate(() => document.activeElement.id === 'ts-q'));
  await p.fill('#ts-q', '');
  await p.click(`#top-stats .ts-table tr[data-ts="${C}"]`);
  await p.waitForSelector('#ts-detail');
  const det = (await p.textContent('#ts-detail')).replace(/\s+/g, ' ');
  console.log('details:', det.slice(0, 150));
  console.log(`  best with names ${names.B}:`, new RegExp('Best with\\s*' + names.B.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(det), '· pick order shown:', /3rd pick \(cannot be banned\)/.test(det), '· builds:', (det.match(/How top players build it(.{0,90})/) || ['', 'missing'])[1].trim());
  console.log('  the app\'s own hero card did not open:', await p.evaluate(() => !document.querySelector('dialog[open]')));
  const lists = await p.evaluate(() => [...document.querySelectorAll('#top-stats .ts-lists .card')].map((c) => `${c.querySelector('h4').childNodes[0].textContent.trim()}: ${(c.querySelector('.ts-row') || { textContent: '—' }).textContent.replace(/\s+/g, ' ').trim()}`));
  console.log('lists (first line of each):', JSON.stringify(lists, null, 1));
  await p.click('#ts-close');
  console.log('turn lists:', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('#top-stats .ts-lists.two .card')].filter((c) => /Moves first|Needs the first turn/.test(c.querySelector('h4').textContent)).map((c) => `${c.querySelector('h4').childNodes[0].textContent.trim()}: ${(c.querySelector('.ts-row') || { textContent: '—' }).textContent.replace(/\s+/g, ' ').trim()}`))));
  console.log('model check tile:', (await p.evaluate(() => document.querySelectorAll('#top-stats .ts-tile')[3].textContent.replace(/\s+/g, ' ').trim())));
  // my own numbers and the weekly trend (DEVLOG #49)
  await p.evaluate((C2) => {
    const A2 = window.RTAApp;
    const codes = A2.cache.heroes.slice(20, 30).map((h) => h.code);
    for (let i = 0; i < 6; i++) A2.store.matches.push({ id: 'me' + i, source: 'manual', date: `2026-11-0${i + 1}T10:00:00Z`, result: i < 4 ? 'win' : 'loss', opponent: 'X', firstPick: 'me', myPrebans: [], oppPrebans: [], myPicks: [C2, ...codes.slice(0, 4)], oppPicks: codes.slice(5, 10), notes: '' });
    A2.save();
    window.E7TopStatsUI.render();
  }, C);
  await p.click('#top-stats th[data-sort=myGames]');
  console.log('sorted by my own matches:', JSON.stringify(await p.evaluate(() => { const tr = document.querySelector('#top-stats .ts-table tbody tr'); return [tr.children[0].textContent.trim(), tr.lastElementChild.textContent.trim()]; })));
  await p.click(`#top-stats .ts-table tr[data-ts="${C}"]`);
  await p.waitForSelector('#ts-detail');
  console.log('details, "You":', ((await p.textContent('#ts-detail')).replace(/\s+/g, ' ').match(/You\s*Your matches.{0,150}/) || ['missing'])[0]);
  await p.click('#ts-close');
  const mv = await p.evaluate(() => [...document.querySelectorAll('#top-stats .ts-lists.two')][0].textContent.replace(/\s+/g, ' ').trim());
  console.log('trend lists:', mv.slice(0, 200));
  console.log('trend column filled:', await p.evaluate(() => [...document.querySelectorAll('#top-stats .ts-table tbody tr')].filter((tr) => !/—/.test(tr.children[2].textContent)).length), 'rows');
  // seasons (DEVLOG #48): what the numbers are from, and one season alone
  console.log('season line:', (await p.textContent('#top-stats .ts-season')).replace(/\s+/g, ' ').trim().slice(0, 330));
  await p.selectOption('#ts-season', 'pvp_rta_ss20');
  await p.waitForFunction(() => /Only games of/.test((document.querySelector('#top-stats .ts-season') || { textContent: '' }).textContent), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  console.log('Summer 2026 only:', await tile(0), '·', (await p.textContent('#top-stats .ts-season .hint')).replace(/\s+/g, ' ').trim());
  await p.selectOption('#ts-season', '');
  await p.waitForSelector('#top-stats .ts-table tbody tr');
  console.log('back to the newest:', await tile(0));
  // by draft position, element / class filters (#129): first-pick players open with O half the time, then take B
  {
    const atRows = () => p.evaluate(() => [...document.querySelectorAll('#ts-at .ts-at-list .ts-row')].slice(0, 3).map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
    const atN = () => p.evaluate(() => document.querySelector('#ts-at-n').textContent.replace(/\s+/g, ' ').trim());
    console.log('by draft position, pick 1:', JSON.stringify(await atRows()), '·', await atN(), `· planted opener ${names.O} first:`, (await atRows())[0].startsWith(names.O));
    console.log('  positions offered:', JSON.stringify(await p.$$eval('#ts-at-pick option', (os) => [os[0], os[1], os[5], os[9]].map((o) => o.textContent))), '· "after" hidden at pick 1:', !(await p.$('#ts-at-after')));
    await p.selectOption('#ts-at-pick', '4');
    await p.selectOption('#ts-at-after', `own:${O}`);
    console.log(`  pick 4 after my own ${names.O}:`, JSON.stringify(await atRows()), '·', await atN(), `· ${names.B} first:`, (await atRows())[0].startsWith(names.B));
    await p.selectOption('#ts-at-pick', '2');
    await p.selectOption('#ts-at-after', `opp:${O}`);
    console.log(`  pick 2 after their ${names.O}:`, await atN(), '· rows', await p.locator('#ts-at .ts-at-list .ts-row').count());
    await p.click(`#ts-at .ts-at-list [data-ts]`);
    console.log('  a hero there opens its details:', !!(await p.$('#ts-detail')));
    await p.click('#ts-close');
    const kind = await p.evaluate((c) => { const h = window.RTAApp.cache.byCode.get(c); return { element: h.element, role: h.role }; }, B);
    await p.selectOption('#ts-at-pick', '4');
    await p.selectOption('#ts-at-after', `own:${O}`);
    await p.selectOption('#ts-el', kind.element);
    const kindsOk = () => p.evaluate(([el, role]) => {
      const of = (c) => window.RTAApp.cache.byCode.get(c);
      const ok = (c) => (!el || of(c).element === el) && (!role || of(c).role === role);
      const t = [...document.querySelectorAll('#top-stats .ts-table tbody tr[data-ts]')].map((r) => r.dataset.ts);
      const a = [...document.querySelectorAll('#ts-at .ts-at-list .ts-row [data-ts]')].map((x) => x.dataset.ts);
      return { table: t.length, tableOk: t.every(ok), at: a.length, atOk: a.every(ok) };
    }, [kind.element, '']);
    console.log(`  element ${kind.element}:`, JSON.stringify(await kindsOk()), '·', await atN(), `· ${names.B} still first:`, (await atRows())[0].startsWith(names.B));
    await p.selectOption('#ts-role', kind.role);
    const both = await p.evaluate(([el, role]) => {
      const of = (c) => window.RTAApp.cache.byCode.get(c);
      const t = [...document.querySelectorAll('#top-stats .ts-table tbody tr[data-ts]')].map((r) => r.dataset.ts);
      return { table: t.length, ok: t.every((c) => of(c).element === el && of(c).role === role) };
    }, [kind.element, kind.role]);
    console.log(`  + class ${kind.role}:`, JSON.stringify(both), '· heroes line:', await p.evaluate(() => document.querySelector('#ts-q').parentElement.querySelector(':scope > .hint').textContent.trim()));
    await p.selectOption('#ts-el', '');
    await p.selectOption('#ts-role', '');
    console.log('  filters off again: table rows', await p.locator('#top-stats .ts-table tbody tr').count());
  }

  // 5) restart: the stored model, no second fit; source off -> no model reasons
  await p.reload();
  await p.waitForFunction(() => window.E7RecordsApp && window.E7RecordsApp.topModel(), null, { timeout: 20000 });
  console.log('after a restart: model ready, workers started:', await p.evaluate(() => window.__workers));
  await p.evaluate(([B2, f, f2]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: [B2], opp: [f, f2] } }, 'me'), { newMatch: true }), [B, filler, filler2]);
  await p.click('.tab[data-tab=data]');
  await p.uncheck('#use-top-players');
  await p.click('.tab[data-tab=draft]');
  await p.waitForTimeout(300);
  console.log('source switched off -> model reasons:', JSON.stringify((await reasonsFor(C)) || 'none'), '· line hidden:', await p.evaluate(() => document.querySelector('#top-model-line').classList.contains('hidden')));
  // 7) the after-match review (DEVLOG #116): I hold B and leave its partner C and the strong A on the table; their D
  //    beats my E; I ban a filler. Recorded as a loss: the short review appears, History → Review shows the whole
  {
    const myTeam = [B, names.codes[11], names.codes[12], names.codes[13], E];
    const their = [names.codes[16], names.codes[17], D, names.codes[18], names.codes[19]];
    await p.evaluate(([m, t]) => window.RTAApp.replaceDraft(window.RTALogic.boardToDraft({ prebans: { me: [], opp: [] }, picks: { me: m, opp: t }, postbans: { me: [t[4]], opp: [m[1]] } }, 'me'), { newMatch: true }), [myTeam, their]);
    await p.waitForSelector('#result-box:not(.hidden)', { timeout: 10000 }).catch(() => {});
    await p.click('#record-loss');
    await p.waitForSelector('#last-review:not(.hidden)', { timeout: 10000 }).catch(() => {});
    console.log('review right after the match:', JSON.stringify(await p.$$eval('#last-review li', (els) => els.map((e) => e.textContent))));
    await p.click('#last-review-open');
    const rv = await p.evaluate(() => ({
      title: document.querySelector('#review-title').textContent.replace(/\d+\/\d+\/\d+/, '<date>'),
      cards: [...document.querySelectorAll('#review-body .card')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
      picks: [...document.querySelectorAll('#review-body .rv-table tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')),
      ban: [...document.querySelectorAll('#review-body .review > div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /^(Your|Their) ban/.test(t)),
    }));
    console.log('review window:', rv.title, '·', rv.cards.join(' · '));
    for (const row of rv.picks) console.log('  pick', row.slice(0, 170));
    console.log('  ', rv.ban.join(' · '));
    const better = rv.picks.join(' ');
    console.log('  the partner or the strong hero offered as better:', better.includes(names.C) || better.includes(names.A), '· my last pick was picked into', names.D + ':', rv.picks[4].includes('Picked into ' + names.D));
    await p.click('#review-close');
    await p.click('.tab[data-tab=history]');
    await p.click('#hist-list [data-review]');
    console.log('History → Review opens it:', await p.evaluate(() => document.querySelector('#review-dialog').open && document.querySelectorAll('#review-body .rv-table tbody tr').length));
    await p.click('#review-close');
    // 8) the reviews added up (DEVLOG #118): the same draft recorded twice more -> what keeps happening is listed
    await p.evaluate(() => {
      const A = window.RTAApp;
      const last = A.store.matches.slice().sort((x, y) => Date.parse(y.date) - Date.parse(x.date))[0]; // the match of step 7
      for (let i = 0; i < 2; i++) A.store.matches.push({ ...last, id: last.id + '-again' + i });
      A.save();
      A.rederive();
    });
    await p.click('.tab[data-tab=draft]');
    await p.click('.tab[data-tab=history]');
    const sum = await p.evaluate(() => ({
      shown: !document.querySelector('#hist-review').classList.contains('hidden'),
      lines: [...document.querySelectorAll('#hist-review > ul li')].map((l) => l.textContent),
      cards: [...document.querySelectorAll('#hist-review .rs-cards .card')].map((c) => c.textContent.replace(/\s+/g, ' ').trim().slice(0, 150)),
    }));
    console.log('drafts added up shown:', sum.shown, JSON.stringify(sum.lines));
    for (const c of sum.cards) console.log('  ', c);
    await p.selectOption('#hist-review-span', 'all');
    console.log('  all matches:', await p.$eval('#hist-review > ul li', (l) => l.textContent));
  }
  // 9) draft practice (DEVLOG #123): a top player's stored draft, replayed pick by pick
  {
    await p.click('.tab[data-tab=history]');
    await p.click('#practice-top');
    await p.waitForSelector('#practice-dialog[open]', { timeout: 15000 });
    console.log('practice opens:', (await p.textContent('#practice-title')).replace(/(first|second) pick/, '<seat> pick'));
    let pts = 0;
    for (let i = 0; i < 5; i++) {
      if (i === 0) { await p.click('#practice-go'); console.log('  an empty guess:', await p.textContent('#practice-err')); }
      // guess what the player really took on the first two picks, "Show me" after that
      if (i < 2) {
        const actual = await p.evaluate((k) => { const d = window.RTAApp.practiceState().d; return window.RTAApp.nameOf(window.E7Practice.board(d, k).actual); }, i);
        await p.fill('#practice-guess', actual);
        await p.press('#practice-guess', 'Enter');
        pts += 2;
      } else await p.click('#practice-skip');
      if (i === 0) console.log('  after a right guess:', (await p.textContent('#practice-body p')).replace(/\s+/g, ' ').includes("the player's own choice"), '· model\'s three shown:', await p.locator('#practice-body .hint .hchip').count());
      await p.click('#practice-next');
    }
    await p.click('#practice-ban [data-ban]');
    const end = (await p.textContent('#practice-body')).replace(/\s+/g, ' ');
    const score = Number((await p.textContent('#practice-score')).match(/Score (\d+)/)[1]);
    console.log('  the end: score counted', score >= pts && score <= pts + 2, '· result told:', /The player (won|lost) this match/.test(end), '· another draft offered:', await p.locator('#practice-again').count());
    await p.click('#practice-close');
    await p.click('#practice-mine');
    await p.waitForSelector('#practice-dialog[open]', { timeout: 15000 });
    console.log('  one of my own drafts:', (await p.textContent('#practice-title')).includes('your own'));
    await p.click('#practice-close');
  }
  console.log('errors:', errs);
  await b.close();
})();
