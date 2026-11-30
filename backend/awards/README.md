# Vaagai Awards voting server (retired)

> **Retired on 1 Dec 2026.** The live poll now runs on Cloudflare (`backend/awards-worker`). Its 49 votes and 2 city/age answers were copied across, and this server's PIN was set to `moved`, so it refuses all requests. Keep the Google Sheet as the record of the first votes.

A free voting backend that runs in your own Google account: a Google Sheet stores one row per vote, and a Google Apps Script web app (`Code.gs`) accepts votes and serves the live counts.

## What it guarantees

- **PIN:** every request (opening the poll, reading results, voting) needs the PIN. It starts as `0000`. Set it to `off` to open the poll to everyone.
- **One vote per device in each category:** checked on the server. A second attempt is refused and the first vote stands, even if someone refreshes, reopens the page or sends a vote by hand.
- **Exact counts:** the numbers are always counted from the rows in the sheet, so 10 stored votes always show as 10. Votes are written one at a time under a lock, so people voting at the same moment can't overwrite each other. If a phone loses connection and resends its vote, it is not counted twice.
- **Deadline:** no votes are accepted after 31 Dec 2026, 11:59 pm IST.
- **Live results:** open pages refresh the counts every 4 seconds.

What it can't do: it recognises a *browser on a device*, not a person. Someone could vote again from a different browser or a private (incognito) window. The "Browser check" column in the sheet helps you spot that: the same value voting twice in one category is probably the same phone. Stopping it completely needs a sign-in step (for example, sign-in with X or a phone OTP).

## One-time setup (about 5 minutes)

1. Sign in to the Google account that should own the votes, and open **sheets.new**. Name the sheet `Vaagai Awards 2026 – Votes`.
2. In the sheet, open **Extensions → Apps Script**. Delete the sample code, paste in all of `Code.gs`, and click **Save**. Name the project `Vaagai Awards voting`.
3. In the toolbar's function list pick **setup** and click **Run**. Google asks for permission:
   **Review permissions** → pick your account → **Advanced** → **Go to Vaagai Awards voting (unsafe)** → **Allow**.
   (Google shows this warning for any script that isn't published on its store. This one is yours and only touches this sheet.)
   The log should say `Ready. PIN is 0000`, and a **Votes** tab appears in the sheet.
4. Click **Deploy → New deployment**, click the gear next to "Select type" and choose **Web app**:
   - Description: `v1`
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
5. Put that URL in `config/awards.json` as `apiUrl`, then run `node scripts/make-awards-page.js` and push.

## Day-to-day

- **Change the PIN:** in Apps Script, open **Project Settings** (gear icon) → **Script properties** → edit `PIN` → Save. It takes effect at once, and anyone with the page open is sent back to the PIN screen.
- **Remove the PIN (open to everyone):** set `PIN` to `off`. New visitors go straight to the poll. No code change or redeploy is needed.
- **City and age:** after the last category, voters can optionally give their city and age. Answers go to the **Voters** tab, one row per device (a later answer replaces the earlier one), with how many categories that device voted in.
- **Add or remove a category or option:** the category list lives in two places, the poll page (`drafts/awards-poll/index.html`) and `OPTIONS` in `Code.gs`. Change both, then redeploy (below) and rebuild the page. Votes for a removed category stay in the sheet but are no longer counted.
- **Check the counts:** each row on the **Votes** tab is one vote. To print the totals, run **recount** and open the log.
- **Start from zero:** run **clearAllVotes**. This deletes every vote and can't be undone.
- **Change the closing time:** add a script property `CLOSES_AT`, for example `2027-01-05T23:59:00+05:30`.
- **If you edit `Code.gs` later:** go to **Deploy → Manage deployments**, click the pencil, set Version to **New version**, and click **Deploy**. The URL stays the same.

## Limits

Apps Script runs about 30 requests at the same moment. That is plenty for a testing round and for a few hundred voters. For a large public launch, with thousands voting in the same minute, plan to move this to a bigger service.

## Tests

- `node backend/awards/test/backend.test.js` runs the voting rules against an in-memory copy of the Google services.
- `backend/awards/test/e2e.py` runs 13 separate browser "devices" against a local copy of the server (see the comment at the top of the file).
