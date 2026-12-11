#!/usr/bin/env node
'use strict';
// Static build for GitHub Pages (or any static host). Every link is RELATIVE, so the site works under
// https://<user>.github.io/<repo>/ or any other sub-path.
//
//   node scripts/build-static.js [--fetch] [--out dist] [--max-minutes 12]
//
// --fetch  first pulls new posts from the live source (same data layer as the server), backfilling
//          history if it is not complete yet. The previous state is read from data/posts.json, which
//          CI restores from the deployed site's data/posts.json, so no data is committed.
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };

const cfg = require('../lib/config');
const store = require('../lib/store');
const categories = require('../lib/categories');
const classifier = require('../lib/classifiers');
const fetcher = require('../lib/fetcher');
const { deriveHeadline, deriveBody, excerpt } = require('../lib/text');

const OUT = path.resolve(opt('--out', path.join(cfg.root, 'dist')));
const MAX_MS = +opt('--max-minutes', 12) * 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function relLinks(html, depth) {
  const pre = depth ? '../'.repeat(depth) : './';
  return html.replace(/(href|src|action)="\/(?!\/)([^"]*)"/g, (_, attr, p) => {
    if (/\.[a-z0-9]{2,5}(\?|#|$)/i.test(p.split('?')[0]) || /\.[a-z0-9]{2,5}$/i.test(p.split('?')[0])) return `${attr}="${pre}${p}"`;
    let [pathPart, query = ''] = p.split('?');
    pathPart = pathPart.replace(/\/$/, '');
    const pg = (query.match(/(?:^|&)page=(\d+)/) || [])[1];
    let out = pathPart ? pathPart + '/' : '';
    if (pg && +pg > 1) out += `page/${pg}/`;
    return `${attr}="${pre}${out}"`;
  });
}

function write(rel, html) {
  const depth = rel.split('/').length - 1;
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, relLinks(html, depth));
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

