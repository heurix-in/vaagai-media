'use strict';
// Data-layer entry point. Every source exposes:
//   name, label, supportsBackfill, fetchPage(handle, cursor) -> { posts, nextCursor, rawCount }
// DATA_SOURCE=auto tries: xapi (only if X_BEARER_TOKEN set) -> fxtwitter -> syndication -> sample.
const cfg = require('../lib/config');
const sources = {
  xapi: require('./xApi'),
  fxtwitter: require('./fxtwitter'),
  syndication: require('./syndication'),
  sample: require('./sample'),
};

function chain() {
  if (cfg.dataSource !== 'auto') return [sources[cfg.dataSource]].filter(Boolean);
  return [cfg.bearerToken ? sources.xapi : null, sources.fxtwitter, sources.syndication, sources.sample].filter(Boolean);
}

/** Try sources in order until one returns posts. */
async function fetchFirstWorking(handle, preferred, { allowSample = true } = {}) {
  const errors = [];
  // Placeholder posts are only for a brand-new, empty site. Once real posts exist, a failed fetch keeps
  // them as they are instead of mixing in sample posts.
  const list = chain().filter((s) => allowSample || s.name !== 'sample');
  if (preferred === 'sample') preferred = null; // never "stick" to the sample source
  if (preferred && sources[preferred] && list.includes(sources[preferred])) list.sort((a, b) => (a.name === preferred ? -1 : b.name === preferred ? 1 : 0));
  for (const s of list) {
    try {
      const r = await s.fetchPage(handle);
      if (r.posts.length || s.name === 'sample') return { source: s, ...r, errors };
      errors.push(`${s.name}: 0 posts`);
    } catch (e) { errors.push(`${s.name}: ${e.message}`); }
  }
  throw new Error('All sources failed: ' + errors.join(' | '));
}

module.exports = { sources, chain, fetchFirstWorking };
