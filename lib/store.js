'use strict';
// Tiny JSON-file store: data/posts.json. Atomic writes, dedupe by post id.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

let db = { posts: {}, meta: {} };

function load() {
  try {
    db = JSON.parse(fs.readFileSync(cfg.dataFile, 'utf8'));
    db.posts = db.posts || {};
    db.meta = db.meta || {};
  } catch { db = { posts: {}, meta: {} }; }
  return db;
}

let saveTimer = null;
function saveNow() {
  fs.mkdirSync(path.dirname(cfg.dataFile), { recursive: true });
  const tmp = cfg.dataFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, cfg.dataFile);
}
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 200); }

/** Insert or update posts. Returns number of NEW posts. */
function upsert(posts, classify) {
  let added = 0;
  for (const p of posts) {
    const prev = db.posts[p.id];
    if (!prev) added++;
    const merged = Object.assign({}, prev || {}, p, { fetchedAt: prev?.fetchedAt || new Date().toISOString() });
    if (!prev || !prev.category) Object.assign(merged, classify(merged));
    db.posts[p.id] = merged;
  }
  save();
  return added;
}

function all() {
  return Object.values(db.posts).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
function get(id) { return db.posts[id]; }
function has(id) { return !!db.posts[id]; }
function meta(patch) { if (patch) { Object.assign(db.meta, patch); save(); } return db.meta; }
function removeWhere(fn) { let n = 0; for (const [k, v] of Object.entries(db.posts)) if (fn(v)) { delete db.posts[k]; n++; } if (n) save(); return n; }
function reclassifyAll(classify) { for (const p of Object.values(db.posts)) Object.assign(p, classify(p)); save(); }

module.exports = { load, save, saveNow, upsert, all, get, has, meta, removeWhere, reclassifyAll };
