'use strict';
// Search-engine helpers: site names, page titles, topic hubs and structured data (schema.org JSON-LD).
// Everything here only changes what search engines read; nothing calls an outside service.
const cfg = require('./config');
const { excerpt, hasTamil } = require('./text');

const SITE = (process.env.SITE_URL || 'https://vaagaimedia.in/').replace(/\/?$/, '/');
const NAME = 'Vaagai Media';
// "Vaagai News" is the X account's display name, so people search for both.
const ALT_NAMES = ['Vaagai News', 'வாகை மீடியா', 'வாகை நியூஸ்'];
const SUFFIX = ' | Vaagai News';
const LOGO = { '@type': 'ImageObject', url: SITE + 'img/vaagai-logo.png', width: 300, height: 227 };
const ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX = 'noindex, follow';

const abs = (p) => SITE + String(p || '').replace(/^\//, '');
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const ORG = {
  '@type': 'NewsMediaOrganization',
  '@id': SITE + '#organization',
  name: NAME,
  alternateName: ALT_NAMES,
  url: SITE,
  logo: LOGO,
  sameAs: ['https://x.com/' + cfg.handle],
};
const ORG_REF = { '@id': ORG['@id'] };

// ---------- topic hubs: evergreen pages for the searches people make most ----------
// A post joins a topic when its text matches. Pages are rebuilt every run, newest first.
const TOPICS = [
  {
    slug: 'vandalur-tiger',
    name: 'Vandalur Tiger',
    taName: 'வண்டலூர் புலி',
    color: '#e8590c',
    // Only the escape story: posts from the day the tiger got out (5 Dec 2026) that mention Vandalur, the rescue
    // team's Kumki elephants, or a missing / captured tiger. Older Vandalur Zoo posts (safari repairs) stay out.
    since: '2026-12-05T00:00:00Z',
    pinned: true,
    title: 'Vandalur Tiger News Today: Escaped Tiger Search, Rescue and Latest Updates',
    desc: 'Live updates on the tiger that escaped from the Vandalur zoo rescue centre near Chennai: search operation, drones, Kumki elephants, forest officials, restrictions and capture news, from Vaagai News.',
    intro: 'Every Vaagai News update on the Vandalur tiger, the escaped tiger search near Chennai, newest first.',
    re: [
      /\bvandalur\b/i,
      /வண்டலூர்/u,
      /\b(?:missing|escaped|elusive|rescued|captured|tranquili[sz]ed)\s+tiger\b|\btiger\s+(?:captured|rescued|tranquili[sz]ed)\b/i,
      /\bkumki\b|கும்கி/iu,
    ],
  },
  {
    slug: 'cm-vijay',
    name: 'CM Joseph Vijay',
    taName: 'முதல்வர் விஜய்',
    color: '#d10069',
    title: 'CM Joseph Vijay News Today: Latest Updates on Chief Minister Vijay',
    desc: 'Latest news on Tamil Nadu Chief Minister C. Joseph Vijay: government decisions, TVK, speeches, visits and photos, updated through the day by Vaagai News.',
    intro: 'Every Vaagai News story about Tamil Nadu Chief Minister C. Joseph Vijay, newest first.',
    re: [
      /\b(?:cm|chief\s+minister|c\.?\s*m\.?)\s+(?:c\.\s*)?(?:joseph\s+)?vijay\b/i,
      /\bjoseph\s+vijay\b/i,
      /\bvijay\b[^.!?\n]{0,60}\btvk\b|\btvk\b[^.!?\n]{0,60}\bvijay\b/i,
      /(?:முதல்வர்|முதலமைச்சர்)\s*(?:ஜோசப்\s*)?விஜய்/u,
    ],
  },
  {
    slug: 'chennai',
    name: 'Chennai',
    taName: 'சென்னை',
    color: '#0a6cff',
    title: 'Latest Chennai News Today: Breaking News and Updates',
    desc: 'Latest Chennai news today: city updates, politics, weather, traffic, crime and events from Chennai, Tamil Nadu, updated through the day by Vaagai News.',
    intro: 'Every Vaagai News story from Chennai, newest first.',
    re: [/\bchennai\b/i, /\bmadras\b/i, /சென்னை/u],
  },
];
const topicBySlug = Object.fromEntries(TOPICS.map((t) => [t.slug, t]));
const inTopic = (t, p) => {
  if (t.since && !(new Date(p.createdAt) >= new Date(t.since))) return false;
  const s = (p.text || '') + ' ' + (p.quote?.text || ''); return t.re.some((r) => r.test(s));
};
const topicsOf = (p) => TOPICS.filter((t) => inTopic(t, p));

// ---------- titles and descriptions ----------
const CAT_TITLES = {
  'tamil-nadu': ['Latest Tamil Nadu News Today', 'Latest Tamil Nadu news today: politics, government, Chennai, districts and people, updated through the day by Vaagai News.'],
  india: ['India News Today', 'Latest India news today with a Tamil Nadu view, updated through the day by Vaagai News.'],
  politics: ['Tamil Nadu Politics News Today', 'Latest Tamil Nadu political news: TVK, DMK, AIADMK, BJP, Congress, the Chief Minister and the Assembly, from Vaagai News.'],
  automobile: ['Automobile News Today: Cars, Bikes & EVs', 'Latest car, bike and electric vehicle news, launches and prices, with a Tamil Nadu view, from Vaagai News.'],
  energy: ['Energy & Power News Today', 'Latest power, electricity, solar and energy news from Tamil Nadu and India, updated through the day by Vaagai News.'],
  'culture-heritage': ['Tamil Culture & Heritage News', 'Tamil culture, temples, archaeology, festivals and heritage news from Tamil Nadu, updated through the day by Vaagai News.'],
  defense: ['Defence News Today', 'Latest India defence, army, navy and air force news from Vaagai News.'],
  space: ['Space News Today: ISRO and Beyond', 'Latest ISRO, satellite, rocket and space news from India and the world, from Vaagai News.'],
  jobs: ['Jobs & Careers News Today', 'Latest jobs, recruitment, vacancies and employment news from Tamil Nadu and India, from Vaagai News.'],
  'interesting-viral': ['Interesting & Viral News Today', 'Viral videos, world records and interesting stories from Tamil Nadu and around the world, from Vaagai News.'],
  cinema: ['Tamil Cinema News Today', 'Latest Tamil cinema and Kollywood news, film updates and star news from Vaagai News.'],
};
function categoryTitle(c, page = 1) {
  const t = CAT_TITLES[c.slug];
  const base = t ? t[0] : `${c.fullName || c.name} News`;
  return base + (page > 1 ? ` (Page ${page})` : '') + SUFFIX;
}
function categoryDesc(c) {
  const t = CAT_TITLES[c.slug];
  return t ? t[1] : `Latest ${String(c.fullName || c.name).toLowerCase()} news from Tamil Nadu, India and the world, updated through the day by Vaagai News (Vaagai Media).`;
}
const HOME_TITLE = 'Vaagai News: Latest Chennai & Tamil Nadu News Today | Vaagai Media';
const HOME_DESC = 'Vaagai News (Vaagai Media, வாகை மீடியா): latest Chennai and Tamil Nadu news today, CM Joseph Vijay updates, politics, cinema and India news, updated every 15 minutes.';

// Alt text for a story photo: the headline says what the picture is about.
// Text for a description: no leading emoji or symbols.
const clean = (s) => String(s || '').replace(/^[^\p{L}\p{N}"'(]+/u, '').trim();
const alt = (p, i = 0, n = 1) => excerpt(p.headline || '', 120) + (n > 1 ? ` (photo ${i + 1} of ${n})` : '');

// ---------- structured data ----------
function homeLd() {
  return ld({ '@context': 'https://schema.org', '@graph': [
    ORG,
    { '@type': 'WebSite', '@id': SITE + '#website', url: SITE, name: NAME, alternateName: ALT_NAMES.concat('vaagaimedia.in'), publisher: ORG_REF, inLanguage: ['en', 'ta'],
      potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: SITE + 'search/?q={search_term_string}' }, 'query-input': 'required name=search_term_string' } },
  ] });
}

function breadcrumbs(items) {
  return { '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })) };
}

function listLd({ name, path, crumbs, posts }) {
  return ld({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': abs(path), url: abs(path), name, isPartOf: { '@id': SITE + '#website' }, publisher: ORG_REF,
      mainEntity: { '@type': 'ItemList', itemListElement: posts.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(`/post/${p.id}/`) })) } },
    breadcrumbs(crumbs),
  ] });
}

