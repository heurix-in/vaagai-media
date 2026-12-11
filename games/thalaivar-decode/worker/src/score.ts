// Server-side rescoring. The client's own score is never trusted: the server rebuilds today's
// questions from the same seed and scores the submitted choices and timings itself.
import bankJson from '../../src/data/questions.json';
import { buildGame, hashStr, scoreAnswer } from '../../src/game/engine';
import type { Question } from '../../src/game/types';

const BANK = bankJson as Question[];
export const DAILY_COUNT = 15;
const LIMIT_MS = 20_000, EXTRA_MS = 10_000, GRACE_MS = 1_500, MIN_MS = 350;

export interface SubAnswer { qid: string; choice: string | null; ms: number; extraTime?: boolean; skipped?: boolean }
export type ScoreResult = { ok: true; score: number; correct: number; accuracy: number } | { ok: false; error: string };

export function dailyQuestions(day: string): Question[] {
  return buildGame(BANK, { mode: 'daily', level: 1, seed: hashStr(`daily:${day}`), count: DAILY_COUNT });
}

export function scoreSubmission(day: string, answers: SubAnswer[]): ScoreResult {
  const qs = dailyQuestions(day);
  if (!Array.isArray(answers) || answers.length !== qs.length) return { ok: false, error: 'wrong_length' };
  let extra = 0, skips = 0, streak = 0, score = 0, correct = 0;
  for (let i = 0; i < qs.length; i++) {
    const a = answers[i], q = qs[i];
    if (!a || a.qid !== q.id) return { ok: false, error: 'wrong_questions' };
    const ms = Number(a.ms);
    if (!Number.isFinite(ms) || ms < 0) return { ok: false, error: 'bad_time' };
    if (a.extraTime) extra++;
    if (a.skipped) { skips++; streak = 0; if (a.choice != null) return { ok: false, error: 'bad_skip' }; continue; }
    const limit = LIMIT_MS + (a.extraTime ? EXTRA_MS : 0);
    if (a.choice != null && ms < MIN_MS) return { ok: false, error: 'too_fast' };
    if (ms > limit + GRACE_MS) return { ok: false, error: 'too_slow' };
    if (a.choice != null && !q.options.includes(a.choice)) return { ok: false, error: 'bad_choice' };
    const right = a.choice === q.correct;
    streak = right ? streak + 1 : 0;
    if (right) correct++;
    score += scoreAnswer(right, Math.max(0, (limit - ms) / 1000), streak);
  }
  if (extra > 1 || skips > 1) return { ok: false, error: 'lifelines' };
  return { ok: true, score, correct, accuracy: Math.round((correct / qs.length) * 100) };
}
