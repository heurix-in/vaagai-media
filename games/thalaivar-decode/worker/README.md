# Leaderboard API (optional)

The game works fully offline without this. Turn it on only when you want a public daily leaderboard.

1. `npm i -g wrangler` and `wrangler login` (Cloudflare account, free plan is enough).
2. `wrangler d1 create thalaivar-decode` and paste the printed `database_id` into `wrangler.toml`.
3. `wrangler d1 execute thalaivar-decode --remote --file=schema.sql`
4. `wrangler secret put IP_SALT` (any long random string).
5. From this folder: `wrangler deploy`. Note the `https://thalaivar-decode-api.<you>.workers.dev` address.
6. In the game, set `VITE_API_BASE` to that address in `.env` and rebuild.

What the server checks: it rebuilds today's 15 questions from the date, re-scores every answer from the
submitted choice and time (the client's score is ignored), refuses answers faster than 0.35 s or slower than
the clock allows, allows each lifeline once, accepts one entry per device per day, and limits each IP
(stored only as a salted hash) to 20 submissions an hour. Participant counts and ranks come straight
from the table; nothing is padded or invented.
