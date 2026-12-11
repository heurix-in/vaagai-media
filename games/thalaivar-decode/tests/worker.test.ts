import { describe, expect, it } from 'vitest';
import { dailyQuestions, scoreSubmission } from '../worker/src/score';

const day = '2026-12-12';
describe('server rescoring', () => {
  const qs = dailyQuestions(day);
  it('scores a perfect fast game the same way the client does', () => {
    const r = scoreSubmission(day, qs.map((q) => ({ qid: q.id, choice: q.correct, ms: 2000 })));
    // 15 × (100 + 5×18) + 100 (streak 3) + 3 × 250 (streak 5, 10, 15)
    expect(r).toEqual({ ok: true, score: 15 * 190 + 100 + 750, correct: 15, accuracy: 100 });
  });
  it('rejects bot-speed answers', () => {
    expect(scoreSubmission(day, qs.map((q) => ({ qid: q.id, choice: q.correct, ms: 50 })))).toEqual({ ok: false, error: 'too_fast' });
  });
  it('rejects the wrong question set', () => {
    const a = qs.map((q) => ({ qid: q.id, choice: q.correct, ms: 2000 })); a[0].qid = 'X';
    expect(scoreSubmission(day, a)).toEqual({ ok: false, error: 'wrong_questions' });
  });
  it('allows each lifeline once', () => {
    const a = qs.map((q) => ({ qid: q.id, choice: null as string | null, ms: 0, skipped: true }));
    expect(scoreSubmission(day, a)).toEqual({ ok: false, error: 'lifelines' });
  });
  it('ignores a claimed time beyond the clock', () => {
    expect(scoreSubmission(day, qs.map((q) => ({ qid: q.id, choice: q.correct, ms: 40000 })))).toEqual({ ok: false, error: 'too_slow' });
  });
});
