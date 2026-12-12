# Tier-list face matching: working notes (branch wip-fable-face-matching)

Scripts in `wip-notes/exp/` (scratch quality; `dump.js` writes raw pixels of every template and fixture icon to a
folder, the others read that folder as `./x/` next to them; `diag.js` is the caller's diagnostic).

## Findings so far
1. **Why scores were low (0.74-0.93) for the SAME artwork**: js/faces.js compares at fixed places (7 % steps), with the
   game's ring offset (+2,+4 px) and a mask that drops the badge / star areas. Tier-list icons are the plain picture.
   Comparing the whole circle (radius 0.9) at 32x32 and sliding / zooming every candidate until it fits best (hill
   climb) gives 0.95-0.99 for the same artwork; the best OTHER hero stays under 0.90 (Vildred vs Arbiter Vildred
   0.897, Pavel vs Festive Eda 0.878, Verdant vs Serene Purity Adin 0.866). -> js/facefine.js
2. **Two icons are a third artwork**: Chloe (New Set Users r7#3) and Silver Blade Aramintha (New Sets r3#12) match
   neither the game icon nor the official one (best 0.80 / 0.81 after an exhaustive search of place and size).
   They ARE epic7db.com's hero icons (`https://epic7db.com/images/heroes/<slug>.webp`, 112x112): 0.985 and 0.976.
   The video's tier list was made from epic7db's icons. That site sends no CORS header, so a page cannot read the
   pixels; the desktop app could fetch them in the main process.
   SBA on epic7db is the official icon mirrored (mirrored official: 0.88-0.90, Jena 0.81); Chloe is a wider cut.

## What was built (final)
- `js/facefine.js` (`E7FaceFine`, pure + small browser part): whole-circle 32x32 templates ('full' r<0.9, 'core' r<0.6,
  plus 16x16 coarse copies); `match(patch, templates, { group })` = coarse pass over every template (175 places /
  sizes) -> 16 best -> hill climb on place and size; `isSure` = score >= 0.93 and lead >= 0.05 to the next HERO.
- `js/vision/icons.js`: `E7Icons.loadFine() / fine()` (game 392 + skins 67 + official 367 + bundled epic7db 26),
  cached in IndexedDB 'e7-templates' key 'fine'. Additive: load / base / all / loadOfficial untouched.
- `js/sources/epic7db-icons.js` (made by `tools/make-epic7db-icons.js`): the 26 epic7db.com icons that match their
  hero's other icons under 0.97 (32x32 RGB, 107 KB). 361 others are the same picture; 4 newest heroes are not on the site.
- `js/settiers-app.js`: the picture reader uses the fine matcher only (story copies grouped with `playable`).
- Tests: `tests/facefine.test.js` (10), `tests/e2e/gear-tierpic.e2e.js` + its section of `tests/e2e/expected.log`.

## Measured (wip-notes/diag-fine.js, in Chromium, as the app does it)
| picture | before (right / sure / sure-wrong) | after | after without epic7db |
|---|---|---|---|
| New Sets crop (35, 131 px) | 34 / 31 / 0 | 35 / 35 / 0 | 34 / 34 / 0 (SBA unsure, wrong) |
| New Sets frame (35, 85 px) | (not in the baseline list) | 35 / 35 / 0 | 35 / 34 / 0 (SBA unsure) |
| Riposte (27, 84 px) | 27 / 27 / 0 | 27 / 27 / 0 | same |
| New Set Users (84, 72 px) | 83 / 74 / 0 | 84 / 84 / 0 | 84 / 83 / 0 (Chloe unsure) |
Right hero: lowest score 0.967, lowest lead 0.091. Best other hero anywhere 0.900 (Vildred for Arbiter Vildred).
Leave-one-out (the right hero's pictures removed): sure of another hero 0 of 181.
At half size (icons 36-65 px, offline run): 181 / 181 right and sure, lowest 0.933. At quarter size: all right, 62 sure, 0 sure-wrong.
Time: 80-100 ms per icon (84 icons: 7.6 s); loading the templates the first time ~4 s here (826 pictures), then cached.

## Not done / open
- epic7db.com is a NEW outside source (needs a docs/SOURCES.md entry) and its pictures are kept in the repo: owner's call.
  Without the file everything works; Chloe and Silver Blade Aramintha (on these pictures) stay unsure.
- Only one maker's pictures were available (all three are the same video maker, dark background, epic7db icons).
- Game readers (js/faces.js, js/auto.js, readers, teach-ui) untouched; rta-cr and rta-match e2e = expected.log.
