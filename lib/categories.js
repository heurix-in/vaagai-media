'use strict';
// Loads config/categories.json and hot-reloads it when edited.
const fs = require('fs');
const crypto = require('crypto');
const cfg = require('./config');

let state = null;
const listeners = [];

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function compile(json) {
  // Keyword flags (prefix, any order): "=" case-sensitive, "~" weak (ambiguous word: counts half and
  // can never decide a category on its own), "!" forced (whenever the word appears the story's primary
  // category is this one, whatever else matched), "#" ignored (hashtags match anyway).
  const parse = (k) => { const m = /^([~=#!]*)([\s\S]*)$/.exec(k); return { kw: m[2], cs: m[1].includes('='), weak: m[1].includes('~'), force: m[1].includes('!') }; };
  const cats = json.categories.map((c) => {
    const en = (c.en || []).map((k) => {
      const { kw, cs, weak, force } = parse(k);
      const src = kw.split(/\s+/).map(escapeRe).join('\\s+');
      const pattern = `(?<![\\p{L}\\p{N}])${src}(?![\\p{L}\\p{N}])`;
      return { kw: (force ? '!' : '') + (weak ? '~' : '') + (cs ? '=' : '') + kw, weak, force, re: new RegExp(pattern, cs ? 'u' : 'iu'), reG: new RegExp(pattern, cs ? 'gu' : 'giu') };
    });
    const ta = (c.ta || []).map((k) => { const { kw, weak } = parse(k); return { kw: kw.normalize('NFC'), weak }; });
    return { ...c, enRules: en, taRules: ta };
  });
  return cats;
}

function load() {
  const raw = fs.readFileSync(cfg.categoriesFile, 'utf8');
  const json = JSON.parse(raw);
  state = {
    hash: crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12),
    fallback: json.fallback,
    fallbackPlain: json.fallbackPlain || json.fallback,
    list: compile(json),
    leadRoles: json.leadRoles ? { category: json.leadRoles.category, boost: json.leadRoles.boost || 1, re: new RegExp('^[\\s\\p{Extended_Pictographic}\\uFE0F]*(?:(?:BREAKING|JUST IN|BIG BREAKING|WATCH)[:\\s-]*)?(?:' + json.leadRoles.words.map(escapeRe).join('|') + ')\\s+\\p{Lu}', 'iu') } : null,
    rules: (json.rules || []).map((r) => ({
      id: r.id, category: r.category, strength: r.strength || 'decides',
      label: r.all.map((g) => g[0]).join(' + '),
      groups: r.all.map((g) => new RegExp('(?<![\\p{L}\\p{N}])(?:' + g.map((w) => w.split(/\s+/).map(escapeRe).join('\\s+')).join('|') + ')(?![\\p{L}\\p{N}])', r.exact ? 'u' : 'iu')),
    })),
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
