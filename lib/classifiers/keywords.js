'use strict';
// Keyword-rule classifier (English + Tamil). Rules live in config/categories.json.
const categories = require('../categories');

function classify(post) {
  const { list, fallback } = categories.get();
  const text = [post.text, post.quote?.text].filter(Boolean).join('\n').normalize('NFC');
  const scores = {};
  const hits = {};
  for (const c of list) {
    const h = [];
    for (const r of c.enRules) if (r.re.test(text)) h.push(r.kw);
    for (const k of c.taRules) if (text.includes(k)) h.push(k);
    if (h.length) {
      // diminishing returns per extra hit so long keyword lists don't dominate
      scores[c.slug] = +(c.weight * (1 + Math.log2(h.length))).toFixed(3);
      hits[c.slug] = h.slice(0, 8);
    }
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1] || list.findIndex((c) => c.slug === a[0]) - list.findIndex((c) => c.slug === b[0]));
  const primary = ranked.length ? ranked[0][0] : fallback;
  const secondary = ranked.slice(1, 4).map(([s]) => s);
  return { category: primary, categories: [primary, ...secondary], classification: { method: 'keywords', scores, hits, fallback: !ranked.length } };
}

module.exports = { classify };
