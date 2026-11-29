'use strict';
const { cleanText, deriveHeadline, deriveBody } = require('./text');

// Canonical post shape used everywhere in the app. Every source must return this.
// {
//   id, url, text, headline, body, createdAt (ISO), lang,
//   author: { name, handle, avatar },
//   media: [{ type: 'photo'|'video'|'gif', url, thumb, width, height, videoUrl, duration }],
//   stats: { likes, reposts, replies, views },
//   quote: { id, url, author, text } | null,
//   source, isSample
// }
function makePost(p) {
  const text = cleanText(p.text);
  const headline = deriveHeadline(text);
  return {
    id: String(p.id),
    url: p.url || `https://x.com/${p.author?.handle || 'i'}/status/${p.id}`,
    text,
    headline,
    body: deriveBody(text, headline),
    createdAt: new Date(p.createdAt).toISOString(),
    lang: p.lang || null,
    author: p.author || {},
    media: p.media || [],
    stats: Object.assign({ likes: 0, reposts: 0, replies: 0, views: 0 }, p.stats || {}),
    quote: p.quote || null,
    source: p.source,
    isSample: !!p.isSample,
  };
}

module.exports = { makePost };
