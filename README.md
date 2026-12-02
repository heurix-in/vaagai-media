# Vaagai Media — vaagaimedia.in, news from @vaagaimedia

Live at **https://vaagaimedia.in** (GitHub Pages, custom domain in `public/CNAME`). The Vaagai Awards poll lives at **/awards/** (`public/awards/index.html`).

A newspaper-style news site that turns every post on the X account **@vaagaimedia** into a news story
(headline, text, photos/video, date, link back to x.com), auto-sorted into 14 categories.
It runs on Node ≥ 18 and has **no npm dependencies**.

## Run

```bash
cd /workspace/vaagai-media
nohup node server.js > server.log 2>&1 &      # or: npm start
open http://localhost:4300
```

Stop it with `pkill -f "node server.js"`. Data is kept in `data/posts.json`.

| URL | What |
|---|---|
| `/` | Front page: date bar (English + Tamil), category chips, Top Stories, hero, Latest, "In Pictures" carousel, Popular Posts, category sections |
| `/category/<slug>` | Category page, e.g. `/category/politics` (24 per page, `?page=2`) |
| `/post/<id>` | Article page (media, full text, stats, "View on 𝕏", related) |
| `/latest`, `/search?q=` | All stories, search |
| `/api/status` | Source, last fetch, counts, backfill progress |
| `/api/posts?category=&limit=` | JSON posts |
| `POST /api/refresh` | Fetch now |

## Data sources (`sources/`)

All sources return the same post shape (see `lib/normalize.js`). Pick one with `DATA_SOURCE`:

| Source | File | Status |
|---|---|---|
| `xapi` | `sources/xApi.js` | Official X API v2. Used automatically if `X_BEARER_TOKEN` is set. |
| `fxtwitter` | `sources/fxtwitter.js` | **Live by default.** Public, no login: `api.fxtwitter.com/2/profile/<handle>/statuses` with cursor paging. The endpoint randomly returns 404 about half the time, so each page retries up to 8 times. |
| `syndication` | `sources/syndication.js` | X embed timeline (`__NEXT_DATA__`). Only shows the latest ~20 posts, and it returned HTTP 429 when tested. It's kept as a fallback. |
| `sample` | `sources/sample.js` | Placeholder posts marked "[SAMPLE]", shown with a yellow **Sample data** banner. Only used if everything else fails. |

`DATA_SOURCE=auto` (the default) tries them in this order: xapi (only if a token is set), fxtwitter, syndication, sample.
Reposts and replies to other accounts are skipped. Duplicates are removed by post id.

### Plug in an X API key