(async () => {
  store.load();
  categories.load();
  for (const p of store.all()) { p.headline = deriveHeadline(p.text); p.body = deriveBody(p.text, p.headline); }
  store.reclassifyAll(classifier.classify);
  store.meta({ rulesHash: categories.get().hash });

  if (flag('--fetch')) {
    const t0 = Date.now();
    const r = await fetcher.fetchLatest();
    console.log('[build] fetch:', JSON.stringify(r));
    while (fetcher.status().backfilling && Date.now() - t0 < MAX_MS) await sleep(1000);
    if (fetcher.status().backfilling) console.log('[build] backfill still running; time cap reached, continuing next run');
  }
  store.saveNow();

  const pages = require('../lib/pages');
  const extra = { staticBuild: true, builtAt: new Date().toISOString() };
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  write('index.html', pages.home(extra));
  let n = 1;
  for (const c of categories.get().list) {
    const total = pages.categoryPages(c.slug);
    for (let i = 1; i <= total; i++) { write(i === 1 ? `category/${c.slug}/index.html` : `category/${c.slug}/page/${i}/index.html`, pages.category(c.slug, i, extra)); n++; }
  }
  const seo = require('../lib/seo');
  for (const t of seo.TOPICS) {
    const total = pages.topicPages(t.slug);
    for (let i = 1; i <= total; i++) { write(i === 1 ? `topic/${t.slug}/index.html` : `topic/${t.slug}/page/${i}/index.html`, pages.topic(t.slug, i, extra)); n++; }
  }
  for (let i = 1; i <= pages.latestPages(); i++) { write(i === 1 ? 'latest/index.html' : `latest/page/${i}/index.html`, pages.latest(i, extra)); n++; }
  for (const p of store.all()) { write(`post/${p.id}/index.html`, pages.article(p.id, extra)); n++; }
  // Client-side search (no server on static hosting)
  write('search/index.html', pages.search('', 1, extra).replace('</main>', '<div id="static-search" data-src="../data/search.json"></div></main>'));
  // 404 is served at arbitrary depths, so it uses <base> pointing at the site root (PAGES_BASE, e.g. /vaagai-media/).
  fs.writeFileSync(path.join(OUT, '404.html'), relLinks(pages.notFound(extra), 0).replace('<head>', `<head><base href="${process.env.PAGES_BASE || '/'}">`));

  copyDir(path.join(cfg.root, 'public'), OUT);
  // The Vaagai Awards page is a hand-built static page (public/awards). Give its link preview an absolute image URL.
  const awardsFile = path.join(OUT, 'awards', 'index.html');
  if (process.env.SITE_URL && fs.existsSync(awardsFile)) {
    const site = process.env.SITE_URL.replace(/\/?$/, '/');
    fs.writeFileSync(awardsFile, fs.readFileSync(awardsFile, 'utf8').replace(/content="thumb\.png"/g, `content="${site}awards/thumb.png"`));
  }
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'data', 'posts.json'), fs.readFileSync(cfg.dataFile)); // state for the next CI run
  const cats = categories.get().bySlug;
  fs.writeFileSync(path.join(OUT, 'data', 'search.json'), JSON.stringify(store.all().map((p) => ({
    id: p.id, h: p.headline, t: p.text, d: p.createdAt, c: p.category, cn: cats[p.category]?.name, cc: cats[p.category]?.color,
    i: (p.media?.[0]?.thumb || '').replace('name=orig', 'name=small'), v: p.stats?.views || 0,
  }))));
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  // sitemap.xml (every page, with its photos for Google Images), news-sitemap.xml (last 48 hours, for Google News)
  // and robots.txt. Needs SITE_URL, which CI sets.
  if (process.env.SITE_URL) {
    const site = process.env.SITE_URL.replace(/\/?$/, '/');
    const xml = (v) => String(v).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
    const all = store.all();
    const now = new Date().toISOString();
    const newest = (list) => (list[0] ? list[0].createdAt : now);
    const large = (u) => { try { const x = new URL(u); if (x.hostname === 'pbs.twimg.com') x.searchParams.set('name', 'large'); return x.toString(); } catch { return u; } };
    const photos = (p) => (p.media || []).filter((m) => m.type === 'photo' && m.url).slice(0, 3).map((m) => large(m.url));
    const urls = [['', newest(all)], ['latest/', newest(all)], ['awards/', now], ['voice/', now], ['rajinikanth/', now], ['rajinikanth/thalaivar-decode/', now],
      ...categories.get().list.map((c) => [`category/${c.slug}/`, newest(all.filter((p) => (p.categories || [p.category]).includes(c.slug)))]),
      ...seo.TOPICS.map((t) => [`topic/${t.slug}/`, newest(pages.topicList(t.slug))]),
      ...all.map((p) => [`post/${p.id}/`, p.createdAt, photos(p)])];
    fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.map(([u, d, imgs = []]) => `<url><loc>${xml(site + u)}</loc><lastmod>${new Date(d).toISOString()}</lastmod>${imgs.map((i) => `<image:image><image:loc>${xml(i)}</image:loc></image:image>`).join('')}</url>`).join('\n')}\n</urlset>\n`);
    // Google News only reads stories from the last two days; at most 1000 per file.
    const fresh = all.filter((p) => Date.now() - new Date(p.createdAt) < 2 * 86400000).slice(0, 1000);
    fs.writeFileSync(path.join(OUT, 'news-sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${fresh.map((p) => `<url><loc>${xml(`${site}post/${p.id}/`)}</loc><news:news><news:publication><news:name>${seo.NAME}</news:name><news:language>${/[஀-௿]/.test(p.text) ? 'ta' : 'en'}</news:language></news:publication><news:publication_date>${new Date(p.createdAt).toISOString()}</news:publication_date><news:title>${xml(excerpt(p.headline, 110))}</news:title></news:news></url>`).join('\n')}\n</urlset>\n`);
    fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site}sitemap.xml\nSitemap: ${site}news-sitemap.xml\n`);
  }
  console.log(`[build] wrote ${n + 2} pages, ${store.all().length} posts -> ${OUT} (source: ${store.meta().source})`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
