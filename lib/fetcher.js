'use strict';
// Scheduled fetch job: every FETCH_INTERVAL_MIN minutes pull the newest posts, dedupe by id,
// categorize and store. Separately, a background backfill walks older pages until the
// whole account history is stored (when the source supports paging).
const cfg = require('./config');
const store = require('./store');
const classifier = require('./classifiers');
const { sources, fetchFirstWorking } = require('../sources');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;
let backfilling = false;

async function applyAi(posts) {
  if (!classifier.applyAsync) return;
  for (const p of posts) { const r = await classifier.applyAsync(p); if (r) Object.assign(store.get(p.id), r); }
  store.save();
}

async function fetchLatest() {
  if (running) return { skipped: true };
  running = true;
  try {
    const first = await fetchFirstWorking(cfg.handle, store.meta().source);
    const src = first.source;
    // A live source replaces sample data entirely.
    if (src.name !== 'sample') store.removeWhere((p) => p.isSample);
    const hadPosts = store.all().length > 0;
    const overlap = first.posts.some((p) => store.has(p.id));
    let added = store.upsert(first.posts, classifier.classify);
    // Page further back only until we reach posts we already have (max 5 pages per run).
    let cursor = first.nextCursor, pages = 1;
    // (Only needed when >20 posts arrived since the last run; first-ever run leaves this to backfill.)
    while (src.supportsBackfill && hadPosts && !overlap && cursor && pages < 5) {
      const r = await src.fetchPage(cfg.handle, cursor);
      const n = store.upsert(r.posts, classifier.classify);
      added += n; pages++; cursor = r.nextCursor;
      if (n < r.posts.length) break; // overlap reached
      await sleep(cfg.backfillDelayMs);
    }
    applyAi(first.posts).catch(() => {});
    const meta = store.meta({
      source: src.name, sourceLabel: src.label, isSample: src.name === 'sample',
      lastFetch: new Date().toISOString(), lastAdded: added, lastError: first.errors.length ? first.errors.join(' | ') : null,
      backfillCursor: store.meta().backfillCursor || (src.supportsBackfill ? first.nextCursor : null),
    });
    console.log(`[fetch] ${src.name}: +${added} new, total ${store.all().length}${first.errors.length ? ' (fallbacks: ' + first.errors.join('; ') + ')' : ''}`);
    if (src.supportsBackfill && !meta.backfillDone) backfill(src).catch((e) => console.error('[backfill]', e.message));
    return { added, source: src.name };
  } catch (e) {
    store.meta({ lastError: e.message, lastFetchAttempt: new Date().toISOString() });
    console.error('[fetch] failed:', e.message);
    return { error: e.message };
  } finally { running = false; }
}

async function backfill(src) {
  if (backfilling) return;
  backfilling = true;
  let pages = store.meta().backfillPages || 0;
  try {
    let cursor = store.meta().backfillCursor;
    let emptyStreak = 0;
    while (cursor && (!cfg.backfillMaxPages || pages < cfg.backfillMaxPages)) {
      await sleep(cfg.backfillDelayMs);
      let r;
      try { r = await src.fetchPage(cfg.handle, cursor); }
      catch (e) { console.error('[backfill] page failed, will resume next cycle:', e.message); break; }
      const n = store.upsert(r.posts, classifier.classify);
      pages++;
      emptyStreak = r.rawCount ? 0 : emptyStreak + 1;
      cursor = r.nextCursor;
      store.meta({ backfillCursor: cursor, backfillPages: pages });
      if (pages % 5 === 0) console.log(`[backfill] ${pages} pages, total ${store.all().length} (+${n})`);
      if (!cursor || emptyStreak >= 2) break;
    }
    if (!cursor) { store.meta({ backfillDone: true, backfillCursor: null }); console.log(`[backfill] complete: ${store.all().length} posts`); }
  } finally { backfilling = false; }
}

function start() {
  fetchLatest();
  const ms = cfg.fetchIntervalMin * 60 * 1000;
  setInterval(fetchLatest, ms).unref?.();
  console.log(`[scheduler] fetching @${cfg.handle} every ${cfg.fetchIntervalMin} min`);
  store.meta({ intervalMin: cfg.fetchIntervalMin });
}

module.exports = { start, fetchLatest, backfill, status: () => ({ running, backfilling }) };
