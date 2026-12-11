'use strict';
const cfg = require('./config');
const daily = require('./daily');
const categories = require('./categories');
const { excerpt, hasTamil } = require('./text');
const seo = require('./seo');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = cfg.displayTz;
const tzLabel = TZ === 'Asia/Kolkata' ? 'IST' : TZ === 'Asia/Kuwait' ? 'AST' : TZ;

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
const fmtDateTime = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ' + tzLabel;
function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
  return fmtDate(iso);
}
const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n || 0));

// pbs.twimg.com images accept ?name=small|medium|large|orig
function img(url, size = 'medium') {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.hostname === 'pbs.twimg.com') { u.searchParams.set('name', size); if (!u.searchParams.has('format') && /\.(jpg|png|webp)$/.test(u.pathname)) { /* keep */ } }
    return u.toString();
  } catch { return url; }
}

const cat = (slug) => categories.get().bySlug[slug] || { slug, name: slug, taName: '', color: '#444' };
const lang = (s) => (hasTamil(s) ? ' lang="ta"' : '');
const postUrl = (p) => `/post/${p.id}`;
const cover = (p) => p.media?.[0] || p.quote?.media?.[0] || null;

function kicker(p, withTa = false) {
  const c = cat(p.category);
  return `<a class="kicker" style="--c:${c.color}" href="/category/${c.slug}">${esc(c.name)}${withTa && c.taName ? ` <span lang="ta" class="kicker-ta">${esc(c.taName)}</span>` : ''}</a>`;
}

function thumb(p, size = 'small', cls = 'thumb') {
  const m = cover(p);
  const c = cat(p.category);
  if (!m || !m.thumb) return `<div class="${cls} ph" style="--c:${c.color}"><span class="ph-label">${esc(c.name)}</span></div>`;
  const play = m.type === 'video' || m.type === 'gif' ? `<span class="play" aria-label="Video"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>` : '';
  return `<div class="${cls}" style="--c:${c.color}"><img src="${esc(img(m.thumb, size))}" alt="${esc(seo.alt(p))}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('ph');this.remove()">${play}</div>`;
}

const hl = (p, tag = 'h3', cls = '') => `<${tag} class="hl ${cls}" style="--c:${cat(p.category).color}"${lang(p.headline)}><a href="${postUrl(p)}">${esc(p.headline)}</a></${tag}>`;
const meta = (p) => `<div class="meta"><time datetime="${p.createdAt}" data-ago>${esc(ago(p.createdAt))}</time>${p.stats?.views ? `<span>· ${compact(p.stats.views)} views</span>` : ''}${cover(p)?.type === 'video' ? '<span>· Video</span>' : ''}</div>`;

