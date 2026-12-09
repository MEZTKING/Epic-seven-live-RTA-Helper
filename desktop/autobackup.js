/*
 * Automatic backups (DEVLOG #125). Once a day the game watcher (vision.html, always running) packs everything the app
 * keeps in the pages' storage (js/backup.js, the same file as "Save a backup" on the home page) and hands the text to
 * the main process, which keeps it here:  <userData>/backups/orbis-lens-backup-YYYY-MM-DD.json  (newest 10 kept).
 * Restoring is the home page's "Restore a backup" (pick one of these files).
 *
 *   fileName(now)              -> 'orbis-lens-backup-2026-12-09.json' (the PC's local date)
 *   due(lastAt, now, hours)    -> true when no backup was made in the last `hours` (20) hours
 *   pruneList(names, keep)     -> the backup file names to delete so that the newest `keep` (10) stay; other files: never
 *   check(text, maxBytes)      -> { ok, error } a backup made by this app, not too big
 *   list(dir)                  -> [{ name, size, mtime }] the backup files in that folder, newest first
 *   save(dir, text, { now, keep }) -> { name, file, removed: [names], count } writes (whole, then renamed) and prunes
 * Only ever writes and deletes files named like a backup inside `dir`; the name is built here, never taken from a page.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const NAME = /^orbis-lens-backup-(\d{4}-\d{2}-\d{2})\.json$/;
const KEEP = 10;
const MAX_BYTES = 20 * 1024 * 1024;
const pad = (n) => String(n).padStart(2, '0');

function fileName(now = Date.now()) {
  const d = new Date(now);
  return `orbis-lens-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}
function toMs(at) {
  if (typeof at === 'number') return at;
  const t = Date.parse(at || '');
  return Number.isFinite(t) ? t : NaN;
}
function due(lastAt, now = Date.now(), hours = 20) {
  const t = toMs(lastAt);
  if (!Number.isFinite(t)) return true;
  // the PC's clock was set back (last backup "in the future"): make one now rather than wait for days
  if (t > now + 60 * 60 * 1000) return true;
  return now - t >= hours * 60 * 60 * 1000;
}
function pruneList(names, keep = KEEP) {
  const ours = [...new Set((names || []).filter((n) => NAME.test(n)))].sort().reverse(); // the date in the name sorts them
  return ours.slice(Math.max(0, keep));
}
function check(text, maxBytes = MAX_BYTES) {
  if (typeof text !== 'string' || !text) return { ok: false, error: 'No backup was sent.' };
  if (Buffer.byteLength(text, 'utf8') > maxBytes) return { ok: false, error: 'The backup is too big.' };
  let b;
  try {
    b = JSON.parse(text);
  } catch (_) {
    return { ok: false, error: 'The backup could not be read.' };
  }
  if (!b || b.app !== 'orbis-lens' || !b.keys || typeof b.keys !== 'object' || Array.isArray(b.keys)) return { ok: false, error: 'This is not an Orbis Lens backup.' };
  return { ok: true };
}
function list(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return [];
  }
  const out = [];
  for (const name of names.filter((n) => NAME.test(n)).sort().reverse()) {
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile()) out.push({ name, size: st.size, mtime: st.mtimeMs });
    } catch (_) { /* just removed */ }
  }
  return out;
}
function save(dir, text, { now = Date.now(), keep = KEEP } = {}) {
  const c = check(text);
  if (!c.ok) throw new Error(c.error);
  fs.mkdirSync(dir, { recursive: true });
  const name = fileName(now);
  const file = path.join(dir, name);
  const tmp = file + '.part';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
  const removed = [];
  for (const old of pruneList(fs.readdirSync(dir), keep)) {
    if (old === name) continue;
    try {
      fs.unlinkSync(path.join(dir, old));
      removed.push(old);
    } catch (_) { /* in use: next time */ }
  }
  return { name, file, removed, count: list(dir).length };
}

module.exports = { NAME, KEEP, MAX_BYTES, fileName, due, pruneList, check, list, save };
