'use strict';
// Scheduled fetch job: every FETCH_INTERVAL_MIN minutes pull the newest posts, dedupe by id,
// categorize and store. Separately, a background backfill walks older pages until the
// whole account history is stored (when the source supports paging).
const cfg = require('./config');
const store = require('./store');
const classifier = require('./classifiers');
const { sources, fetchFirstWorking } = require('../sources');
const daily = require('./daily');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;
let backfilling = false;

async function applyAi(posts) {
  if (!classifier.applyAsync) return;
  for (const p of posts) { const r = await classifier.applyAsync(p); if (r) Object.assign(store.get(p.id), r); }
  store.save();
}

/** First run with the gap-free sync: assume the archive is continuous up to the most recent large hole
 *  (no posts for 36h+) in the last 30 days, or up to the newest post if there is none. */
function inferSyncedUntil() {
  const posts = store.all();
  if (!posts.length) return null;
  const month = Date.now() - 30 * 86400000;
  for (let i = 0; i + 1 < posts.length; i++) {
    const newer = new Date(posts[i].createdAt).getTime(), older = new Date(posts[i + 1].createdAt).getTime();
    if (newer < month) break;
    if (newer - older > 36 * 3600000) return posts[i + 1].createdAt;
  }
  return posts[0].createdAt;
}

/**
 * View counts only refresh while a post is among the newest ~20. So that "Yesterday in 3" ranks by
 * final numbers, re-read yesterday's posts once just after midnight and once after 7 am (site time).
 */
async function refreshYesterdayStats() {
  const fx = sources.fxtwitter;
  if (!fx?.fetchStatus) return;
  const key = daily.yesterdayKey();
  const tag = key + (daily.localHour() >= 7 ? ':am' : ':night');
  if (store.meta().statsRefreshed === tag) return;
  const posts = store.all().filter((p) => !p.isSample && daily.dayKey(p.createdAt) === key);
  let ok = 0;
  for (const p of posts) {
    try {
      const r = await fx.fetchStatus(p.id);
      if (r?.stats) { Object.assign(store.get(p.id).stats || (store.get(p.id).stats = {}), r.stats); ok++; }
    } catch (e) { /* one flaky post shouldn't stop the rest */ }
    await sleep(250);
  }
  store.save();
  // Only mark done if most posts refreshed; otherwise retry on the next run.
  if (!posts.length || ok >= posts.length * 0.6) store.meta({ statsRefreshed: tag });
  console.log(`[stats] refreshed ${ok}/${posts.length} posts from ${key}`);
}

async function fetchLatest() {
  if (running) return { skipped: true };
  running = true;
  try {
    const hasReal = store.all().some((p) => !p.isSample);
    if (hasReal && (store.meta().isSample || store.all().some((p) => p.isSample))) {
      // Clean up any placeholder posts left from an earlier outage.
      store.removeWhere((p) => p.isSample);
      store.meta({ isSample: false, source: store.meta().source === 'sample' ? null : store.meta().source });
    }
    const first = await fetchFirstWorking(cfg.handle, store.meta().source, { allowSample: !hasReal });
    const src = first.source;
    // A live source replaces sample data entirely.
    if (src.name !== 'sample') store.removeWhere((p) => p.isSample);
    const hadPosts = store.all().length > 0;
    const overlap = first.posts.some((p) => store.has(p.id));
    let added = store.upsert(first.posts, classifier.classify);
    // Keep the archive gap-free: page back from the newest post until we reach `syncedUntil`, the point
    // below which every post is already stored. Normally page 1 already reaches it. After a long pause
    // (more posts than one page holds) it pages further back, up to MAX_SYNC_PAGES per run, and saves a
    // cursor so the next run carries on where this one stopped.
    const MAX_SYNC_PAGES = 40;
    const t = (iso) => new Date(iso).getTime();
    const syncedUntil = store.meta().syncedUntil || inferSyncedUntil();
    const newestSeen = first.posts.reduce((m, p) => (t(p.createdAt) > t(m) ? p.createdAt : m), syncedUntil || new Date(0).toISOString());
    let reached = !hadPosts || !src.supportsBackfill || !first.nextCursor || first.posts.some((p) => t(p.createdAt) <= t(syncedUntil));
    let cursor = store.meta().gapCursor || first.nextCursor, pages = 1;
    while (!reached && cursor && pages < MAX_SYNC_PAGES) {
      await sleep(cfg.backfillDelayMs);
      let r;
      try { r = await src.fetchPage(cfg.handle, cursor); }
      catch (e) { console.error('[sync] page failed, will continue next run:', e.message); break; }
      added += store.upsert(r.posts, classifier.classify); pages++;
      if (!r.nextCursor || r.posts.some((p) => t(p.createdAt) <= t(syncedUntil))) reached = true;
      cursor = r.nextCursor;
      store.meta({ gapCursor: reached ? null : cursor });
    }
    if (reached) store.meta({ syncedUntil: newestSeen, gapCursor: null });
    else console.log(`[sync] archive not yet continuous after ${pages} pages; resuming next run`);
    await refreshYesterdayStats().catch((e) => console.error('[stats]', e.message));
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
