import { describe, expect, it } from 'vitest';
import bankJson from '../src/data/questions.json';
import filmsJson from '../src/data/films.json';
import { buildGame, fanClass, fiftyFifty, mulberry32, scoreAnswer, summarise } from '../src/game/engine';
import type { Film, Question } from '../src/game/types';

const BANK = bankJson as Question[];
const FILMS = filmsJson as Record<string, Film>;

describe('question bank', () => {
  it('has 100+ questions with unique ids', () => {
    expect(BANK.length).toBeGreaterThanOrEqual(100);
    expect(new Set(BANK.map((q) => q.id)).size).toBe(BANK.length);
  });
  it('every question is well formed and matches the film table', () => {
    for (const q of BANK) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.correct);
      for (const o of q.options) expect(FILMS[o], `${q.id} option ${o}`).toBeTruthy();
      expect(q.movie_title).toBe(FILMS[q.correct].en);
      expect(q.release_year).toBe(FILMS[q.correct].year);
      expect(q.clue_en.length).toBeGreaterThan(10);
      expect(q.clue_ta.length).toBeGreaterThan(5);
      expect(q.explanation_en && q.explanation_ta).toBeTruthy();
      if (q.type === 'emoji') expect(q.emoji).toBeTruthy();
      if (q.type === 'scene') expect(q.scene?.props.length).toBeGreaterThanOrEqual(2);
      if (q.type === 'character') expect(q.character_en && q.character_ta).toBeTruthy();
    }
  });
  it('has at least 15 questions at every level', () => {
    for (let lv = 1; lv <= 5; lv++) expect(BANK.filter((q) => q.level === lv).length).toBeGreaterThanOrEqual(15);
  });
});

describe('buildGame', () => {
  for (const mode of ['emoji', 'scene', 'character', 'quick', 'daily', 'ultimate'] as const) {
    for (const level of [1, 3, 5]) {
      it(`${mode} level ${level} gives a full game with no repeats`, () => {
        const count = mode === 'ultimate' ? 20 : 15;
        const g = buildGame(BANK, { mode, level, seed: 42 + level, count });
        expect(g).toHaveLength(count);
        expect(new Set(g.map((q) => q.id)).size).toBe(count);
        for (const q of g) expect(q.options).toContain(q.correct);
      });
    }
  }
  it('mode games keep to their type where enough questions exist', () => {
    const g = buildGame(BANK, { mode: 'character', level: 1, seed: 7, count: 15 });
    expect(g.every((q) => q.type === 'character')).toBe(true);
  });
  it('ultimate gets harder as it goes', () => {
    const g = buildGame(BANK, { mode: 'ultimate', level: 1, seed: 9, count: 20 });
    for (let i = 1; i < g.length; i++) expect(g[i].level).toBeGreaterThanOrEqual(g[i - 1].level);
  });
  it('daily is the same for the same seed', () => {
    const a = buildGame(BANK, { mode: 'daily', level: 1, seed: 123, count: 15 });
    const b = buildGame(BANK, { mode: 'daily', level: 1, seed: 123, count: 15 });
    expect(a.map((q) => q.id + q.options.join())).toEqual(b.map((q) => q.id + q.options.join()));
  });
});

describe('scoring', () => {
  it('follows the spec', () => {
    expect(scoreAnswer(false, 15, 0)).toBe(0);
    expect(scoreAnswer(true, 12.9, 1)).toBe(160);
    expect(scoreAnswer(true, 0, 3)).toBe(200);
    expect(scoreAnswer(true, 0, 5)).toBe(350);
    expect(scoreAnswer(true, 10, 2, true)).toBe(100);
  });
  it('fan classes match accuracy bands', () => {
    expect(fanClass(39)).toBe('rising'); expect(fanClass(40)).toBe('mass'); expect(fanClass(60)).toBe('superstar');
    expect(fanClass(80)).toBe('diehard'); expect(fanClass(99)).toBe('diehard'); expect(fanClass(100)).toBe('legendary');
  });
  it('summarises a game', () => {
    const s = summarise([
      { qid: 'a', choice: 'x', ms: 2000, correct: true, points: 190 },
      { qid: 'b', choice: 'x', ms: 4000, correct: true, points: 180 },
      { qid: 'c', choice: null, ms: 0, correct: false, points: 0, skipped: true },
    ], 3);
    expect(s).toMatchObject({ score: 370, correct: 2, accuracy: 67, avgMs: 3000, bestStreak: 2 });
  });
  it('50/50 keeps the answer and one other', () => {
    const q = BANK[0]; const left = fiftyFifty(q, mulberry32(1));
    expect(left).toHaveLength(2); expect(left).toContain(q.correct);
  });
});
