'use strict';
// AI classification HOOK (not enabled by default; no paid service is called).
//
// To enable later: set CLASSIFIER=ai and implement `classifyWithModel` below to call
// your model of choice with the post text and the category list, returning one of the
// category slugs (plus optional secondary slugs). Keep API keys in .env (never commit).
// Until implemented, this falls back to the keyword classifier so nothing breaks.
const keywords = require('./keywords');
const categories = require('../categories');

async function classifyWithModel(/* text, categoryList */) {
  return null; // e.g. { primary: 'politics', secondary: ['tamil-nadu'] }
}

function classify(post) {
  // Synchronous path used by the store; the async model result (if any) can be applied
  // later via applyAsync(). Keywords give an immediate answer.
  return keywords.classify(post);
}

async function applyAsync(post) {
  const list = categories.get().list.map((c) => ({ slug: c.slug, name: c.fullName || c.name }));
  const r = await classifyWithModel(post.text, list).catch(() => null);
  if (!r || !categories.get().bySlug[r.primary]) return null;
  return { category: r.primary, categories: [r.primary, ...(r.secondary || [])], classification: { method: 'ai' } };
}

module.exports = { classify, applyAsync };