// ---------- layout ----------
// One icon per category slug (inline SVG sprite, drawn once per page).
const ICONS = {
  'tamil-nadu': '<path d="M3 9l9-5 9 5z"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
  india: '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/><circle cx="11" cy="8" r="1.4"/>',
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  politics: '<path d="M4 12h16v8H4z"/><path d="M8 12V4h8v8"/><path d="M10 8l1.5 1.5L14 7"/>',
  business: '<path d="M4 19h16"/><path d="M6 15l4-4 3 3 5-6"/><path d="M14 8h4v4"/>',
  technology: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  sports: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/><path d="M12 3v4M21 10l-5 0M3 10h5M7.5 19l2-4.5M16.5 19l-2-4.5"/>',
  cinema: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  health: '<path d="M12 20.5s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8 2.5c0 5.8-8 10.4-8 10.4z"/><path d="M6 12h3l1.5-2.5 2 5L14 12h4"/>',
  education: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  crime: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16v.5"/>',
  weather: '<path d="M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-1 9z"/><path d="M9 21l1-2M13 21l1-2"/>',
  infrastructure: '<path d="M8 3L5 21M16 3l3 18M12 4v3M12 11v3M12 18v3"/>',
  lifestyle: '<path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7z"/>',
  food: '<path d="M3 12h18a9 9 0 0 1-18 0z"/><path d="M8 8c0-2 2-2 2-4M12 8c0-2 2-2 2-4M16 8c0-2 2-2 2-4"/>',
  automobile: '<path d="M3 16v-4l2-5h14l2 5v4z"/><path d="M3 12h18M7 16v2M17 16v2"/><circle cx="7.5" cy="13.5" r=".6"/><circle cx="16.5" cy="13.5" r=".6"/>',
  energy: '<path d="M13 2L5 14h6l-1 8 9-13h-6z"/>',
  'culture-heritage': '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z"/>',
  defense: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8l1.2 2.4 2.6.4-1.9 1.8.5 2.6L12 14l-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z"/>',
  space: '<circle cx="12" cy="12" r="3.2"/><path d="M4 18c-1.5-3 2-9 9-12M20 6c1.5 3-2 9-9 12" transform="rotate(25 12 12)"/><path d="M18 4v2M17 5h2M5 18v2M4 19h2"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18M11 13v2h2v-2"/>',
  'interesting-viral': '<path d="M12 21c-4.5 0-7-3-7-6.5 0-3 2-4.5 3-7 1 1.5 2 2 3 2 0-3 1-5 3-6.5.5 3.5 4 5.5 4 10.5 0 4-2.5 7.5-6 7.5z"/><path d="M12 21c-1.8 0-3-1.2-3-3 0-1.6 1.2-2.4 1.8-3.6.8.8 1.2 1.2 1.8 1.2.3-.7.4-1.2.6-1.8 1 1 1.8 2 1.8 4.2 0 1.8-1.2 3-3 3z"/>',
};
// Category colours are picked for white pages; on the dark footer, very dark ones (black, navy, olive) are shown white.
const onDark = (hex) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.12 ? '#fff' : hex;
};
const sprite = () => `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(ICONS).map(([k, v]) => `<symbol id="ic-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${v}</symbol>`).join('')}
<symbol id="ic-tag" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/></symbol>
<symbol id="ic-x" viewBox="0 0 24 24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></symbol>
<symbol id="ic-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></symbol>
<symbol id="ic-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></symbol>
<symbol id="ic-trophy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v3M8 21h8M9 21l1-4h4l1 4"/></symbol>
<symbol id="ic-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></symbol>
</defs></svg>`;
const icon = (slug, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#ic-${ICONS[slug] ? slug : 'tag'}"/></svg>`;

function ticker(items) {
  if (!items?.length) return '';
  const row = items.map((p) => `<a href="/post/${esc(p.id)}"${lang(p.headline)}><i style="--c:${esc(cat(p.category).color)}"></i>${esc(excerpt(p.headline, 110))}</a>`).join('');
  return `<div class="ticker" aria-label="Latest headlines"><div class="wrap tk-in"><span class="tk-tag">Latest</span><div class="tk-view"><div class="tk-track">${row}<span aria-hidden="true" class="tk-dup">${row}</span></div></div></div></div>`;
}

