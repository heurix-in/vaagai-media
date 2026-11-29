'use strict';
// Clearly-labelled SAMPLE posts used only when no live source works.
// Content is deliberately placeholder ("Sample story ...") so nobody mistakes it for real news.
const { makePost } = require('../lib/normalize');
const cats = ['Tamil Nadu', 'India', 'World', 'Politics', 'Business', 'Technology', 'Sports', 'Cinema', 'Health', 'Education', 'Crime', 'Weather', 'Lifestyle', 'Food'];
const kw = { 'Tamil Nadu': 'Chennai', India: 'India', World: 'global', Politics: 'election', Business: 'market', Technology: 'technology', Sports: 'cricket', Cinema: 'film', Health: 'hospital', Education: 'school', Crime: 'police', Weather: 'rain', Lifestyle: 'travel', Food: 'food' };

async function fetchPage(handle) {
  const now = Date.now();
  const posts = [];
  cats.forEach((c, i) => {
    for (let k = 0; k < 3; k++) {
      const n = i * 3 + k;
      posts.push(makePost({
        id: `sample-${n + 1}`,
        url: `https://x.com/${handle}`,
        text: `[SAMPLE] Sample ${c} story #${k + 1}: placeholder headline for layout testing. This is not real news - it only exists so the ${kw[c]} section has something to show until a live source is connected. சோதனை மாதிரி உரை.`,
        createdAt: now - n * 47 * 60 * 1000,
        lang: 'en',
        author: { name: 'Sample data', handle },
        media: k === 0 ? [{ type: 'photo', url: `https://picsum.photos/seed/vaagai${n}/1200/675`, thumb: `https://picsum.photos/seed/vaagai${n}/600/338` }] : [],
        stats: { likes: 0, reposts: 0, replies: 0, views: 0 },
        source: 'sample', isSample: true,
      }));
    }
  });
  return { posts, nextCursor: null, rawCount: posts.length };
}

module.exports = { name: 'sample', label: 'SAMPLE data (placeholder, not real news)', fetchPage, supportsBackfill: false };