function articleLd({ p, cat, images }) {
  const url = abs(`/post/${p.id}/`);
  return ld({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'NewsArticle', '@id': url + '#article', mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      headline: excerpt(p.headline, 110), description: excerpt(clean(p.text), 200), articleBody: p.text,
      datePublished: p.createdAt, dateModified: p.updatedAt || p.createdAt, inLanguage: hasTamil(p.text) ? 'ta' : 'en',
      image: images.length ? images.map((m) => ({ '@type': 'ImageObject', url: m.url, ...(m.width ? { width: m.width, height: m.height } : {}) })) : [SITE + 'img/og-default.png'],
      author: { '@type': 'Organization', name: NAME, url: SITE }, publisher: { '@type': 'NewsMediaOrganization', '@id': ORG['@id'], name: NAME, logo: LOGO },
      articleSection: cat.name, isAccessibleForFree: true, sameAs: p.url, about: topicsOf(p).map((t) => ({ '@type': 'Thing', name: t.name })) },
    breadcrumbs([['Home', '/'], [cat.name, `/category/${cat.slug}/`], [excerpt(p.headline, 80), `/post/${p.id}/`]]),
  ] });
}

module.exports = { clean, SITE, NAME, ALT_NAMES, SUFFIX, ROBOTS, NOINDEX, TOPICS, topicBySlug, inTopic, topicsOf, categoryTitle, categoryDesc, HOME_TITLE, HOME_DESC, alt, abs, homeLd, listLd, articleLd };
