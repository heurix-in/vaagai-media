'use strict';
const cfg = require('../lib/config');
async function getJson(url, opts = {}) {
  const r = await fetch(url, { headers: { 'user-agent': cfg.userAgent, accept: 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 20000) });
  if (!r.ok) { const e = new Error(`HTTP ${r.status} for ${url.replace(/\?.*/, '')}`); e.status = r.status; throw e; }
  return r.json();
}
async function getText(url, opts = {}) {
  const r = await fetch(url, { headers: { 'user-agent': cfg.userAgent, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 20000) });
  const body = await r.text();
  if (!r.ok) { const e = new Error(`HTTP ${r.status} for ${url.replace(/\?.*/, '')}: ${body.slice(0, 60)}`); e.status = r.status; throw e; }
  return body;
}
module.exports = { getJson, getText };
