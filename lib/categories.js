'use strict';
// Loads config/categories.json and hot-reloads it when edited.
const fs = require('fs');
const crypto = require('crypto');
const cfg = require('./config');

let state = null;
const listeners = [];

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function compile(json) {
  const cats = json.categories.map((c) => {
    const en = (c.en || []).map((k) => {
      const cs = k.startsWith('=');
      const kw = (cs ? k.slice(1) : k).replace(/^#/, '');
      const src = kw.split(/\s+/).map(escapeRe).join('\\s+');
      return { kw: k, re: new RegExp(`(?<![\\p{L}\\p{N}])${src}(?![\\p{L}\\p{N}])`, cs ? 'u' : 'iu') };
    });
    return { ...c, enRules: en, taRules: (c.ta || []).map((k) => k.normalize('NFC')) };
  });
  return cats;
}

function load() {
  const raw = fs.readFileSync(cfg.categoriesFile, 'utf8');
  const json = JSON.parse(raw);
  state = {
    hash: crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12),
    fallback: json.fallback,
    list: compile(json),
  };
  state.bySlug = Object.fromEntries(state.list.map((c) => [c.slug, c]));
  return state;
}

function get() { return state || load(); }
function onChange(fn) { listeners.push(fn); }

function watch() {
  fs.watchFile(cfg.categoriesFile, { interval: 2000 }, () => {
    try { load(); console.log('[categories] reloaded', state.hash); listeners.forEach((f) => f(state)); }
    catch (e) { console.error('[categories] invalid JSON, keeping previous rules:', e.message); }
  });
}

module.exports = { get, load, watch, onChange };
