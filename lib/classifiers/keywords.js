'use strict';
// Keyword-rule classifier (English + Tamil). Rules live in config/categories.json.
const categories = require('../categories');

function classify(post) {
  const { list, fallback } = categories.get();
  // The post's own words count fully; a quoted post's words count half, so a one-line comment on
  // someone else's news is sorted by what the comment is about, not only by the quoted text.
  const own = (post.text || '').normalize('NFC');
  const quoted = (post.quote?.text || '').normalize('NFC');
  const scores = {};
  const hits = {};
  for (const c of list) {
    const mine = [], theirs = [];
    for (const r of c.enRules) { if (r.re.test(own)) mine.push(r.kw); else if (quoted && r.re.test(quoted)) theirs.push(r.kw); }
    for (const k of c.taRules) { if (own.includes(k)) mine.push(k); else if (quoted.includes(k)) theirs.push(k); }
    if (mine.length || theirs.length) {
      // diminishing returns per extra hit so long keyword lists don't dominate
      const n = mine.length + theirs.length / 2;
      scores[c.slug] = +(c.weight * (mine.length ? 1 + Math.log2(n) : 0.5 * (1 + Math.log2(theirs.length)))).toFixed(3);
      hits[c.slug] = [...mine, ...theirs.map((k) => k + ' (quoted)')].slice(0, 8);
    }
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1] || list.findIndex((c) => c.slug === a[0]) - list.findIndex((c) => c.slug === b[0]));
  const primary = ranked.length ? ranked[0][0] : fallback;
  const secondary = ranked.slice(1, 4).map(([s]) => s);
  return { category: primary, categories: [primary, ...secondary], classification: { method: 'keywords', scores, hits, fallback: !ranked.length } };
}

module.exports = { classify };
