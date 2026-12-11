// Generates src/data/questions.json from scripts/questions-source.mjs + scripts/films.mjs.
// Distractors are other Rajinikanth films from a similar era, chosen deterministically.
import { writeFileSync, mkdirSync } from 'node:fs';
import { FILMS } from './films.mjs';
import { QUESTIONS } from './questions-source.mjs';

function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const DIFF = { 1: 'casual', 2: 'mass', 3: 'superstar', 4: 'diehard', 5: 'legendary' };
const ids = Object.keys(FILMS);
const out = [];
for (const q of QUESTIONS) {
  const f = FILMS[q.film];
  if (!f) throw new Error(`Unknown film ${q.film} in ${q.id}`);
  const r = rng(hash(q.id));
  const pool = ids.filter((id) => id !== q.film).map((id) => ({ id, d: Math.abs(FILMS[id].year - f.year) + r() * 6 }));
  pool.sort((a, b) => a.d - b.d);
  const near = pool.slice(0, 8);
  const picks = [];
  while (picks.length < 3) { const k = Math.floor(r() * near.length); const c = near.splice(k, 1)[0]; picks.push(c.id); }
  const options = [q.film, ...picks];
  out.push({
    id: q.id,
    type: q.type,
    level: q.lv,
    difficulty: DIFF[q.lv],
    clue_en: q.clue[0],
    clue_ta: q.clue[1],
    emoji: q.emoji ?? null,
    scene: q.scene ?? null,
    asset_path: q.scene ? `assets/scenes/${q.id}.svg` : null,
    character_en: q.character?.[0] ?? null,
    character_ta: q.character?.[1] ?? null,
    options,
    correct: q.film,
    explanation_en: q.ex[0],
    explanation_ta: q.ex[1],
    movie_title: f.en,
    movie_title_ta: f.ta,
    release_year: f.year,
    base_score: 100,
    hint_en: q.hint?.[0] ?? null,
    hint_ta: q.hint?.[1] ?? null,
    source: `https://en.wikipedia.org/wiki/Rajinikanth_filmography`,
  });
}
mkdirSync('src/data', { recursive: true });
writeFileSync('src/data/questions.json', JSON.stringify(out, null, 1));
writeFileSync('src/data/films.json', JSON.stringify(FILMS, null, 1));
const byLv = {}; const byType = {};
for (const q of out) { byLv[q.level] = (byLv[q.level] || 0) + 1; byType[q.type] = (byType[q.type] || 0) + 1; }
console.log('questions', out.length, byLv, byType);
const props = new Set(QUESTIONS.flatMap((q) => q.scene?.props ?? [])); const bgs = new Set(QUESTIONS.flatMap((q) => q.scene ? [q.scene.bg] : []));
console.log('props', [...props].join(','), '\nbgs', [...bgs].join(','));
