// Re-run the classifier over every stored post: node scripts/recategorize.js
const store = require('../lib/store'); store.load();
require('../lib/categories').load();
store.reclassifyAll(require('../lib/classifiers').classify); store.saveNow();
const c = {}; for (const p of store.all()) c[p.category] = (c[p.category] || 0) + 1; console.log(c);
