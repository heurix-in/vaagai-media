'use strict';
const fs = require('fs');
const path = require('path');

// Minimal .env loader (no dependency). Real env vars win over .env.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const int = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);

module.exports = {
  root: path.join(__dirname, '..'),
  port: int(process.env.PORT, 4300),
  handle: process.env.X_HANDLE || 'vaagaimedia',
  dataSource: (process.env.DATA_SOURCE || 'auto').toLowerCase(),
  bearerToken: process.env.X_BEARER_TOKEN || '',
  fetchIntervalMin: int(process.env.FETCH_INTERVAL_MIN, 15),
  backfillMaxPages: int(process.env.BACKFILL_MAX_PAGES, 0),
  backfillDelayMs: int(process.env.BACKFILL_DELAY_MS, 2500),
  classifier: (process.env.CLASSIFIER || 'keywords').toLowerCase(),
  displayTz: process.env.DISPLAY_TZ || 'Asia/Kolkata',
  // Link for the Vaagai Awards banner and masthead pill. Set AWARDS_URL= (empty) to hide them.
  awardsUrl: process.env.AWARDS_URL === undefined ? '/awards/' : process.env.AWARDS_URL,
  dataFile: path.join(__dirname, '..', 'data', 'posts.json'),
  categoriesFile: path.join(__dirname, '..', 'config', 'categories.json'),
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 VaagaiMediaLocal/1.0',
};
