// One-off fetch (useful for testing a source): node scripts/fetch-once.js
const store = require('../lib/store'); store.load();
require('../lib/categories').load();
require('../lib/fetcher').fetchLatest().then((r) => { console.log(r); store.saveNow(); });
