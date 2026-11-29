// Screenshots with headless Chrome: node scripts/capture.mjs [baseUrl]
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.argv[2] || 'http://localhost:4300';
const OUT = new URL('../shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
async function shot(name, path, width, full = true, mobile = false) {
  const ctx = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // force lazy images to load
  await page.evaluate(async () => { for (const i of document.querySelectorAll('img[loading=lazy]')) i.loading = 'eager'; await new Promise((r) => setTimeout(r, 2500)); });
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight + ' ' + (f.unicodeRange.includes('B82') ? 'tamil' : 'latin')));
  await page.screenshot({ path: OUT + name, fullPage: full });
  console.log(name, 'fonts loaded:', [...new Set(fonts)].join(', '));
  await ctx.close();
}
await shot('home-desktop-1440.png', '/', 1440);
await shot('home-desktop-1440-fold.png', '/', 1440, false);
await shot('home-mobile-390.png', '/', 390, true, true);
await shot('home-mobile-390-fold.png', '/', 390, false, true);
await shot('category-' + (process.argv[3] || 'politics') + '-desktop.png', '/category/' + (process.argv[3] || 'politics'), 1440);
const first = await (await fetch(BASE + '/api/posts?limit=1')).json();
if (first[0]) await shot('article-desktop.png', '/post/' + first[0].id, 1440);
// an article whose text mixes Tamil + English, to check Tamil rendering in body copy
const all = await (await fetch(BASE + '/api/posts?limit=500')).json();
const ta = all.find((p) => /[\u0B80-\u0BFF]/.test(p.text));
if (ta) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(BASE + '/post/' + ta.id, { waitUntil: 'networkidle' }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.art-text').screenshot({ path: OUT + 'tamil-text-check.png' });
  await ctx.close();
}
await browser.close();
