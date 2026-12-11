# Going live on vaagaimedia.in/rajinikanth/thalaivar-decode/

1. `cp .env.example .env` and set at least `VITE_GAME_URL`. Add `VITE_LOGO_URL` (put the logo file in
   `public/`), `VITE_GA_ID` and `VITE_API_BASE` if you use them.
2. `npm install && npm test && npm run build`. The build uses the base path `/rajinikanth/thalaivar-decode/`.
3. Copy everything in `dist/` into a `thalaivar-decode/` folder at the root of the site's GitHub Pages
   repository, commit and push. GitHub Pages serves it at https://vaagaimedia.in/rajinikanth/thalaivar-decode/.
   (If your site uses a different host, upload the same folder there.)
4. Open the page on a phone and play one game in each language before sharing.

## Leaderboard (optional)

The game runs without it and shows a "not switched on yet" note. To turn it on, follow `worker/README.md`,
then set `VITE_API_BASE` and rebuild. Scores are re-checked on the server, one entry per device per day,
and counts are real.

## Before sharing, please check

- The Tamil text in `src/i18n.ts` and in the questions was written without a native review. A quick read by
  a Tamil speaker is worth it, especially the fan class names, the tagline and the certificate.
- Facts that were harder to confirm from more than one source: character names in 2.0, Kaala, Darbar,
  Annaatthe, Vettaiyan, Kochadaiiyaan, Dharma Durai and Mr. Bharath, and plot details of early films such
  as Thee and Pokkiri Raja. Edit or drop any you're unsure of in `scripts/questions-source.mjs`.
- Social preview image: add a 1200×630 `og.png` to `public/` (you can save one from the game's own
  certificate in the 1200×630 size) and it's already referenced in `index.html`.

## How it is deployed on this site

The built game is committed in `public/rajinikanth/thalaivar-decode/` (the site build copies `public/` as is).
To update it: in this folder run `cp .env.example .env`, set `VITE_LOGO_URL=/rajinikanth/vaagai-logo-navy.png`,
then `npm install && npm test && npm run build` and copy `dist/*` into `public/rajinikanth/thalaivar-decode/`.
The hub page at `/rajinikanth/` is `public/rajinikanth/index.html`.
