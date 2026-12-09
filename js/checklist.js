/*
 * The home page's set-up checklist (DEVLOG #122). Pure (Node + browser). Browser: window.E7Checklist.
 * Several features show nothing until something is set up once (the game window, gear.txt, the top players' games,
 * the guild). This says what is done and what is missing, each with what it switches on and where to do it.
 *
 *   build(read, { desktop, capture }) -> { items: [{ id, done, title, why, href, where, optional }], done, total, missing }
 *     read(key)  -> the parsed value of a storage key (or null)
 *     desktop    -> running in the desktop app (the web page only has Guild War)
 *     capture    -> E7Desktop.capture(): { chosen, mode, name } (desktop)
 *   `missing` counts the steps that are not optional.
 */
(function (root) {
  'use strict';
  const len = (x) => (Array.isArray(x) ? x.length : 0);

  function build(read, { desktop = true, capture = null } = {}) {
    const rta = read('rta-helper-v2') || {};
    const gear = read('rta-gear-v1') || {};
    const rec = read('e7-records') || {};
    const conn = read('e7-guild-conn') || {};
    const items = [];
    const add = (id, done, title, why, href, where, optional = false) => items.push({ id, done: !!done, title, why, href, where, optional });
    if (desktop) {
      add('window', capture && capture.chosen && capture.mode === 'window', 'Pick the game window',
        'The app reads the game and draws the overlay on it. Without it nothing is read by itself.', 'live.html', 'Menu: Game window → Pick the game window');
      add('gear', len(gear.items) > 0 || !!(rta.fribbels && len(rta.fribbels.heroes)), 'Import your gear.txt',
        'Your heroes, their speeds and gear: suggestions only offer heroes you own, and the Gear page needs it.', 'gear.html', 'Gear → Import & rules');
      add('top', rec.top && rec.top.games > 0, 'Get the top players\' games',
        'The win-rate model behind the pick and ban advice, the after-match review and Guild War team suggestions.', 'rta.html#top', 'RTA → Top players');
      add('me', !!rec.me, 'Find your own account in the official records',
        'Your matches are imported by themselves and opponents are looked up before the draft.', 'rta.html#data', 'RTA → Data → Official match records', true);
    }
    add('guild', !!conn.guildCode, 'Create or join your guild', 'Guild War: enemy defenses, the war plan and the reports.', 'guild.html', 'Guild War → Setup');
    add('share', !!(conn.guildCode && conn.config), 'Switch on sharing with your guild',
      'Guildmates see the same war live. Without it the war is kept on this PC only.', 'guild.html', 'Guild War → Setup', true);
    add('name', !!(conn.guildCode && conn.myName), 'Set your name in the guild', 'Your attacks and your defense are logged under your name.', 'guild.html', 'Guild War → Setup');
    const need = items.filter((i) => !i.optional);
    return { items, done: items.filter((i) => i.done).length, total: items.length, missing: need.filter((i) => !i.done).length };
  }

  const api = { build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.E7Checklist = api;
})(typeof self !== 'undefined' ? self : this);
