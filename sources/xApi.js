'use strict';
// Official X API v2 (needs X_BEARER_TOKEN in .env or the environment; never commit it).
//   GET /2/users/by/username/:handle
//   GET /2/users/:id/tweets?pagination_token=...
const cfg = require('../lib/config');
const { getJson } = require('./http');
const { makePost } = require('../lib/normalize');

const API = 'https://api.x.com/2';
let userCache = null;
const auth = () => ({ authorization: `Bearer ${cfg.bearerToken}` });

async function userFor(handle) {
  if (userCache && userCache.username.toLowerCase() === handle.toLowerCase()) return userCache;
  const j = await getJson(`${API}/users/by/username/${encodeURIComponent(handle)}?user.fields=profile_image_url,name,description`, { headers: auth() });
  userCache = j.data;
  return userCache;
}

async function fetchPage(handle, cursor) {
  if (!cfg.bearerToken) throw new Error('X_BEARER_TOKEN not set');
  const u = await userFor(handle);
  const q = new URLSearchParams({
    max_results: '100', exclude: 'retweets,replies',
    'tweet.fields': 'created_at,lang,public_metrics,attachments,entities,note_tweet',
    expansions: 'attachments.media_keys',
    'media.fields': 'url,preview_image_url,type,width,height,variants,duration_ms,public_metrics',
  });
  if (cursor) q.set('pagination_token', cursor);
  const j = await getJson(`${API}/users/${u.id}/tweets?${q}`, { headers: auth() });
  const media = Object.fromEntries((j.includes?.media || []).map((m) => [m.media_key, m]));
  const posts = (j.data || []).map((t) => {
    let text = t.note_tweet?.text || t.text;
    for (const x of t.entities?.urls || []) text = text.replace(x.url, x.media_key ? '' : x.expanded_url);
    const ms = (t.attachments?.media_keys || []).map((k) => media[k]).filter(Boolean).map((m) => {
      if (m.type === 'photo') return { type: 'photo', url: m.url, thumb: m.url, width: m.width, height: m.height };
      const v = (m.variants || []).filter((x) => x.content_type === 'video/mp4').sort((a, b) => (b.bit_rate || 0) - (a.bit_rate || 0))[0];
      return { type: m.type === 'animated_gif' ? 'gif' : 'video', url: m.preview_image_url, thumb: m.preview_image_url, width: m.width, height: m.height, videoUrl: v?.url, duration: m.duration_ms / 1000 };
    });
    const pm = t.public_metrics || {};
    return makePost({
      id: t.id, url: `https://x.com/${u.username}/status/${t.id}`, text, createdAt: t.created_at, lang: t.lang,
      author: { name: u.name, handle: u.username, avatar: u.profile_image_url?.replace('_normal', '_200x200') },
      media: ms, stats: { likes: pm.like_count, reposts: pm.retweet_count, replies: pm.reply_count, views: pm.impression_count || 0 }, source: 'xapi',
    });
  });
  return { posts, nextCursor: j.meta?.next_token || null, rawCount: (j.data || []).length };
}

module.exports = { name: 'xapi', label: 'Official X API v2', fetchPage, supportsBackfill: true, available: () => !!cfg.bearerToken };
