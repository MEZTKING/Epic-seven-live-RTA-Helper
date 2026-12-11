/*
 * Gear page, "Set tiers" tab (DEVLOG #132): make and edit set tier lists by hand (js/settiers.js), switch them on / off,
 * choose how much each counts, and look up a hero's sets or a set's heroes. Every change is saved at once and the Gear
 * Sorter judges the items again (window.GearApp.refresh).
 */
(function () {
  'use strict';
  const T = window.E7SetTiers;
  const A = window.GearApp;
  const G = window.RTAGear;
  const R = window.RTARoster;
  const $ = (q) => document.querySelector(q);
  if (!T || !A || !G || !$('#st-card')) return;
  const esc = A.esc;
  const HEROES = (window.RTASources && (window.RTASources.allHeroes || window.RTASources.officialSnapshot.heroes)) || [];
  const codeOfName = (q) => {
    const h = q && HEROES.find((x) => R.normName(x.name) === R.normName(q));
    return h ? h.code : null;
  };
  const SETS = Object.entries(G.SETS); // [key, [name, pieces]]
  const setName = (k) => A.setLabel(k);
  let st = T.load();
  const open = new Set(); // lists shown opened

  function commit() {
    T.save(st);
    render();
    A.refresh();
  }
  const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const setOpts = (cur) => SETS.map(([k, [n, p]]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(n)} (${p})</option>`).join('');
  const mine = () => {
    const gs = A.gs;
    return { gearing: new Set(gs.priority || []), worn: new Set((gs.items || []).map((i) => i.equipped).filter(Boolean)) };
  };
  const heroChip = (l, r, c, m) => `<span class="st-hero${m.gearing.has(c) ? ' gearing' : m.worn.has(c) ? ' owned' : ''}" title="${m.gearing.has(c) ? 'You are gearing this hero' : m.worn.has(c) ? 'Has gear in your gear.txt' : 'Not in your gear'}">${A.portrait(c)} ${esc(A.nameOf(c))}<button class="st-x" data-st-unhero="${esc(l.id)}|${esc(r.id)}|${esc(c)}" title="Take off this row">×</button></span>`;

  function listHtml(l) {
    const m = mine();
    const n = l.rows.reduce((a, r) => a + r.heroes.length, 0);
    const head = `<div class="st-head"><label class="inline"><input type="checkbox" data-st-on="${esc(l.id)}"${l.on ? ' checked' : ''} /> <b>${esc(l.name)}</b></label> <span class="src notes">${esc(l.name)}</span>
      <span class="hint">${l.rows.length} row${l.rows.length === 1 ? '' : 's'}, ${n} hero${n === 1 ? '' : 'es'}${l.changed ? ` · changed ${new Date(l.changed).toLocaleDateString()}` : ''}</span>
      ${l.url ? `<a class="hint" href="${esc(l.url)}" target="_blank" rel="noopener">link</a>` : ''}
      <span class="spacer"></span><label class="inline hint">Counts <select data-st-trust="${esc(l.id)}">${opts(T.TRUST, String(l.trust))}</select></label>
      <button class="btn" data-st-open="${esc(l.id)}">${open.has(l.id) ? 'Close' : 'Edit'}</button></div>`;
    if (!open.has(l.id)) {
      const sum = l.rows.map((r) => `<div class="st-sum"><b>${esc(setName(r.set))}</b> ${esc(T.GRADES[r.grade])}${r.use === 'any' ? '' : ' · ' + esc(T.USES[r.use])}: ${r.heroes.map((c) => A.portrait(c)).join('') || '<span class="hint">no heroes yet</span>'}</div>`).join('');
      return `<div class="st-list${l.on ? '' : ' off'}" data-st-list="${esc(l.id)}">${head}${sum || '<p class="hint">Empty: press Edit to add rows.</p>'}</div>`;
    }
    const rows = l.rows
      .map(
        (r) => `<div class="st-row" data-st-row="${esc(l.id)}|${esc(r.id)}">
        <div class="st-row-k"><select data-st-f="set">${setOpts(r.set)}</select><select data-st-f="use">${opts(T.USES, r.use)}</select><select data-st-f="grade">${opts(T.GRADES, r.grade)}</select><button class="btn danger st-del" data-st-delrow title="Delete this row">Delete row</button></div>
        <div class="st-heroes">${r.heroes.map((c) => heroChip(l, r, c, m)).join('')}
          <span class="st-add"><input list="gs-allheroes" placeholder="Add a hero" autocomplete="off" data-st-hero /><button class="btn" data-st-addhero>Add</button></span></div>
      </div>`,
      )
      .join('');
    return `<div class="st-list open${l.on ? '' : ' off'}" data-st-list="${esc(l.id)}">${head}${rows}
      <div class="btn-row"><button class="btn" data-st-addrow="${esc(l.id)}">Add a row</button><span class="spacer"></span><button class="btn" data-st-rename="${esc(l.id)}">Rename / link</button><button class="btn danger" data-st-dellist="${esc(l.id)}">Delete list</button></div></div>`;
  }

  function render() {
    for (const b of document.querySelectorAll('[data-st-use]')) b.checked = st.uses[b.dataset.stUse] !== false;
    $('#st-lists').innerHTML = st.lists.map(listHtml).join('') || '<p class="hint">No lists yet. Press <b>New tier list</b>, give it the name of where it comes from (e.g. "Wulf video, Dec 2026"), then add a row per set and the heroes in it.</p>';
    lookup();
  }

  function lookup() {
    const out = $('#st-q-out');
    const code = codeOfName($('#st-q-hero').value.trim());
    const set = $('#st-q-set').value;
    const m = mine();
    let html = '';
    if (code) {
      const l = T.forHero(st, code);
      html += `<div class="st-q"><b>${A.portrait(code)} ${esc(A.nameOf(code))}</b>: ${l.map((x) => `<span class="st-tag g-${x.grade}">${esc(setName(x.set))} · ${esc(T.GRADES[x.grade])}${x.use === 'any' ? '' : ' · ' + esc(T.USES[x.use])} <span class="src notes">${esc(x.source)}</span></span>`).join(' ') || '<span class="hint">not on any list that is on</span>'}</div>`;
    }
    if (set) {
      const l = T.forSet(st, set);
      const by = new Map();
      for (const x of l) if (!by.has(x.code)) by.set(x.code, x);
      const sorted = [...by.values()].sort((a, b) => (m.gearing.has(b.code) - m.gearing.has(a.code)) || (m.worn.has(b.code) - m.worn.has(a.code)) || b.bonus - a.bonus);
      html += `<div class="st-q"><b>${esc(setName(set))}</b> is rated for: ${sorted.map((x) => `<span class="st-tag g-${x.grade}${m.gearing.has(x.code) ? ' gearing' : ''}">${A.portrait(x.code)} ${esc(A.nameOf(x.code))} · ${esc(T.GRADES[x.grade])}${x.use === 'any' ? '' : ' · ' + esc(T.USES[x.use])} <span class="src notes">${esc(x.source)}</span></span>`).join(' ') || '<span class="hint">no hero on the lists that are on</span>'}
        ${sorted.length ? '<div class="hint">Heroes you are gearing first (outlined). Keep the good pieces of this set for them; spare pieces nobody here needs can go.</div>' : ''}</div>`;
    }
    out.innerHTML = html;
  }
  $('#st-q-set').innerHTML += SETS.map(([k, [n]]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
  $('#st-q-hero').addEventListener('input', lookup);
  $('#st-q-set').addEventListener('change', lookup);

  $('#st-new').addEventListener('click', async () => {
    const f = await window.E7Ask.form('New set tier list', [
      { name: 'name', label: 'Where it comes from (shown on every reason)', placeholder: 'e.g. Wulf video, Dec 2026 / my picks', required: true },
      { name: 'url', label: 'Link (optional)', placeholder: 'https://…' },
    ]);
    if (!f || !String(f.name || '').trim()) return;
    const l = T.addList(st, { name: f.name, url: f.url });
    T.addRow(st, l.id, { set: 'SpeedSet', use: 'rta', grade: 'good' });
    open.add(l.id);
    commit();
  });

  const card = $('#st-card');
  card.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.stUse) {
      st.uses[t.dataset.stUse] = t.checked;
      return commit();
    }
    if (t.dataset.stOn) {
      const l = T.listOf(st, t.dataset.stOn);
      if (l) l.on = t.checked;
      return commit();
    }
    if (t.dataset.stTrust) {
      const l = T.listOf(st, t.dataset.stTrust);
      if (l) l.trust = Number(t.value);
      return commit();
    }
    if (t.dataset.stF) {
      const [lid, rid] = t.closest('[data-st-row]').dataset.stRow.split('|');
      T.setRow(st, lid, rid, { [t.dataset.stF]: t.value });
      return commit();
    }
  });
  async function addHeroFrom(row) {
    const inp = row.querySelector('[data-st-hero]');
    const code = codeOfName(inp.value.trim());
    if (!code) {
      inp.classList.add('bad');
      inp.title = 'Pick a hero from the list';
      return;
    }
    const [lid, rid] = row.dataset.stRow.split('|');
    T.addHero(st, lid, rid, code);
    commit();
    const again = document.querySelector(`[data-st-row="${lid}|${rid}"] [data-st-hero]`);
    if (again) again.focus(); // add the next hero straight away
  }
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && 'stHero' in e.target.dataset) addHeroFrom(e.target.closest('[data-st-row]'));
  });
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.stOpen) {
      open.has(d.stOpen) ? open.delete(d.stOpen) : open.add(d.stOpen);
      return render();
    }
    if (d.stAddrow) {
      T.addRow(st, d.stAddrow, { set: 'SpeedSet', use: 'rta', grade: 'good' });
      return commit();
    }
    if ('stAddhero' in d) return addHeroFrom(b.closest('[data-st-row]'));
    if (d.stUnhero) {
      const [lid, rid, c] = d.stUnhero.split('|');
      T.removeHero(st, lid, rid, c);
      return commit();
    }
    if ('stDelrow' in d) {
      const [lid, rid] = b.closest('[data-st-row]').dataset.stRow.split('|');
      T.removeRow(st, lid, rid);
      return commit();
    }
    if (d.stRename) {
      const l = T.listOf(st, d.stRename);
      const f = l && (await window.E7Ask.form('Tier list', [{ name: 'name', label: 'Name', value: l.name }, { name: 'url', label: 'Link (optional)', value: l.url }]));
      if (!f) return;
      if (String(f.name || '').trim()) l.name = String(f.name).trim().slice(0, 80);
      l.url = String(f.url || '').trim().slice(0, 400);
      return commit();
    }
    if (d.stDellist) {
      const l = T.listOf(st, d.stDellist);
      const ok = l && (await window.E7Ask(`Type DELETE to delete "${l.name}" (${l.rows.length} rows)`, ''));
      if (!ok || ok.trim().toUpperCase() !== 'DELETE') return;
      T.removeList(st, l.id);
      return commit();
    }
  });
  // another window (or My devices sync) changed the lists
  addEventListener('storage', (e) => {
    if (e.key !== T.KEY) return;
    st = T.load();
    render();
    A.refresh();
  });
  render();
})();
