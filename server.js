'use strict';
// Vaagai Media - local news site built from the @vaagaimedia X account.
// Zero npm dependencies: Node's http module + an in-process scheduler (setInterval).
const http = require('http');
const fs = require('fs');
const path = require('path');
const cfg = require('./lib/config');
const store = require('./lib/store');
const categories = require('./lib/categories');
const classifier = require('./lib/classifiers');
const fetcher = require('./lib/fetcher');

store.load();
// Re-derive headline/body on start so headline rule changes apply to stored posts too.
{ const { deriveHeadline, deriveBody } = require('./lib/text'); for (const p of store.all()) { p.headline = deriveHeadline(p.text); p.body = deriveBody(p.text, p.headline); } }
categories.load();
categories.watch();
// Re-categorize everything when the keyword file changes (on start or live edit).
function syncRules() {
  const h = categories.get().hash;
  if (store.meta().rulesHash !== h) { store.reclassifyAll(classifier.classify); store.meta({ rulesHash: h }); console.log('[categories] re-categorized all posts with rules', h); }
}
syncRules();
categories.onChange(syncRules);

const PUBLIC = path.join(__dirname, 'public');
const pages = require('./lib/pages');
const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8' };

function send(res, code, body, type = 'text/html; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': type.startsWith('text/html') || type.includes('json') ? 'no-store' : 'public, max-age=86400', ...extra });
  res.end(body);
}
const json = (res, obj, code = 200) => send(res, code, JSON.stringify(obj, null, 2), 'application/json; charset=utf-8');
const notFound = (res) => send(res, 404, pages.notFound());

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = decodeURIComponent(url.pathname);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const posts = store.all();
    let mm, html;

    if (p === '/') return send(res, 200, pages.home());
    if ((mm = p.match(/^\/category\/([a-z-]+)\/?$/))) return (html = pages.category(mm[1], page)) ? send(res, 200, html) : notFound(res);
    if ((mm = p.match(/^\/topic\/([a-z-]+)\/?$/))) return (html = pages.topic(mm[1], page)) ? send(res, 200, html) : notFound(res);
    if (p === '/awards') { res.writeHead(301, { location: '/awards/' }); return res.end(); }
    if (p === '/awards/') return send(res, 200, fs.readFileSync(path.join(PUBLIC, 'awards', 'index.html')));
    if (p === '/latest') return send(res, 200, pages.latest(page));
    if (p === '/search') return send(res, 200, pages.search(url.searchParams.get('q'), page));
    if ((mm = p.match(/^\/post\/([\w-]+)\/?$/))) return (html = pages.article(mm[1])) ? send(res, 200, html) : notFound(res);

    // JSON API
    if (p === '/api/status') return json(res, { ...store.meta(), total: posts.length, counts: pages.counts(posts), classifier: classifier.name, scheduler: fetcher.status(), intervalMin: cfg.fetchIntervalMin });
    if (p === '/api/posts') {
      const c = url.searchParams.get('category');
      const lim = Math.min(500, parseInt(url.searchParams.get('limit') || '50', 10));
      return json(res, (c ? posts.filter((x) => (x.categories || []).includes(c)) : posts).slice(0, lim));
    }
    if (p === '/api/categories') return json(res, categories.get().list.map(({ enRules, taRules, ...c }) => ({ ...c, count: pages.counts(posts)[c.slug] || 0 })));
    if (p === '/api/refresh' && req.method === 'POST') return json(res, await fetcher.fetchLatest());

    // static
    const file = path.normalize(path.join(PUBLIC, p));
    if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream', p.startsWith('/fonts/') ? { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=31536000, immutable' } : {});
    }
    return notFound(res);
  } catch (e) {
    console.error(e);
    send(res, 500, 'Server error: ' + e.message, 'text/plain');
  }
});

server.listen(cfg.port, () => {
  console.log(`Vaagai Media running at http://localhost:${cfg.port}  (source: ${cfg.dataSource}, classifier: ${classifier.name})`);
  fetcher.start();
});
process.on('SIGTERM', () => { store.saveNow(); process.exit(0); });
process.on('SIGINT', () => { store.saveNow(); process.exit(0); });
