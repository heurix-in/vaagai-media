'use strict';
// Regression test for the keyword classifier. Usage: node scripts/test-classifier.js
// Exits non-zero (and prints what each wrong post matched) if any case in
// config/classifier-tests.json gets a different category than expected.
const fs = require('fs');
const path = require('path');
const categories = require('../lib/categories');
const { classify } = require('../lib/classifiers/keywords');

categories.load();
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', f), 'utf8')).cases;
// classifier-tests.json: regression cases from real posts. headline-tests.json: example headlines kept in
// the "Test headlines" sheet of config/category-rules.xlsx (a case may list "also" acceptable categories).
const cases = [...read('classifier-tests.json'), ...(fs.existsSync(path.join(__dirname, '..', 'config', 'headline-tests.json')) ? read('headline-tests.json') : [])];
const known = new Set(categories.get().list.map((c) => c.slug));
let bad = 0;
for (const c of cases) {
  const r = classify({ text: c.text, createdAt: c.createdAt });
  for (const s of [c.expect, ...(c.also || [])]) if (!known.has(s)) { bad++; console.error(`FAIL test expects unknown category "${s}": ${c.text.slice(0, 80)}`); }
  if (r.category !== c.expect && !(c.also || []).includes(r.category)) {
    bad++;
    console.error(`FAIL expected ${c.expect}, got ${r.category}  scores=${JSON.stringify(r.classification.scores)} hits=${JSON.stringify(r.classification.hits)}\n     ${c.text.slice(0, 110)}`);
  }
}
console.log(`classifier tests: ${cases.length - bad}/${cases.length} passed`);
process.exit(bad ? 1 : 0);
