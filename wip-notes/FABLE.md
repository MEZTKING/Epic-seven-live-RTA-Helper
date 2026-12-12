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
