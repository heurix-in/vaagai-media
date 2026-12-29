# Vaagai Awards voting server (Cloudflare)

The live voting server for vaagaimedia.in/awards/. It replaces the Google Apps Script server in `backend/awards/`, using the same request format.

- **Speed:** a vote is saved in about 0.1–0.3 s.
- **Live results:** open screens get new totals the moment anyone votes, over a WebSocket. If that connection drops, the page checks every 4 seconds instead.
- **One vote per device in each category:** the database key is (device, category), so the database itself refuses a second row.
- **Exact counts:** all requests run one at a time inside a single Durable Object, and the counts are worked out from the stored rows.
- **Free plan:** 100,000 requests a day. A visitor uses roughly 15–25. Pushed updates are free.

## Settings

In the Cloudflare dashboard, go to **Workers & Pages → vaagai-awards → Settings → Variables and Secrets**.

| Name | What it does |
|---|---|
| `PIN` | The PIN. Not set means `0000`. Set it to `off` to open the poll to everyone. Devices that have already voted always get in, even after the PIN changes. |
| `PIN_OFF_AT` | When the PIN switches itself off (default `2026-12-03T17:55:00+05:30`, the launch). Set it to `none` to turn this off. |
| `CLOSES_AT` | When voting closes. Not set means `2026-12-30T21:00:00+03:00` (Wednesday 9 pm Kuwait). Couple Creators closes earlier, `2026-12-28T16:30:00+03:00` (4:30 pm Kuwait), Go-to Journalist at `2026-12-28T19:55:00+05:30`, and Feel-Good Podcast at `2026-12-29T13:43:00+03:00` (`CAT_CLOSES` in `src/index.js`, and `CAT_CLOSE` in the awards page). The villain poll has its own close, `VILLAIN_CLOSES` (`2027-01-02T21:00:00+03:00`), not affected by `CLOSES_AT`. |
| `ADMIN_KEY` | A secret for the owner links below. The deploy sets it from the `AWARDS_ADMIN_KEY` GitHub secret. |

Saving a variable takes effect within seconds. Pages that are open reconnect by themselves. Deploys keep the dashboard values (`keep_vars`).

## Owner links

Replace `KEY` with the admin key:

- **Totals:** `https://vaagai-awards.<your-subdomain>.workers.dev/admin/stats?key=KEY`
- **All votes as CSV:** `.../export.csv?key=KEY`
- **City and age answers as CSV:** `.../export.csv?key=KEY&what=voters`

To watch the votes in Google Sheets, put this in any cell:
`=IMPORTDATA("https://vaagai-awards.<your-subdomain>.workers.dev/export.csv?key=KEY")`
Google refreshes it about once an hour.

## Changing categories

Edit `OPTIONS` in `src/index.js` and the list in `drafts/awards-poll/index.html` together. The test refuses to pass if they differ. Then push: GitHub Actions tests and deploys the server.

## Tests

- `node backend/awards-worker/test/worker.test.mjs` checks the voting rules against the real code with real SQLite.
- To run the browser test, start `node backend/awards-worker/test/local-server.mjs 8792` and serve a page built with `node scripts/make-awards-page.js --api http://127.0.0.1:8792/exec --out /tmp/site/awards` on port 8791. Then run `E2E_LIVE=1 python3 backend/awards/test/e2e.py`.
