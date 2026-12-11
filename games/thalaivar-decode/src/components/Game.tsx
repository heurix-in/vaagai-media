import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { fiftyFifty, mulberry32, scoreAnswer } from '../game/engine';
import type { Answer, Film, Lang, Question } from '../game/types';
import type { Strings } from '../i18n';
import { Scene } from '../art/Scene';
import { sfx } from '../audio';
import { Burst, CountUp } from './Motion';
import filmsJson from '../data/films.json';

const FILMS = filmsJson as Record<string, Film>;
export const filmTitle = (id: string, lang: Lang) => (lang === 'ta' ? FILMS[id]?.ta : FILMS[id]?.en) ?? id;

interface Props {
  questions: Question[]; lang: Lang; t: Strings; untimed: boolean; seed: number;
  onFinish: (answers: Answer[]) => void; onQuit: () => void;
}
type Phase = 'ask' | 'reveal';
// splits an emoji string into the symbols people see (keeps flags and joined emoji together)
const segment = (s: string): string[] => { const S = (Intl as any).Segmenter; return S ? Array.from(new S(undefined, { granularity: 'grapheme' }).segment(s), (x: any) => x.segment).filter((x: string) => x.trim()) : [s]; };
const RING_R = 26, RING_C = 2 * Math.PI * RING_R;

