import type { Answer, Mode, QType, Question } from './types';

export function hashStr(str: string): number {
  let h = 2166136261;
  for (const c of str) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(arr: readonly T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Date key in India time, so the daily challenge flips at midnight IST for everyone. */
export function dailyKey(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  return ist.toISOString().slice(0, 10);
}

export interface GameSpec { mode: Mode; level: number; seed: number; count: number }

function pick(pool: Question[], n: number, rnd: () => number, taken: Set<string>): Question[] {
  const out: Question[] = [];
  for (const q of shuffle(pool, rnd)) { if (out.length >= n) break; if (!taken.has(q.id)) { taken.add(q.id); out.push(q); } }
  return out;
}

/** Builds the question list for one game. No question repeats; options are shuffled per question. */
export function buildGame(bank: Question[], spec: GameSpec): Question[] {
  const rnd = mulberry32(spec.seed);
  const taken = new Set<string>();
  let list: Question[] = [];
  const { mode, level, count } = spec;
  if (mode === 'emoji' || mode === 'scene' || mode === 'character') {
    const type = mode as QType;
    list = pick(bank.filter((q) => q.type === type && q.level === level), count, rnd, taken);
    // Fill from neighbouring levels of the same mode, nearest first.
    for (let d = 1; list.length < count && d <= 4; d++) {
      for (const lv of [level - d, level + d]) {
        if (list.length >= count) break;
        list.push(...pick(bank.filter((q) => q.type === type && q.level === lv), count - list.length, rnd, taken));
      }
    }
    if (list.length < count) list.push(...pick(bank.filter((q) => q.level === level), count - list.length, rnd, taken));
    list.sort((a, b) => a.level - b.level);
  } else if (mode === 'quick') {
    list = pick(bank.filter((q) => q.level <= 3), count, rnd, taken);
  } else {
    // ultimate & daily: an even spread over all five levels, getting harder as you go.
    const per = Math.floor(count / 5); let extra = count - per * 5;
    for (let lv = 1; lv <= 5; lv++) {
      const n = per + (extra > 0 ? 1 : 0); if (extra > 0) extra--;
      list.push(...pick(bank.filter((q) => q.level === lv), n, rnd, taken));
    }
  }
  return list.map((q) => ({ ...q, options: shuffle(q.options, rnd) }));
}

export const SCORE = { correct: 100, perSecond: 5, streak3: 100, streak5: 250 };

/** Points for one answer. `secondsLeft` is floored. Untimed mode gives no time bonus. */
export function scoreAnswer(correct: boolean, secondsLeft: number, streakAfter: number, untimed = false): number {
  if (!correct) return 0;
  let pts = SCORE.correct + (untimed ? 0 : SCORE.perSecond * Math.max(0, Math.floor(secondsLeft)));
  if (streakAfter === 3) pts += SCORE.streak3;
  if (streakAfter > 0 && streakAfter % 5 === 0) pts += SCORE.streak5;
  return pts;
}

export interface Summary { score: number; correct: number; total: number; accuracy: number; avgMs: number; bestStreak: number }
export function summarise(answers: Answer[], total: number): Summary {
  let streak = 0, best = 0, ms = 0, n = 0;
  for (const a of answers) {
    if (a.correct) { streak++; best = Math.max(best, streak); } else streak = 0;
    if (!a.skipped) { ms += a.ms; n++; }
  }
  const correct = answers.filter((a) => a.correct).length;
  return {
    score: answers.reduce((s, a) => s + a.points, 0), correct, total,
    accuracy: total ? Math.round((correct / total) * 100) : 0,
    avgMs: n ? Math.round(ms / n) : 0, bestStreak: best,
  };
}

export type FanClass = 'rising' | 'mass' | 'superstar' | 'diehard' | 'legendary';
export function fanClass(accuracy: number): FanClass {
  if (accuracy >= 100) return 'legendary';
  if (accuracy >= 80) return 'diehard';
  if (accuracy >= 60) return 'superstar';
  if (accuracy >= 40) return 'mass';
  return 'rising';
}

/** 50/50: keeps the correct answer and one wrong one, chosen with the given rng. */
export function fiftyFifty(q: Question, rnd: () => number): string[] {
  const wrong = q.options.filter((o) => o !== q.correct);
  const keep = wrong[Math.floor(rnd() * wrong.length)];
  return q.options.filter((o) => o === q.correct || o === keep);
}
