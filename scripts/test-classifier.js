'use strict';
// Regression test for the keyword classifier. Usage: node scripts/test-classifier.js
// Exits non-zero (and prints what each wrong post matched) if any case in
// config/classifier-tests.json gets a different category than expected.
const fs = require('fs');
const path = require('path');
const categories = require('../lib/categories');
const { classify } = require('../lib/classifiers/keywords');

categories.load();
const { cases } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'classifier-tests.json'), 'utf8'));
let bad = 0;
for (const c of cases) {
  const r = classify({ text: c.text });
  if (r.category !== c.expect) {
    bad++;
    console.error(`FAIL expected ${c.expect}, got ${r.category}  scores=${JSON.stringify(r.classification.scores)} hits=${JSON.stringify(r.classification.hits)}\n     ${c.text.slice(0, 110)}`);
  }
}
console.log(`classifier tests: ${cases.length - bad}/${cases.length} passed`);
process.exit(bad ? 1 : 0);