export function Game({ questions, lang, t, untimed, seed, onFinish, onQuit }: Props) {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('ask');
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<'correct' | 'wrong' | 'timeout' | 'skipped' | null>(null);
  const [streak, setStreak] = useState(0);
  const [used, setUsed] = useState({ fifty: false, extra: false, skip: false });
  const [visible, setVisible] = useState<string[] | null>(null);
  const [limit, setLimit] = useState(CONFIG.secondsPerQuestion * 1000);
  const [secs, setSecs] = useState(CONFIG.secondsPerQuestion);
  const ring = useRef<SVGCircleElement>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const [gain, setGain] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const start = useRef(performance.now());
  const extraNow = useRef(false);
  const rnd = useMemo(() => mulberry32(seed ^ 0x5bd1e995), [seed]);
  const q = questions[idx];
  const score = answers.reduce((s, a) => s + a.points, 0);
  const last = idx === questions.length - 1;

  const finishQuestion = useCallback((choice: string | null, kind: 'pick' | 'timeout' | 'skip') => {
    if (phase !== 'ask') return;
    const ms = Math.round(performance.now() - start.current);
    const correct = kind === 'pick' && choice === q.correct;
    const newStreak = correct ? streak + 1 : 0;
    const secsLeft = Math.max(0, (limit - ms) / 1000);
    const points = scoreAnswer(correct, secsLeft, newStreak, untimed);
    setStreak(newStreak); setChosen(choice); setGain(points);
    setOutcome(kind === 'skip' ? 'skipped' : kind === 'timeout' ? 'timeout' : correct ? 'correct' : 'wrong');
    setAnswers((a) => [...a, { qid: q.id, choice, ms, correct, points, skipped: kind === 'skip', extraTime: extraNow.current }]);
    setPhase('reveal');
    if (correct) sfx.correct(); else sfx.wrong();
  }, [phase, q, streak, limit, untimed]);

  const next = useCallback(() => {
    if (phase !== 'reveal') return;
    if (last) { onFinish(answers); return; }
    setIdx((i) => i + 1); setPhase('ask'); setChosen(null); setOutcome(null); setVisible(null); setShowHint(false);
    setLimit(CONFIG.secondsPerQuestion * 1000); setSecs(CONFIG.secondsPerQuestion); extraNow.current = false; start.current = performance.now();
  }, [phase, last, answers, onFinish]);

  // clock: one animation frame loop draws the ring directly; React only re-renders when the whole second changes
  useEffect(() => {
    if (phase !== 'ask' || untimed) return;
    let raf = 0;
    const loop = () => {
      const e = performance.now() - start.current;
      const left = Math.max(0, limit - e);
      if (ring.current) ring.current.style.strokeDashoffset = String(RING_C * (1 - left / limit));
      const s = Math.ceil(left / 1000);
      setSecs((p) => (p === s ? p : s));
      if (e >= limit) { finishQuestion(null, 'timeout'); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, untimed, limit, finishQuestion]);
  // hint appears with 8 seconds left
  useEffect(() => { if (!untimed && phase === 'ask' && secs <= 8 && q.hint_en) setShowHint(true); }, [secs, untimed, phase, q]);
  // tick in the last 5 seconds
  useEffect(() => { if (!untimed && phase === 'ask' && secs <= 5 && secs > 0) sfx.tick(); }, [secs, untimed, phase]);
  // on phones the explanation sits below the answers: bring it into view, then keep focus on Next for keyboard players
  useEffect(() => {
    if (phase !== 'reveal') return;
    const el = revealRef.current; if (!el) return;
    const smooth = document.documentElement.dataset.reduced !== 'true' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight) el.scrollIntoView?.({ block: 'end', behavior: smooth ? 'smooth' : 'auto' });
    el.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [phase]);
  // a new question starts at the top of the game
  useEffect(() => { if (idx > 0) gameRef.current?.scrollIntoView?.({ block: 'start' }); }, [idx]);
  // auto-advance
  useEffect(() => { if (phase !== 'reveal') return; const id = window.setTimeout(next, untimed ? 6000 : 3600); return () => window.clearTimeout(id); }, [phase, next, untimed]);

  const opts = visible ?? q.options;
  const useFifty = () => { if (used.fifty || phase !== 'ask') return; sfx.click(); setUsed((u) => ({ ...u, fifty: true })); setVisible(fiftyFifty(q, rnd)); };
  const useExtra = () => { if (used.extra || phase !== 'ask' || untimed) return; sfx.click(); setUsed((u) => ({ ...u, extra: true })); extraNow.current = true; setLimit((l) => l + CONFIG.extraTimeSeconds * 1000); };
  const useSkip = () => { if (used.skip || phase !== 'ask') return; setUsed((u) => ({ ...u, skip: true })); finishQuestion(null, 'skip'); };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
      if (phase === 'ask' && k in map) { const o = q.options[map[k]]; if (o && opts.includes(o)) finishQuestion(o, 'pick'); }
      else if (k === 'f') useFifty(); else if (k === 't') useExtra(); else if (k === 's') useSkip();
      else if ((k === 'enter' || k === ' ') && phase === 'reveal') { e.preventDefault(); next(); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  const clue = lang === 'ta' ? q.clue_ta : q.clue_en;
  const explanation = lang === 'ta' ? q.explanation_ta : q.explanation_en;
  const hint = lang === 'ta' ? q.hint_ta : q.hint_en;
  const diffLabel = t.levels[q.level - 1];

  return (
    <div className="game" data-phase={phase} ref={gameRef}>
      <div className="hud">
        <button className="ghost sm" onClick={onQuit} aria-label={t.home}>✕</button>
        <div className="hud-item"><span>{t.question}</span><b>{idx + 1}/{questions.length}</b></div>
        <div className="hud-item score"><span>{t.score}</span><b className="num"><CountUp value={score} ms={700} /></b>{phase === 'reveal' && gain > 0 && <i className="pop" key={idx}>+{gain}</i>}</div>
        <div className={`hud-item ${streak >= 3 ? 'hot' : ''}`}><span>{t.streak}</span><b>{streak}{streak >= 3 ? ' 🔥' : ''}</b></div>
        <div className={`timer ${!untimed && secs <= 5 ? 'low' : ''}`} role="timer" aria-label={untimed ? t.untimedLabel : `${secs} ${t.time}`}>
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={RING_R} className="track" /><circle ref={ring} cx="32" cy="32" r={RING_R} className="bar" strokeDasharray={RING_C} strokeDashoffset={0} /></svg>
          <span>{untimed ? '∞' : secs}</span>
        </div>
      </div>
      <div className="progress" aria-hidden="true"><i style={{ width: `${((idx + (phase === 'reveal' ? 1 : 0)) / questions.length) * 100}%` }} /></div>
      <div className="diff">{diffLabel}</div>

      <section className="clue" key={q.id} aria-live="polite">
        {q.type === 'emoji' && <div className="emoji" role="img" aria-label={t.which}>{[...segment(q.emoji ?? '')].map((e, i) => <span key={i} style={{ animationDelay: `${0.25 + i * 0.12}s` }}>{e}</span>)}</div>}
        {q.type === 'scene' && q.scene && <Scene bg={q.scene.bg} props={q.scene.props} label={clue} />}
        {q.type === 'character' && (
          <div className="char-card">
            <div className="char-sil" aria-hidden="true">?</div>
            <div className="char-name">{phase === 'reveal' ? (lang === 'ta' ? q.character_ta : q.character_en) : '? ? ?'}</div>
          </div>
        )}
        {q.type !== 'emoji' && <p className="clue-text">{clue}</p>}
        {q.type !== 'emoji' && showHint && hint && phase === 'ask' && <p className="hint">💡 {hint}</p>}
      </section>

      <h2 className="prompt">{q.type === 'character' ? t.whichChar : t.which}</h2>
      <div className="answers" key={`a-${q.id}`}>
        {q.options.map((o, i) => {
          const hidden = !opts.includes(o);
          const cls = phase === 'reveal' ? (o === q.correct ? 'right' : o === chosen ? 'wrong' : 'dim') : '';
          return (
            <button key={o} className={`answer ${cls}`} disabled={hidden || phase !== 'ask'} style={hidden ? { visibility: 'hidden' } : { animationDelay: `${0.1 + i * 0.06}s` }}
              onClick={() => finishQuestion(o, 'pick')}>
              <span className="key">{'ABCD'[i]}</span><span className="title">{filmTitle(o, lang)}</span>
              {cls === 'right' && outcome === 'correct' && <Burst />}
            </button>
          );
        })}
      </div>

      {phase === 'ask' ? (
        <div className="lifelines">
          <button onClick={useFifty} disabled={used.fifty}>{t.fifty}</button>
          <button onClick={useExtra} disabled={used.extra || untimed}>{t.extra}</button>
          <button onClick={useSkip} disabled={used.skip}>{t.skip}</button>
        </div>
      ) : (
        <div className={`reveal ${outcome}`} role="status" ref={revealRef}>
          <div className="reveal-head">
            {outcome === 'correct' ? <><b>{t.correctMsg}</b> <span className="gain">+{gain}</span></> :
              <span>{outcome === 'timeout' ? t.timeUp : outcome === 'skipped' ? t.skipped : t.wrongMsg}: <b>{filmTitle(q.correct, lang)} ({q.release_year})</b></span>}
          </div>
          <p>{explanation}</p>
          <button className="primary" onClick={next}>{last ? t.results : t.next} →</button>
        </div>
      )}
    </div>
  );
}
