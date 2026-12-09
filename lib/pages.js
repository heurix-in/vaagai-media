'use strict';
// Page builders shared by the live server (server.js) and the static build (scripts/build-static.js).
const store = require('./store');
const categories = require('./categories');
const render = require('./render');
const seo = require('./seo');

const assetV = Date.now().toString(36);
function counts(posts) {
  const c = {};
  for (const p of posts) for (const s of p.categories || [p.category]) c[s] = (c[s] || 0) + 1;
  return c;
}
function siteMeta(extra = {}) {
  const all = store.all();
  return { ...store.meta(), total: all.length, assetV, ticker: all.slice(0, 12).map((x) => ({ id: x.id, headline: x.headline, category: x.category })), ...extra };
}
const byViews = (a, b) => (b.stats?.views || 0) - (a.stats?.views || 0);

function home(m) { const posts = store.all(); return render.home({ posts, counts: counts(posts), m: siteMeta(m) }); }

function categoryList(slug) {
  const posts = store.all();
  const list = posts.filter((x) => (x.categories || [x.category]).includes(slug));
  const primary = list.filter((x) => x.category === slug);
  // Stories filed primarily under this category first (newest first), then ones where it is a secondary tag.
  return { posts, list, primary, ordered: [...primary, ...list.filter((x) => x.category !== slug)] };
}
const PER_PAGE = 24;
function category(slug, page = 1, m) {
  const c = categories.get().bySlug[slug];
  if (!c) return null;
  const { posts, list, primary, ordered } = categoryList(slug);
  return render.listPage({ title: c.fullName || c.name, ta: c.taName, color: c.color, posts: ordered, page, perPage: PER_PAGE, baseUrl: `/category/${c.slug}`, active: c.slug, m: siteMeta(m),
    pageTitle: seo.categoryTitle(c, page), desc: seo.categoryDesc(c),
    intro: `${list.length} ${list.length === 1 ? 'story' : 'stories'} · ${primary.length} filed primarily under ${c.name}`,
    sidebar: render.sideList('Most read in ' + c.name, [...primary].sort(byViews).slice(0, 5)) + render.sideList('Latest', posts.filter((x) => !list.includes(x)).slice(0, 5)) });
}
function categoryPages(slug) { return Math.max(1, Math.ceil(categoryList(slug).ordered.length / PER_PAGE)); }

// Topic hubs (lib/seo.js TOPICS): one page per subject people search for, e.g. /topic/cm-vijay/.
function topicList(slug) { const t = seo.topicBySlug[slug]; return t ? store.all().filter((p) => seo.inTopic(t, p)) : []; }
function topic(slug, page = 1, m) {
  const t = seo.topicBySlug[slug];
  if (!t) return null;
  const list = topicList(slug);
  const posts = store.all();
  return render.listPage({ title: t.name + ' News', ta: t.taName, color: t.color, active: 'topic-' + t.slug, posts: list, page, perPage: PER_PAGE, baseUrl: `/topic/${t.slug}`, m: siteMeta(m),
    pageTitle: t.title + (page > 1 ? ` (Page ${page})` : '') + seo.SUFFIX, desc: t.desc, crumb: 'Topics',
    intro: `${t.intro} ${list.length} ${list.length === 1 ? 'story' : 'stories'}.`,
    sidebar: render.sideList('Most read', [...list].sort(byViews).slice(0, 5)) + render.sideList('Latest', posts.filter((x) => !list.includes(x)).slice(0, 5)) });
}
function topicPages(slug) { return Math.max(1, Math.ceil(topicList(slug).length / PER_PAGE)); }

function latest(page = 1, m) {
  const posts = store.all();
  return render.listPage({ title: 'Latest', posts, page, perPage: PER_PAGE, baseUrl: '/latest', m: siteMeta(m),
    pageTitle: 'Latest News Today: Tamil Nadu, Chennai, India' + (page > 1 ? ` (Page ${page})` : '') + seo.SUFFIX, desc: 'All the latest Vaagai News stories, newest first: Tamil Nadu, Chennai, India and world news, updated every 15 minutes.', sidebar: render.sideList('Most read', [...posts].sort(byViews).slice(0, 6)) });
}
function latestPages() { return Math.max(1, Math.ceil(store.all().length / PER_PAGE)); }

function search(q, page = 1, m) {
  const posts = store.all();
  const s = (q || '').trim().toLowerCase();
  const hits = s ? posts.filter((x) => x.text.toLowerCase().includes(s)) : [];
  return render.listPage({ title: `Search: ${s || '…'}`, posts: hits, page, perPage: PER_PAGE, baseUrl: `/search`, m: siteMeta(m) });
}

function article(id, m) {
  const post = store.get(id);
  if (!post) return null;
  const posts = store.all();
  const related = posts.filter((x) => x.id !== post.id && x.category === post.category).slice(0, 6);
  return render.article({ p: post, related, latest: posts.filter((x) => x.id !== post.id).slice(0, 6), m: siteMeta(m) });
}
function notFound(m) { return render.layout({ robots: seo.NOINDEX, title: 'Not found | Vaagai Media', body: '<div class="empty"><h2>Story not found</h2><p><a href="/">Back to the front page</a></p></div>', meta: siteMeta(m) }); }

module.exports = { home, category, categoryPages, topic, topicPages, topicList, latest, latestPages, search, article, notFound, counts, PER_PAGE };