1. `cp .env.example .env` (`.env` is git-ignored, so don't commit it).
2. Set `X_BEARER_TOKEN=...` (a bearer token from an X developer app with read access to user timelines).
3. Restart the server. `/api/status` should now show `"source": "xapi"`. To force it, set `DATA_SOURCE=xapi`.

## Scheduler

`lib/fetcher.js` uses an in-process `setInterval`. It fetches the newest page every `FETCH_INTERVAL_MIN` (15) minutes.
If more than 20 posts arrived since the last run, it pages back until it reaches posts it already has (up to 5 pages).
On first run, a background **backfill** walks older pages (`BACKFILL_DELAY_MS` between pages). Its cursor is saved, so a restart picks up where it stopped.

## Categories

Rules live in **`config/categories.json`**. It's editable and hot-reloaded: save the file and all posts are re-categorized within about 2 seconds.

- Each category has `slug`, `name`, `taName` (the Tamil label), `color`, `weight`, `en` (English keywords) and `ta` (Tamil keywords).
- `en` keywords match whole words or phrases, case-insensitive, and hashtags count. Start a keyword with `=` to make it case-sensitive (`=US`, `=CM`).
- Start a keyword with `~` to mark it **weak**: an ambiguous everyday word (`~baby`, `~court`, `~minister`, `~tender`). A weak word counts half, and a category needs one full point of evidence to win (one strong word, or two weak ones), so one weak word can never decide a story's category on its own. Put specific words (`dengue`, `bail`, `heavy rain`) as strong and generic ones as weak.
- `ta` keywords match as substrings, so stems like `அமைச்சர்` also catch suffixed forms (`~` works here too).
- One mention counts once: if keywords overlap (`CM Joseph Vijay` = `=CM` + `joseph vijay` + `vijay`), only the longest match is counted.
- Scoring: `weight × (1 + log2(evidence))`. The top score becomes the primary category, and up to 3 more become secondary tags, so a story can also appear on other category pages.
  Geographic categories (Tamil Nadu, India, World) have lower weights and a `maxEvidence` cap, so a pile of place names can't outrank a real topic like Politics or Crime.
- If nothing matches, breaking posts (starting with the siren emoji) go to `fallback` (`india`) and plain posts such as quotes and jokes go to `fallbackPlain` (`lifestyle`).
- **Excel library (the easy way to edit rules):** `config/category-rules.xlsx` holds every word, every combination rule ("these words together, any order"), the category list (order, colour, weight), lead titles, settings and example headlines. After editing it, run `npm run rules:import` to rewrite `config/categories.json` and `config/headline-tests.json` from it, then `npm test`. After editing the JSON by hand run `npm run rules:export` to refresh the workbook. `npm test` also fails if the two disagree. Adding a category is a new row in the Categories sheet (give it a slug of lowercase letters and hyphens): pages, menus, footer, search and the sitemap pick it up on the next build; without a drawn icon it gets a generic tag icon.
- **Combination rules** (`rules` in the JSON): a rule fires when the post has at least one word from every group. `decides` fixes the primary category (more groups beat fewer; a tie goes to the category listed first), `strong` adds one full clue, `weak` half a clue. A rule needs two or more groups; a single word belongs in the category's word list.
- The rules file is validated on every load (unknown category in a rule, duplicate slug, bad colour, missing fallback...). A broken file fails the build with a clear message, so the previous site stays online instead of publishing wrong categories; while the server is running, an invalid edit is ignored and the previous rules stay active.
- **Regression tests:** `npm test` checks `config/headline-tests.json` (example headlines from the workbook, with optional "also acceptable" categories) and `config/classifier-tests.json` (post text -> expected category). When you spot a wrongly categorised post, add it there, fix the keywords, and run the test so it stays fixed.
- **AI hook:** set `CLASSIFIER=ai` and implement `classifyWithModel()` in `lib/classifiers/ai.js`. It falls back to keywords until you do. No paid service is called by default.
- To re-run the classifier by hand: `npm run recategorize`.

## Fonts (self-hosted, OFL, in `public/fonts`)

- Headlines: **Playfair Display** for Latin and **Noto Serif Tamil** for Tamil.
- Body: **Inter** for Latin and **Mukta Malar** for Tamil.

Each role is a single CSS family (`VM Serif`, `VM Sans`), and `unicode-range` picks the Latin or Tamil file glyph by glyph.
Latin and Tamil faces share identical weight ranges. Chrome only combines faces with identical descriptors, so without this, 400-weight Tamil fell back to a system font.

## Screenshots

`node scripts/capture.mjs` uses headless Chrome through playwright-core and writes to `shots/`.

## GitHub Pages (static, auto-updating)

- To build locally: `bash scripts/fetch-fonts.sh && node scripts/build-static.js --fetch --out dist`. This pre-renders the home page, every category page, every article and the latest pages, and adds a client-side search. All links are relative, so it works under `/<repo>/`.
- `.github/workflows/pages.yml` runs every 15 minutes, on manual dispatch and on push. Each run:
  1. Restores the previous `data/posts.json` from the live site.
  2. Fetches new posts through the same no-login FxTwitter route and re-categorizes them.
  3. Rebuilds the site and deploys it with `actions/deploy-pages`.
  No data or fonts are committed: fonts come from Fontsource at build time.
- To publish once with a gh login, run `bash scripts/publish-pages.sh`. It creates the public repo, pushes, enables Pages with the GitHub Actions source and starts the workflow.
- To switch to the official X API in CI, add an `X_BEARER_TOKEN` **repository secret**. Never commit it.

## Vaagai Awards

`/awards/` currently shows a "coming soon" page (`public/awards/index.html`). The full poll (categories, voting, ballot card) is kept in `drafts/awards-poll/` and is not deployed; copy it to `public/awards/` once the categories are final and a voting backend is ready.

## Search engines (SEO)

All search settings live in **`lib/seo.js`**: page titles and descriptions, the site's names ("Vaagai Media", "Vaagai News", Tamil spellings), the topic hubs and the structured data Google reads.

- **Topic hubs:** `/topic/cm-vijay/` and `/topic/chennai/` collect every story whose text matches the topic's patterns (`TOPICS` in `lib/seo.js`). Add a topic there and it gets its own pages, footer link, story tags and sitemap entry.
- **Structured data:** the home page describes Vaagai Media as a news organisation with its logo and X profile; each story is a `NewsArticle` with its photos, dates, publisher and breadcrumbs; list pages are `CollectionPage`s.
- **Sitemaps:** `sitemap.xml` lists every page with up to 3 photos per story (for Google Images); `news-sitemap.xml` lists the last 48 hours of stories (for Google News). Both are in `robots.txt`.
- **Images:** every story photo's alt text is its headline. Pages allow large image previews (`max-image-preview:large`).
- Search and 404 pages are `noindex`.
