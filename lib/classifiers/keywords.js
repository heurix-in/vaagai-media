'use strict';
// Keyword-rule classifier (English + Tamil). Rules live in config/categories.json.
const categories = require('../categories');

// Evidence: a strong keyword = 1, a weak (ambiguous) keyword = 0.5. A category only qualifies with at
// least 1 full point of evidence, so a single weak word ("baby", "court", "minister", "tender") can
// never decide a story's category by itself. Quoted-post words count half toward the score.
const WEAK = 0.5;

// One mention counts once: when keywords overlap ("CM Joseph Vijay" = =CM + joseph vijay + vijay, or
// "anticipatory bail" + "bail"), the longest match wins and the shorter ones inside it are ignored.
function collect(text, c, skip) {
  if (!text) return [];
  const cands = [];
  for (const r of c.enRules) {
    if (skip && skip.has(r)) continue;
    r.reG.lastIndex = 0;
    const m = r.reG.exec(text);
    if (m) cands.push({ r, start: m.index, end: m.index + m[0].length });
  }
  for (const r of c.taRules) {
    if (skip && skip.has(r)) continue;
    const i = text.indexOf(r.kw);
    if (i >= 0) cands.push({ r, start: i, end: i + r.kw.length });
  }
  cands.sort((x, y) => (y.end - y.start) - (x.end - x.start) || x.start - y.start);
  const taken = [];
  const out = [];
  for (const m of cands) {
    if (taken.some((t) => m.start < t.end && t.start < m.end)) continue;
    taken.push(m); out.push(m.r);
  }
  return out;
}

function classify(post) {
  const { list, fallback, fallbackPlain, combos, leadRoles } = categories.get();
  const own = (post.text || '').normalize('NFC');
  const quoted = (post.quote?.text || '').normalize('NFC');
  const scores = {};
  const hits = {};
  for (const c of list) {
    const mine = collect(own, c);
    const theirs = collect(quoted, c, new Set(mine));
    const ev = (rules) => rules.reduce((a, r) => a + (r.weak ? WEAK : 1), 0);
    const lead = leadRoles && leadRoles.category === c.slug && leadRoles.re.test(own) && !collect(own, list.find((x) => x.slug === 'politics')).length ? leadRoles.boost : 0;
    const ownEv = ev(mine) + lead, quotedEv = ev(theirs);
    if (ownEv + quotedEv < 1) continue; // not enough evidence: weak words alone don't count
    // diminishing returns per extra hit so long keyword lists don't dominate
    // geographic categories (maxEvidence) cap out, so a pile of place names can't outrank a real topic
    const n = Math.min(ownEv + quotedEv / 2, c.maxEvidence || Infinity);
    scores[c.slug] = +(c.weight * (ownEv > 0 ? 1 + Math.log2(Math.max(n, 1)) : 0.5 * (1 + Math.log2(quotedEv)))).toFixed(3);
    hits[c.slug] = [...(lead ? ['(opens with a role title)'] : []), ...mine.map((r) => r.kw), ...theirs.map((r) => r.kw + ' (quoted)')].slice(0, 8);
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1] || list.findIndex((c) => c.slug === a[0]) - list.findIndex((c) => c.slug === b[0]));
  // Nothing matched: breaking-news posts (start with the siren emoji) default to the general news
  // category; plain posts (quotes, jokes, one-liners) default to Lifestyle instead of being called news.
  const isBreaking = /^\s*\u{1F6A8}/u.test(post.text || '');
  // A forced keyword ("!road") decides the primary category whenever it appears in the post itself.
  // A combo (e.g. "autos" + "Tamil Nadu") is more specific than a single forced word, so it wins first.
  const combo = (combos || []).find((c) => c.groups.every((re) => re.test(own)));
  const forced = combo ? { slug: combo.category } : list.find((c) => scores[c.slug] && (hits[c.slug] || []).length && collect(own, c).some((r) => r.force));
  const primary = forced ? forced.slug : ranked.length ? ranked[0][0] : (isBreaking ? fallback : fallbackPlain);
  const secondary = ranked.map(([s]) => s).filter((s) => s !== primary).slice(0, 3);
  return { category: primary, categories: [primary, ...secondary], classification: { method: 'keywords', scores, hits, fallback: !ranked.length } };
}

module.exports = { classify };
