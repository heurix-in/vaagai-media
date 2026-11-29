'use strict';
// X "syndication" embed timeline (no login): parses __NEXT_DATA__ from
// https://syndication.twitter.com/srv/timeline-profile/screen-name/<handle>
// Only returns the latest ~20 posts and is often rate-limited (HTTP 429), so it has no backfill.
const { getText } = require('./http');
const { makePost } = require('../lib/normalize');

function mapTweet(t) {
  const media = (t.extended_entities?.media || t.entities?.media || []).map((m) => {
    if (m.type === 'photo') return { type: 'photo', url: m.media_url_https, thumb: m.media_url_https, width: m.original_info?.width, height: m.original_info?.height };
    const v = (m.video_info?.variants || []).filter((x) => x.content_type === 'video/mp4').sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
    return { type: m.type === 'animated_gif' ? 'gif' : 'video', url: m.media_url_https, thumb: m.media_url_https, videoUrl: v?.url, duration: m.video_info?.duration_millis / 1000 };
  });
  let text = t.full_text || t.text || '';
  for (const m of t.entities?.media || []) text = text.replace(m.url, '');
  for (const u of t.entities?.urls || []) text = text.replace(u.url, u.expanded_url);
  const handle = t.user?.screen_name;
  return makePost({
    id: t.id_str, url: `https://x.com/${handle}/status/${t.id_str}`, text, createdAt: t.created_at, lang: t.lang,
    author: { name: t.user?.name, handle, avatar: t.user?.profile_image_url_https?.replace('_normal', '_200x200') },
    media, stats: { likes: t.favorite_count, reposts: t.retweet_count, replies: t.reply_count, views: 0 }, source: 'syndication',
  });
}

async function fetchPage(handle) {
  const html = await getText(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`);
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('syndication: __NEXT_DATA__ not found');
  const entries = JSON.parse(m[1])?.props?.pageProps?.timeline?.entries || [];
  const tweets = entries.filter((e) => e.type === 'tweet').map((e) => e.content.tweet)
    .filter((t) => !t.retweeted_status && (t.user?.screen_name || '').toLowerCase() === handle.toLowerCase());
  return { posts: tweets.map(mapTweet), nextCursor: null, rawCount: entries.length };
}

module.exports = { name: 'syndication', label: 'X syndication timeline (live, no login)', fetchPage, supportsBackfill: false };