function layout({ title, body, active = '', meta: m, desc, image, path: pth, noReferrer = false, robots = seo.ROBOTS, head = '' }) {
  const cats = categories.get().list;
  const now = new Date();
  const en = now.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const ta = now.toLocaleDateString('ta-IN', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const sample = m.isSample ? `<div class="sample-banner" role="alert"><strong>Sample data</strong> — no live X source is reachable right now, so these are placeholder posts, not real news.</div>` : '';
  const site = (process.env.SITE_URL || '').replace(/\/?$/, '/');
  const d = desc || seo.HOME_DESC;
  const canonical = process.env.SITE_URL && pth != null ? site + pth.replace(/^\//, '') : '';
  const ogImg = image || (process.env.SITE_URL ? site + 'img/og-default.png' : '');
  const awards = cfg.awardsUrl;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${noReferrer ? '<meta name="referrer" content="no-referrer">' : ''}
<title>${esc(title)}</title><meta name="description" content="${esc(d)}"><meta name="robots" content="${esc(robots)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta property="og:site_name" content="Vaagai Media"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(d)}"><meta property="og:type" content="${image ? 'article' : 'website'}">${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
<meta name="twitter:card" content="${ogImg ? 'summary_large_image' : 'summary'}"><meta name="twitter:site" content="@${esc(cfg.handle)}">
<link rel="preload" href="/fonts/playfair-display-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/inter-variable-latin.woff2" as="font" type="font/woff2" crossorigin>
${head}<link rel="stylesheet" href="/css/site.css?v=${m.assetV}"><link rel="icon" href="/img/vaagai-logo.svg" type="image/svg+xml"><link rel="alternate icon" href="/img/favicon.png" type="image/png"><meta name="theme-color" content="#ffffff">
</head><body data-tz="${esc(TZ)}">
${sprite()}${sample}
<div class="topbar"><div class="wrap topbar-in">
  <div class="dates"><span class="d-en">${esc(en)}</span><span class="sep"></span><span class="d-ta" lang="ta">${esc(ta)}</span></div>
  <div class="live"><span class="dot${m.isSample ? ' off' : ''}"></span>${m.isSample ? 'Sample mode' : `Live from <a href="https://x.com/${cfg.handle}" target="_blank" rel="noopener">@${cfg.handle}</a>`}${m.lastFetch ? ` <span class="upd">· updated <time datetime="${m.lastFetch}" data-ago>${esc(ago(m.lastFetch))}</time></span>` : ''}</div>
</div></div>
<header class="masthead"><div class="wrap">
  <div class="mast-in">
    <button class="icon-btn menu-btn" aria-label="Menu" onclick="document.body.classList.toggle('nav-open')"><svg class="ic"><use href="#ic-menu"/></svg></button>
    <div class="mast-l" aria-hidden="true"></div>
    <a class="brand" href="/" aria-label="Vaagai Media home"><img class="logo" src="/img/vaagai-logo.svg" alt="Vaagai Media logo" width="90" height="68"><span class="brand-name">Vaagai <em>Media</em></span></a>
    <div class="mast-r">
      <form class="search" action="/search" role="search"><input name="q" placeholder="Search news…" aria-label="Search"><button aria-label="Search"><svg class="ic"><use href="#ic-search"/></svg></button></form>
      ${awards ? `<a class="vote-pill" href="${esc(awards)}"><svg class="ic"><use href="#ic-trophy"/></svg>Vaagai Awards</a>` : ''}
    </div>
  </div>
  <div class="edition"><span lang="ta">வாகை மீடியா</span><span class="ed-mid">Tamil Nadu · India · World</span><span aria-hidden="true"></span></div>
</div></header>
<nav class="topnav" aria-label="Categories"><div class="wrap nav-in">
  <a href="/" class="${active === 'home' ? 'on' : ''}">Home</a>
  ${seo.TOPICS.filter((t) => t.pinned).map((t) => `<a href="/topic/${t.slug}/" class="${active === 'topic-' + t.slug ? 'on' : ''}" style="--c:${t.color}">${esc(t.name)}</a>`).join('')}
  ${cats.map((c) => `<a href="/category/${c.slug}" class="${active === c.slug ? 'on' : ''}" style="--c:${c.color}">${esc(c.name)}</a>`).join('')}
</div></nav>
${ticker(m.ticker)}
<main class="wrap">${body}</main>
<footer class="footer">
  <div class="tapes" aria-hidden="true"><div class="tape t1"><div class="tape-track">${Array(4).fill(cats.map((c) => `<span>${esc(c.name)}</span>`).join('')).join('')}</div></div><div class="tape t2"><span class="tape-live">LIVE</span><div class="tape-track">${Array(4).fill(['Vaagai Media', 'Hear People’s Voice', 'Live from @' + cfg.handle, 'Tamil Nadu · India · World'].map((x) => `<span>${esc(x)}</span>`).join('')).join('')}</div></div></div>
  <div class="wrap foot-in">
  <div><a class="brand small" href="/"><img class="logo" src="/img/vaagai-logo.svg" alt="Vaagai Media logo" width="90" height="68"><span class="brand-name">Vaagai <em>Media</em></span></a>
    <a class="xfollow" href="https://x.com/${cfg.handle}" target="_blank" rel="noopener"><svg class="ic"><use href="#ic-x"/></svg>Follow @${cfg.handle}</a></div>
  <div class="foot-cats">${cats.map((c) => `<a href="/category/${c.slug}"><svg class="ic" style="color:${onDark(c.color)}"><use href="#ic-${ICONS[c.slug] ? c.slug : 'tag'}"/></svg>${esc(c.name)} <span lang="ta">${esc(c.taName)}</span></a>`).join('')}</div>
  <div class="foot-cats foot-topics">${seo.TOPICS.map((t) => `<a href="/topic/${t.slug}/">${esc(t.name)} news <span lang="ta">${esc(t.taName)}</span></a>`).join('')}<a href="/category/tamil-nadu/">Tamil Nadu news</a><a href="/voice/">People’s Voice <span lang="ta">மக்கள் குரல்</span></a><a href="/rajinikanth/">Rajinikanth Games <span lang="ta">தலைவர் விளையாட்டுகள்</span></a></div>
  <div class="muted small-print">&copy; ${now.toLocaleDateString('en-US', { timeZone: TZ, year: 'numeric' })} Vaagai Media. All rights reserved.</div>
</div></footer>
<script src="/js/site.js?v=${m.assetV}" defer></script>
</body></html>`;
}

// ---------- components ----------
function chips(counts) {
  const cats = categories.get().list;
  return `<section class="chips-wrap" aria-label="Browse categories"><button class="chip-arrow left" data-scroll="-1" aria-label="Scroll left">‹</button>
  <div class="chips" data-scroller>${cats.map((c) => `<a class="chip" style="--c:${c.color}" href="/category/${c.slug}"><span class="chip-ic">${icon(c.slug)}</span><span class="chip-tx"><span class="chip-en">${esc(c.name)}</span><span class="chip-ta" lang="ta">${esc(c.taName)}</span></span><span class="chip-n">${counts[c.slug] || 0}</span></a>`).join('')}</div>
  <button class="chip-arrow right" data-scroll="1" aria-label="Scroll right">›</button></section>`;
}

function awardsBand() {
  if (!cfg.awardsUrl) return '';
  return `<section class="awards" aria-label="Vaagai Awards 2026">
    <div class="aw-blobs" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="aw-text"><span class="hand">your vote, your voice</span>
      <h2>Vaagai <span class="mk">Awards</span> 2026</h2>
      <p>Vote for Tamil X's favourites across cinema, music, politics and the accounts that make you laugh. Live results after you vote.</p>
      <div class="aw-cta"><a class="btn-mag" href="${esc(cfg.awardsUrl)}">Cast your vote <svg class="ic"><use href="#ic-arrow"/></svg></a><span class="aw-note">One vote per device in each category</span></div></div>
    <div class="aw-stk" aria-hidden="true"><span class="st s1"><svg class="ic"><use href="#ic-trophy"/></svg></span><span class="st s2"><svg class="ic"><use href="#ic-cinema"/></svg></span><span class="st s3"><svg class="ic"><use href="#ic-politics"/></svg></span></div>
  </section>`;
}

function topStory(p) {
  return `<article class="ts">${'<div class="ts-text">' + kicker(p) + hl(p, 'h3') + meta(p) + '</div>'}<a href="${postUrl(p)}" tabindex="-1">${thumb(p, 'small', 'thumb sq')}</a></article>`;
}

function hero(p) {
  const m = cover(p);
  return `<article class="hero">
    <a href="${postUrl(p)}" class="hero-media" tabindex="-1">${thumb(p, 'medium', 'thumb wide')}</a>
    ${kicker(p)}${hl(p, 'h2', 'hero-hl')}
    ${p.body ? `<p class="dek"${lang(p.body)}>${esc(excerpt(p.body, 420))}</p>` : ''}
    ${meta(p)}
  </article>`;
}

function latestItem(p, i) {
  return `<article class="li">${i === 0 ? `<a href="${postUrl(p)}" tabindex="-1">${thumb(p, 'medium', 'thumb wide')}</a>` : ''}${kicker(p)}${hl(p, 'h3')}${i === 0 && p.body ? `<p class="dek sm"${lang(p.body)}>${esc(excerpt(p.body, 160))}</p>` : ''}${meta(p)}</article>`;
}

function carouselCard(p) {
  return `<article class="cc"><a href="${postUrl(p)}">${thumb(p, 'medium', 'thumb cc-img')}<div class="cc-shade"></div>
    <div class="cc-body"><span class="cc-cat" style="--c:${cat(p.category).color}">${esc(cat(p.category).name)}</span><h3${lang(p.headline)}>${esc(p.headline)}</h3><p${lang(p.body)}>${esc(excerpt(p.body, 90))}</p></div></a></article>`;
}

function popCard(p) {
  return `<article class="pc"><a href="${postUrl(p)}" tabindex="-1">${thumb(p, 'small', 'thumb wide')}</a>
    <div class="pc-body">${kicker(p)}${hl(p, 'h3')}<p class="dek sm"${lang(p.body)}>${esc(excerpt(p.body, 90))}</p></div>
    <div class="pc-foot"><span class="avatar">${p.author?.avatar ? `<img src="${esc(p.author.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span><span><b>${esc(p.author?.name || 'Vaagai Media')}</b><small>${esc(fmtDate(p.createdAt))}</small></span><span class="pc-stat">${compact(p.stats?.views)} views</span></div></article>`;
}

function card(p) {
  return `<article class="card"><a href="${postUrl(p)}" tabindex="-1">${thumb(p, 'small', 'thumb wide')}</a>${kicker(p)}${hl(p, 'h3')}<p class="dek sm"${lang(p.body)}>${esc(excerpt(p.body, 120))}</p>${meta(p)}</article>`;
}

function sectionHead(title, href, ta) {
  return `<div class="sec-head"><h2><span class="mk">${esc(title)}</span>${ta ? ` <span class="ta" lang="ta">${esc(ta)}</span>` : ''}</h2><span class="rule"></span>${href ? `<a class="more" href="${href}">View all <svg class="ic"><use href="#ic-arrow"/></svg></a>` : ''}</div>`;
}

function carousel(id, title, items, render, cls) {
  if (!items.length) return '';
  return `<section class="rowsec ${cls}">
    <div class="sec-head"><h2>${esc(title)}</h2><span class="rule"></span><div class="arrows"><button data-target="${id}" data-scroll="-1" aria-label="Previous">‹</button><button data-target="${id}" data-scroll="1" aria-label="Next">›</button></div></div>
    <div class="track" id="${id}" data-scroller>${items.map(render).join('')}</div></section>`;
}

// ---------- pages ----------
// "Yesterday in 3": swipeable flashcards of yesterday's most-viewed posts.
function yesterday3({ key, isYesterday, posts }) {
  if (!posts.length) return '';
  const date = new Date(key + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  const EYE = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  const cards = posts.map((p, i) => {
    const c = cat(p.category);
    return `<article class="y3-card" style="--c:${c.color}"><a class="y3-link" href="${postUrl(p)}">
      <div class="y3-media">${thumb(p, 'medium', 'thumb wide')}<span class="y3-rank" aria-label="Number ${i + 1}">#${i + 1}</span></div>
      <div class="y3-body"><span class="y3-cat">${esc(c.name)}</span><h3${lang(p.headline)}>${esc(p.headline)}</h3>
      <div class="y3-stats">${p.stats?.views ? `<span title="Views on X"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${EYE}</svg><b>${compact(p.stats.views)}</b> views</span>` : ''}<span class="y3-go">Read <svg class="ic"><use href="#ic-arrow"/></svg></span></div></div>
    </a></article>`;
  }).join('');
  return `<section class="y3" aria-label="${isYesterday ? 'Yesterday' : date}: top ${posts.length} most viewed">
    <div class="y3-head"><h2><span class="mk">${isYesterday ? 'Yesterday in 3' : 'Top 3 · ' + esc(date)}</span> <span class="ta" lang="ta">${isYesterday ? 'நேற்றைய டாப் 3' : 'டாப் 3'}</span></h2>
      <div class="arrows"><button data-target="y3" data-scroll="-1" aria-label="Previous card">‹</button><button data-target="y3" data-scroll="1" aria-label="Next card">›</button></div></div>
    <div class="y3-track" id="y3" data-scroller data-dots="y3-dots">${cards}</div>
    <div class="y3-dots" id="y3-dots">${posts.map((p, i) => `<button type="button" data-to="${i}" aria-label="Show card ${i + 1}"${i ? '' : ' class="on" aria-current="true"'}></button>`).join('')}</div>
  </section>`;
}

function home({ posts, counts, m }) {
  const recent = posts.slice(0, 200);
  const dayMs = 86400000;
  const within = (p, d) => Date.now() - new Date(p.createdAt) < d * dayMs;
  const score = (p) => (p.stats?.views || 0) + 40 * (p.stats?.likes || 0) + 80 * (p.stats?.reposts || 0);
  const used = new Set();
  const take = (arr, n) => { const out = []; for (const p of arr) { if (out.length >= n) break; if (!used.has(p.id)) { used.add(p.id); out.push(p); } } return out; };

  let pool = recent.filter((p) => within(p, 2));
  if (pool.length < 10) pool = recent.slice(0, 30);
  // The lead story is always the newest post on X.
  const heroP = take(recent, 1)[0];
  // Yesterday's most-viewed three come next; keep them out of Top Stories so nothing repeats.
  const y3 = daily.topOfDay(posts.filter((p) => p !== heroP));
  y3.posts.forEach((p) => used.add(p.id));
  const tops = take([...pool].sort((a, b) => score(b) - score(a)), 4);
  const latest = take(recent, 6);
  const heroMore = take([...pool].filter(cover).sort((a, b) => score(b) - score(a)), 4);
  const carouselItems = take(recent.filter(cover), 10);
  const popular = [...recent.filter((p) => within(p, 7))].sort((a, b) => score(b) - score(a)).slice(0, 10);

  const sections = categories.get().list.map((c) => {
    const items = posts.filter((p) => (p.categories || [p.category]).includes(c.slug));
    if (!items.length) return '';
    const primaryFirst = [...items].sort((a, b) => (a.category === c.slug ? 0 : 1) - (b.category === c.slug ? 0 : 1) || (a.createdAt < b.createdAt ? 1 : -1));
    const [lead, ...rest] = primaryFirst.slice(0, 5);
    return `<section class="catsec" style="--c:${c.color}">${sectionHead(c.fullName || c.name, '/category/' + c.slug, c.taName)}
      <div class="catsec-grid"><article class="lead"><a href="${postUrl(lead)}" tabindex="-1">${thumb(lead, 'small', 'thumb wide')}</a>${hl(lead, 'h3')}${meta(lead)}</article>
      <ul class="mini">${rest.map((p) => `<li>${hl(p, 'h4')}${meta(p)}</li>`).join('')}</ul></div></section>`;
  }).join('');

  const body = !posts.length ? `<div class="empty"><h2>Fetching the first stories…</h2><p>The server is pulling posts from @${cfg.handle}. Refresh in a few seconds.</p></div>` : `
  ${chips(counts)}
  <section class="front">
    <aside class="col col-top">${sectionHead('Top Stories')}${tops.map(topStory).join('')}</aside>
    <div class="col col-hero">${heroP ? hero(heroP) : ''}${yesterday3(y3)}</div>
    ${heroMore.length ? `<div class="col col-more"><div class="hero-more">${heroMore.map((p) => `<article><a href="${postUrl(p)}" tabindex="-1">${thumb(p, 'small', 'thumb wide')}</a>${kicker(p)}${hl(p, 'h4')}${meta(p)}</article>`).join('')}</div></div>` : ''}
    <aside class="col col-latest">${sectionHead('Latest', '/latest')}${latest.map(latestItem).join('')}</aside>
  </section>
  ${awardsBand()}
  ${carousel('featured', 'In Pictures', carouselItems, carouselCard, 'feat')}
  ${carousel('popular', 'Popular Posts', popular, popCard, 'pop')}
  <div class="catsecs">${sections}</div>`;
  return layout({ title: seo.HOME_TITLE, desc: seo.HOME_DESC, body, active: 'home', meta: m, path: '/', head: seo.homeLd() });
}

function listPage({ title, ta, color, posts, page, perPage, baseUrl, active, m, sidebar, intro, pageTitle, desc, robots, crumb }) {
  const total = posts.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const slice = posts.slice((page - 1) * perPage, page * perPage);
  const [lead, ...rest] = slice;
  const pager = pages > 1 ? `<nav class="pager">${page > 1 ? `<a href="${baseUrl}?page=${page - 1}">← Newer</a>` : '<span></span>'}<span>Page ${page} of ${pages}</span>${page < pages ? `<a href="${baseUrl}?page=${page + 1}">Older →</a>` : '<span></span>'}</nav>` : '';
  const body = `<header class="cat-head" style="--c:${color || '#111'}"><div class="crumbs"><a href="/">Home</a> / ${crumb ? `${crumb} / ` : ''}${esc(title)}</div>
    <h1>${esc(title)}${ta ? ` <span lang="ta">${esc(ta)}</span>` : ''}</h1><p class="muted">${intro || `${total} ${total === 1 ? 'story' : 'stories'}`}</p></header>
    ${!lead ? '<div class="empty"><p>No stories here yet. New posts land here automatically when they match this category.</p></div>' : `
    <div class="cat-layout"><div>
      ${page === 1 ? `<article class="cat-lead"><a href="${postUrl(lead)}" tabindex="-1">${thumb(lead, 'medium', 'thumb wide')}</a><div>${kicker(lead)}${hl(lead, 'h2')}${lead.body ? `<p class="dek"${lang(lead.body)}>${esc(excerpt(lead.body, 260))}</p>` : ''}${meta(lead)}</div></article>` : ''}
      <div class="grid">${(page === 1 ? rest : slice).map(card).join('')}</div>${pager}
    </div><aside class="side">${sidebar || ''}</aside></div>`}`;
  const isSearch = baseUrl === '/search';
  const pth = isSearch ? null : baseUrl + '/' + (page > 1 ? `page/${page}/` : '');
  const head = isSearch ? '' : seo.listLd({ name: pageTitle || title, path: pth, crumbs: [['Home', '/'], [title, baseUrl + '/']], posts: slice });
  return layout({ title: pageTitle || `${title}${page > 1 ? ` (Page ${page})` : ''}${seo.SUFFIX}`, desc, body, active, meta: m, path: pth, robots: isSearch ? seo.NOINDEX : robots, head });
}

function sideList(title, posts) {
  if (!posts.length) return '';
  return `<div class="side-box">${sectionHead(title)}${posts.map((p, i) => `<article class="side-item"><span class="num">${i + 1}</span><div>${kicker(p)}${hl(p, 'h4')}${meta(p)}</div></article>`).join('')}</div>`;
}

function linkify(s) {
  return esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener nofollow">${u.replace(/^https?:\/\//, '').slice(0, 40)}${u.length > 48 ? '…' : ''}</a>`)
    .replace(/(^|\s)#([\p{L}\p{N}_]+)/gu, (_, a, t) => `${a}<a href="https://x.com/hashtag/${encodeURIComponent(t)}" target="_blank" rel="noopener">#${t}</a>`)
    .replace(/(^|\s)@(\w{1,15})/g, (_, a, h) => `${a}<a href="https://x.com/${h}" target="_blank" rel="noopener">@${h}</a>`);
}

function mediaBlock(media, altFor) {
  if (!media?.length) return '';
  const photos = media.filter((x) => x.type === 'photo');
  const vids = media.filter((x) => x.type !== 'photo');
  let out = '';
  for (const v of vids) out += `<figure class="art-video"><video controls preload="metadata" playsinline${v.type === 'gif' ? ' loop muted autoplay' : ''} poster="${esc(img(v.thumb, 'large'))}" src="${esc(v.videoUrl || '')}"></video></figure>`;
  if (photos.length) out += `<div class="art-photos n${Math.min(photos.length, 4)}">${photos.map((ph, i) => `<a href="${esc(img(ph.url, 'orig'))}" target="_blank" rel="noopener"><img src="${esc(img(ph.url, 'large'))}" alt="${esc(altFor ? seo.alt(altFor, i, photos.length) : '')}"${ph.width ? ` width="${+ph.width}" height="${+ph.height}"` : ''} referrerpolicy="no-referrer"></a>`).join('')}</div>`;
  return out;
}

function article({ p, related, latest, m }) {
  const c = cat(p.category);
  const tags = (p.categories || []).map((s) => cat(s)).map((x) => `<a class="tag" style="--c:${x.color}" href="/category/${x.slug}">${esc(x.name)} <span lang="ta">${esc(x.taName)}</span></a>`).join('')
    + seo.topicsOf(p).map((t) => `<a class="tag" style="--c:${t.color}" href="/topic/${t.slug}/">${esc(t.name)} news <span lang="ta">${esc(t.taName)}</span></a>`).join('');
  const body = `<div class="art-layout"><article class="art">
    <div class="crumbs"><a href="/">Home</a> / <a href="/category/${c.slug}">${esc(c.name)}</a></div>
    ${kicker(p, true)}
    <h1 class="art-hl"${lang(p.headline)}>${esc(p.headline)}</h1>
    <div class="byline"><span class="avatar">${p.author?.avatar ? `<img src="${esc(p.author.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
      <div><b>${esc(p.author?.name || 'Vaagai Media')}</b> <span class="muted">@${esc(p.author?.handle || cfg.handle)}</span><br><time class="muted" datetime="${p.createdAt}">${esc(fmtDateTime(p.createdAt))}</time></div>
      <a class="xbtn" href="${esc(p.url)}" target="_blank" rel="noopener"><svg class="ic"><use href="#ic-x"/></svg>View on X</a></div>
    ${mediaBlock(p.media, p)}
    <div class="art-text"${lang(p.text)}>${p.text.split(/\n{2,}/).map((para) => `<p>${linkify(para).replace(/\n/g, '<br>')}</p>`).join('')}</div>
    ${p.quote ? `<blockquote class="quote"><div class="muted">Quoting ${esc(p.quote.author?.name || '')} @${esc(p.quote.author?.handle || '')}</div><p${lang(p.quote.text)}>${linkify(p.quote.text || '')}</p>${mediaBlock((p.quote.media || []).slice(0, 1), p)}<a href="${esc(p.quote.url)}" target="_blank" rel="noopener">Open quoted post →</a></blockquote>` : ''}
    <div class="art-stats">${['views', 'likes', 'reposts', 'replies'].map((k) => `<span><b>${compact(p.stats?.[k])}</b> ${k}</span>`).join('')}</div>
    <div class="tags">${tags}</div>
    <p class="muted small-print">This story was published from a post on X. <a href="${esc(p.url)}" target="_blank" rel="noopener">Read the original post</a>.${p.isSample ? ' <strong>Sample placeholder — not real news.</strong>' : ''}</p>
    ${related.length ? `<section class="related">${sectionHead('More in ' + c.name, '/category/' + c.slug)}<div class="grid g3">${related.map(card).join('')}</div></section>` : ''}
  </article><aside class="side">${sideList('Latest', latest)}</aside></div>`;
  const images = (p.media || []).filter((x) => x.type === 'photo').slice(0, 3).map((x) => ({ url: img(x.url, 'large'), width: x.width, height: x.height }));
  if (!images.length && cover(p)?.thumb) images.push({ url: img(cover(p).thumb, 'large') });
  return layout({ title: `${excerpt(p.headline, 90)}${seo.SUFFIX}`, body, head: seo.articleLd({ p, cat: c, images }), active: c.slug, meta: m, desc: excerpt(seo.clean(p.text), 160), image: cover(p)?.thumb ? img(cover(p).thumb, 'large') : '', path: `/post/${p.id}/`, noReferrer: (p.media || []).some((x) => x.type !== 'photo') });
}

module.exports = { home, listPage, article, sideList, layout, esc };
