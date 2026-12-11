import heroImg from './rajini-hero.webp';
import { CONFIG } from '../config';

/** Vaagai Media wordmark. Uses CONFIG.logoUrl when set, otherwise a text mark with a leaf. */
export function Logo({ small = false }: { small?: boolean }) {
  if (CONFIG.logoUrl) return <img src={CONFIG.logoUrl} alt={CONFIG.brand} className={small ? 'logo-img sm' : 'logo-img'} />;
  return (
    <div className={small ? 'logo sm' : 'logo'} aria-label={CONFIG.brand}>
      <svg viewBox="0 0 40 40" width={small ? 18 : 24} height={small ? 18 : 24} aria-hidden="true">
        <path d="M20 4 Q34 12 30 28 Q26 36 20 36 Q14 36 10 28 Q6 12 20 4Z" fill="url(#gold)" />
        <path d="M20 8 V36" stroke="#fff" strokeWidth="1.6" />
      </svg>
      <span>VAAGAI<b>MEDIA</b></span>
    </div>
  );
}

/** Original hero art: a figure seen from behind in a long coat under a spotlight, with
 *  sunglasses and film reels. It is a generic silhouette, not anyone's likeness. */
/** Home-page hero: the user's own illustration, with a swinging spotlight, film reels and a glint around it. */
export function Hero() {
  return (
    <div className="hero" aria-hidden="true">
      <svg viewBox="0 0 400 400" className="hero-fx">
        <defs>
          <radialGradient id="hspot" cx=".5" cy="0" r="1"><stop offset="0" stopColor="#f2cf6e" stopOpacity=".6" /><stop offset=".55" stopColor="#f2cf6e" stopOpacity=".12" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        </defs>
        <path d="M200 -20 L40 400 H360Z" fill="url(#hspot)" className="beam" />
        <g className="reel r1" transform="translate(48 150)"><Reel /></g>
        <g className="reel r2" transform="translate(352 210)"><Reel /></g>
      </svg>
      <img className="hero-img" src={heroImg} alt="" width={760} height={936} decoding="async" draggable={false} />
      <svg viewBox="0 0 40 40" className="hero-glint"><path d="M20 2 l6 12 l12 6 l-12 6 l-6 12 l-6 -12 l-12 -6 l12 -6z" fill="#f5dc8a" /></svg>
    </div>
  );
}
function Reel() {
  return (
    <g>
      <circle r="30" fill="#fff" stroke="#0c0b0a" strokeWidth="2.5" />
      {[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} r="7" cx={Math.cos((a * Math.PI) / 180) * 17} cy={Math.sin((a * Math.PI) / 180) * 17} fill="#f3efe6" stroke="#0c0b0a" strokeOpacity=".7" />)}
      <circle r="4" fill="#c99a2e" />
    </g>
  );
}

/** Class emblem used on the result screen and certificate (also drawn on canvas in cert.ts). */
export function Emblem({ tier }: { tier: number }) {
  const stars = Array.from({ length: tier + 1 });
  return (
    <svg viewBox="0 0 120 120" className="emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="54" fill="#120d08" stroke="url(#gold)" strokeWidth="5" />
      <circle cx="60" cy="60" r="44" fill="none" stroke="#e9c46a" strokeOpacity=".35" strokeDasharray="3 5" />
      <path d="M36 54 H84 Q84 72 70 72 Q62 72 60 62 Q58 72 50 72 Q36 72 36 54Z" fill="url(#gold)" />
      <g>{stars.map((_, i) => { const x = 60 + (i - tier / 2) * 14; return <path key={i} transform={`translate(${x} 36)`} d="M0 -6 L1.8 -1.8 L6 -1.8 L2.6 1 L3.8 5.6 L0 3 L-3.8 5.6 L-2.6 1 L-6 -1.8 L-1.8 -1.8Z" fill="#ffe08a" />; })}</g>
      <path d="M38 88 Q60 98 82 88" stroke="#e9c46a" strokeWidth="2" fill="none" />
    </svg>
  );
}

export function Trophy() {
  return (
    <svg viewBox="0 0 120 140" className="trophy" aria-hidden="true">
      <path d="M30 14 H90 V44 Q90 76 60 82 Q30 76 30 44Z" fill="url(#gold)" stroke="#fff1b8" strokeWidth="1.5" />
      <path d="M30 22 H14 Q12 48 34 54 M90 22 H106 Q108 48 86 54" stroke="url(#gold)" strokeWidth="6" fill="none" />
      <path d="M52 82 H68 V100 H52Z M36 100 H84 V116 H36Z" fill="url(#gold)" />
      <path d="M60 30 L65 42 H78 L68 50 L72 63 L60 55 L48 63 L52 50 L42 42 H55Z" fill="#1a1410" opacity=".55" />
      <g className="sparkles">{[[20, 8], [100, 10], [8, 70], [112, 74], [60, 130]].map(([x, y], i) => <path key={i} transform={`translate(${x} ${y})`} d="M0 -6 L2 -2 L6 0 L2 2 L0 6 L-2 2 L-6 0 L-2 -2Z" fill="#fff1b8" style={{ animationDelay: `${i * 0.3}s` }} />)}</g>
    </svg>
  );
}
