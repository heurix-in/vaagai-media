'use strict';
// "Yesterday in 3": the most-viewed posts of the previous calendar day in the site's time zone (IST).
const cfg = require('./config');
const fs = require('fs');
const path = require('path');

const TZ = cfg.displayTz;
const DAY = 86400000;

/** YYYY-MM-DD of a moment, in the site's time zone. */
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const shiftKey = (key, days) => new Date(Date.parse(key + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
const yesterdayKey = (now = Date.now()) => shiftKey(dayKey(now), -1);
/** Hour of day (0-23) in the site's time zone. */
const localHour = (now = Date.now()) => +new Date(now).toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' });

// Words that keep a post out of "Yesterday in 3" (config/yesterday3.json).
function excludeWords() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'yesterday3.json'), 'utf8')).exclude || []; }
  catch { return []; }
}
const excluded = (p, words) => {
  const hay = [p.text, p.headline, p.quote?.text].filter(Boolean).join(' ').normalize('NFC').toLowerCase();
  return words.some((w) => hay.includes(w.normalize('NFC').toLowerCase()));
};

const views = (p) => p.stats?.views || 0;
const engagement = (p) => (p.stats?.likes || 0) + 2 * (p.stats?.reposts || 0) + (p.stats?.replies || 0);

/**
 * Top `n` posts of yesterday by views (likes/reposts break ties), at most one per category so the
 * three cards cover different news. If yesterday had no posts, uses the most recent earlier day.
 * Returns { key, isYesterday, posts }.
 */
function topOfDay(allPosts, n = 3, now = Date.now()) {
  const words = excludeWords();
  const posts = allPosts.filter((p) => !excluded(p, words));
  const yk = yesterdayKey(now);
  let key = yk;
  let day = posts.filter((p) => dayKey(p.createdAt) === key);
  if (!day.length) {
    const earlier = posts.map((p) => dayKey(p.createdAt)).filter((k) => k < yk).sort().pop();
    if (!earlier) return { key: yk, isYesterday: true, posts: [] };
    key = earlier;
    day = posts.filter((p) => dayKey(p.createdAt) === key);
  }
  const ranked = [...day].sort((a, b) => views(b) - views(a) || engagement(b) - engagement(a));
  const picked = [];
  const cats = new Set();
  for (const p of ranked) {
    if (picked.length >= n) break;
    if (cats.has(p.category)) continue;
    cats.add(p.category); picked.push(p);
  }
  for (const p of ranked) { if (picked.length >= n) break; if (!picked.includes(p)) picked.push(p); }
  picked.sort((a, b) => views(b) - views(a) || engagement(b) - engagement(a));
  return { key, isYesterday: key === yk, posts: picked };
}

module.exports = { dayKey, yesterdayKey, localHour, topOfDay };
