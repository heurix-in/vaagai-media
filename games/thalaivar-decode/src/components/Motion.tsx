// Motion graphics: background light, gold dust, film-strip ticker, kinetic title, film-leader countdown,
// gold burst and number count-up. Everything moves with transform and opacity only, so phones stay smooth.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import filmsJson from '../data/films.json';
import type { Film } from '../game/types';

const reduced = () => document.documentElement.dataset.reduced === 'true' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Ambience() {
  const dust = Array.from({ length: 14 }, (_, i) => ({
    left: `${(i * 37) % 100}%`, size: 3 + ((i * 7) % 5), delay: `${-((i * 1.7) % 12)}s`, dur: `${10 + ((i * 3) % 8)}s`,
  }));
  return (
    <div className="ambience" aria-hidden="true">
      <div className="amb-beam b1" /><div className="amb-beam b2" />
      <div className="dust">{dust.map((d, i) => <i key={i} style={{ left: d.left, width: d.size, height: d.size, animationDelay: d.delay, animationDuration: d.dur }} />)}</div>
    </div>
  );
}

const FILMS = Object.values(filmsJson as Record<string, Film>);
export function FilmStrip({ lang, reverse = false }: { lang: 'en' | 'ta'; reverse?: boolean }) {
  const items = (reverse ? [...FILMS].reverse() : FILMS).slice(0, 24);
  const row = items.map((f) => (
    <span key={f.en}>{lang === 'ta' ? f.ta : f.en}<em>{f.year}</em></span>
  ));
  return (
    <div className={`filmstrip ${reverse ? 'rev' : ''}`} aria-hidden="true">
      <div className="track">{row}{row}</div>
    </div>
  );
}

export function KineticTitle({ lines }: { lines: string[] }) {
  let n = 0;
  return (
    <h1 className="title" aria-label={lines.join(' ')}>
      {lines.map((l, li) => (
        <span className={`line l${li}`} key={l} aria-hidden="true">
          {[...l].map((ch, i) => <span className="ch" key={i} style={{ animationDelay: `${0.15 + (n++) * 0.045}s` }}>{ch === ' ' ? ' ' : ch}</span>)}
        </span>
      ))}
      <span className="sheen" aria-hidden="true" />
    </h1>
  );
}

/** Classic film-leader countdown before a game. Tap to skip; skipped entirely with reduced motion. */
export function Leader({ onDone, label }: { onDone: () => void; label: string }) {
  const [n, setN] = useState(3);
  const done = useRef(false);
  const finish = () => { if (!done.current) { done.current = true; onDone(); } };
  useEffect(() => {
    if (reduced()) { finish(); return; }
    const id = window.setInterval(() => setN((v) => v - 1), 650);
    return () => window.clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (n < 0) finish(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="leader" onClick={finish} role="status" aria-label={label}>
      <div className="leader-dial">
        <div className="sweep" key={`s${n}`} />
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88" /><circle cx="100" cy="100" r="70" /><path d="M100 0 V200 M0 100 H200" /></svg>
        <b key={n} className={`leader-num ${n > 0 ? '' : 'word'}`}>{n > 0 ? n : 'ACTION'}</b>
      </div>
      <p className="leader-skip">{label}</p>
    </div>
  );
}

export function Burst() {
  return <span className="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ ['--a' as any]: `${i * 30}deg` }} />)}</span>;
}

export function Confetti() {
  const bits = Array.from({ length: 28 }, (_, i) => ({ left: `${(i * 29) % 100}%`, delay: `${(i % 7) * 0.12}s`, dur: `${2.4 + (i % 5) * 0.35}s`, rot: `${(i * 47) % 360}deg`, c: i % 3 }));
  return <div className="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} className={`c${b.c}`} style={{ left: b.left, animationDelay: b.delay, animationDuration: b.dur, ['--r' as any]: b.rot }} />)}</div>;
}

/** Counts a number up to its value with an ease-out, writing straight to the DOM (no re-renders). */
export function CountUp({ value, ms = 900, className }: { value: number; ms?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
  useIso(() => {
    const el = ref.current; if (!el) return;
    const start = from.current; from.current = value;
    if (reduced() || start === value) { el.textContent = String(value); return; }
    el.textContent = String(start);
    const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(start + (value - start) * e));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <span ref={ref} className={className} aria-label={String(value)} />;
}
