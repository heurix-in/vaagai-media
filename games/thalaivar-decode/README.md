# THALAIVAR DECODE · Guess the Rajini Movie

A Vaagai Media fan game for Rajinikanth's birthday (12 December). React + TypeScript + Vite, no login,
Tamil and English, works offline, phone-first (320 px and up).

## Run it

    npm install
    npm run dev            # local preview
    npm test               # 42 tests: question bank checks, game rules, screens, server scoring
    npm run build          # dist/ for vaagaimedia.in/rajinikanth/thalaivar-decode/
    npm run build:single   # dist-single/index.html, the whole game in one file

## What's inside

- 4 modes (Emoji Decode, Cinematic Objects, Character Mystery, Ultimate 20), 5 levels that unlock at 8/15
  correct, Quick Play and a Daily Challenge that is the same for everyone each India day.
- 128 questions across 63 films in `src/data/questions.json` (generated, see below). Each has English and
  Tamil clue, explanation and hint, the film's year and a source.
- 15 questions a game, 20 seconds each, 100 points plus 5 per second left, +100 at a streak of 3 and +250 at
  every 5. Lifelines: 50/50, +10 seconds, Skip (once each). An untimed mode turns off ranking.
- Result screen with fan class, personal best, a trophy for a perfect game, and a certificate in three
  sizes (1080×1350 post, 1080×1920 story, 1200×630 link) to download or share to X and WhatsApp.
- Look: white premiere theme with Bebas (display), Million Dreams (script) and Anek Tamil Expanded (Tamil and body), all bundled in `src/fonts/` (supplied by Vaagai Media). Motion: kinetic title, swinging spotlights, gold dust, film-strip tickers, a film-leader countdown, gold bursts and count-ups; all switch off with reduced motion.
- All art is original SVG line art (props, backdrops, a silhouette from behind). No film stills, no
  likeness of the actor, no film music. Sound effects are made in the browser and are off by default.
- Optional leaderboard: `worker/` (Cloudflare Workers + D1). See `worker/README.md`.

## Editing questions

Questions are written in `scripts/questions-source.mjs` and films in `scripts/films.mjs`. After editing,
run `npm run gen:questions` and `npm test`. The tests refuse a question whose answer isn't among its four
options, a year that doesn't match the film table, a duplicate id, or a level with fewer than 15 questions.

Deploying: see `docs/DEPLOY.md`.
