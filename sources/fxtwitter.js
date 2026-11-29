'use strict';
// FxTwitter public API (no login, no key): https://api.fxtwitter.com/2/profile/<handle>/statuses
// Returns ~20 posts per page plus a `cursor.bottom` for older pages.
const { getJson } = require('./http');
const { makePost } = require('../lib/normalize');

const BASE = 'https://api.fxtwitter.com';

function mapMedia(m) {
  const out = [];
  for (const x of m?.all || []) {
    if (x.type === 'photo') out.push({ type: 'photo', url: x.url, thumb: x.url, width: x.width, height: x.height });
    else if (x.type === 'video' || x.type === 'gif') {
      const mp4 = x.url && x.url.includes('.mp4') ? x.url : (x.formats || []).find((f) => f.container === 'mp4')?.url;
      out.push({ type: x.type, url: x.thumbnail_url, thumb: x.thumbnail_url, width: x.width, height: x.height, videoUrl: mp4 || x.url, duration: x.duration });
    }
  }
  return out;
}

function mapStatus(t) {
  return makePost({
    id: t.id,
    url: t.url,
    text: t.text,
    createdAt: t.created_timestamp ? t.created_timestamp * 1000 : t.created_at,
    lang: t.lang,
    author: { name: t.author?.name, handle: t.author?.screen_name, avatar: t.author?.avatar_url?.replace('_normal', '_200x200') },
    media: mapMedia(t.media),
    stats: { likes: t.likes, reposts: t.reposts, replies: t.replies, views: t.views || 0 },
    quote: t.quote ? { id: t.quote.id, url: t.quote.url, author: { name: t.quote.author?.name, handle: t.quote.author?.screen_name }, text: t.quote.text, media: mapMedia(t.quote.media) } : null,
    source: 'fxtwitter',
  });
}

/** One page of the profile timeline. Skips reposts and replies to other accounts. */
async function fetchPage(handle, cursor) {
  const url = `${BASE}/2/profile/${encodeURIComponent(handle)}/statuses${cursor ? `?cursor=${cursor}` : ''}`;
  // The public profile endpoint intermittently answers 404 (upstream flakiness), so retry politely.
  let j, lastErr;
  for (let i = 0; i < 8; i++) {
    try { j = await getJson(url); break; } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1200 + i * 600)); }
  }
  if (!j) throw lastErr;
  if (j.code !== 200) throw new Error(`fxtwitter code ${j.code}: ${j.message || ''}`);
  const own = (j.results || []).filter((t) => t.type === 'status' && !t.reposted_by &&
    (t.author?.screen_name || '').toLowerCase() === handle.toLowerCase() &&
    (!t.replying_to || (t.replying_to.screen_name || '').toLowerCase() === handle.toLowerCase()));
  return { posts: own.map(mapStatus), nextCursor: (j.results || []).length ? j.cursor?.bottom || null : null, rawCount: (j.results || []).length };
}

async function fetchProfile(handle) {
  const j = await getJson(`${BASE}/${encodeURIComponent(handle)}`);
  const u = j.user || {};
  return { name: u.name, handle: u.screen_name, avatar: u.avatar_url?.replace('_normal', '_200x200'), banner: u.banner_url, description: u.description, followers: u.followers, statuses: u.tweets, verified: u.verification?.verified };
}

/** Enrich one post by id (media, stats). Used by other sources that lack media. */
async function fetchStatus(id) {
  const j = await getJson(`${BASE}/2/status/${id}`).catch(() => getJson(`${BASE}/status/${id}`));
  const t = j.status || j.tweet;
  return t ? mapStatus(t) : null;
}

module.exports = { name: 'fxtwitter', label: 'FxTwitter public API (live, no login)', fetchPage, fetchProfile, fetchStatus, supportsBackfill: true };
