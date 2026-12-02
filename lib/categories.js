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

// Fail loudly (and early) on a rules file that would misclassify or break pages: a build then stops
// and the previous site stays up, instead of publishing wrong categories.
function validate(json) {
  const bad = [];
  const cats = Array.isArray(json.categories) ? json.categories : [];
  if (!cats.length) bad.push('no categories');
  const slugs = new Set();
  for (const c of cats) {
    if (!/^[a-z][a-z-]*$/.test(c.slug || '')) bad.push(`category "${c.name}": slug must be lowercase letters and hyphens only`);
    if (slugs.has(c.slug)) bad.push(`duplicate category slug "${c.slug}"`);
    slugs.add(c.slug);
    if (!c.name) bad.push(`category "${c.slug}" has no name`);
    if (!(c.weight > 0)) bad.push(`category "${c.slug}" needs a Weight above 0`);
    if (c.color && !/^#[0-9a-f]{3,8}$/i.test(c.color)) bad.push(`category "${c.slug}": colour "${c.color}" is not like #d10069`);
  }
  for (const k of ['fallback', 'fallbackPlain']) if (json[k] && !slugs.has(json[k])) bad.push(`${k} "${json[k]}" is not a category`);
  if (!slugs.has(json.fallback)) bad.push('fallback category is missing');
  for (const r of json.rules || []) {
    const id = r.id || '?';
    if (!slugs.has(r.category)) bad.push(`rule ${id}: category "${r.category}" does not exist`);
    if (!['decides', 'strong', 'weak'].includes(r.strength || 'decides')) bad.push(`rule ${id}: strength must be decides, strong or weak`);
    if (!Array.isArray(r.all) || r.all.length < 2) bad.push(`rule ${id}: needs at least two word groups (a single word belongs in the category's word list)`);
    else if ( r.all.some((g) => !Array.isArray(g) || !g.length || g.some((w) => !String(w).trim()))) bad.push(`rule ${id}: every word group needs at least one word`);
  }
  if (json.leadRoles && !slugs.has(json.leadRoles.category)) bad.push(`leadRoles category "${json.leadRoles.category}" does not exist`);
  if (bad.length) throw new Error('config/categories.json is invalid:\n  ' + bad.join('\n  '));
}

function load() {
  const raw = fs.readFileSync(cfg.categoriesFile, 'utf8');
  const json = JSON.parse(raw);
  validate(json);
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

module.exports = { get, load, watch, onChange, validate };
