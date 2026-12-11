import { BACKDROPS, PROPS } from './props';

export function GoldDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1b8" /><stop offset=".35" stopColor="#e6b84a" /><stop offset=".7" stopColor="#a8741c" /><stop offset="1" stopColor="#f3cf6b" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Prop({ name, size = 100 }: { name: string; size?: number }) {
  return <svg viewBox="0 0 100 100" width={size} height={size} className="prop" aria-hidden="true">{PROPS[name] ?? null}</svg>;
}

/** An original illustrated scene: a lit backdrop with three props on a stage. */
export function Scene({ bg, props, label }: { bg: string; props: string[]; label: string }) {
  const [a, b, c] = BACKDROPS[bg] ?? BACKDROPS.night;
  const slots = props.length === 2 ? [[100, 1.2], [200, 1.2]] : [[58, 0.95], [150, 1.3], [242, 0.95]];
  return (
    <svg viewBox="0 0 300 180" className="scene" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`bg-${bg}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset=".6" stopColor={b} /><stop offset="1" stopColor={c} /></linearGradient>
        <radialGradient id="spot" cx=".5" cy=".1" r=".9"><stop offset="0" stopColor="#ffe6a0" stopOpacity=".35" /><stop offset="1" stopColor="#ffe6a0" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="300" height="180" fill={`url(#bg-${bg})`} />
      <path d="M150 0 L80 180 H220Z" fill="url(#spot)" />
      <ellipse cx="150" cy="168" rx="150" ry="16" fill="#000" opacity=".45" />
      {props.slice(0, 3).map((p, i) => {
        const [x, s] = slots[i] ?? slots[1];
        const size = 80 * s;
        return (
          <g key={p + i} transform={`translate(${x - size / 2} ${160 - size})`} color="#e9c46a">
            <g className="scene-prop" style={{ animationDelay: `${i * 0.4}s` }}><svg width={size} height={size} viewBox="0 0 100 100">{PROPS[p] ?? null}</svg></g>
          </g>
        );
      })}
    </svg>
  );
}
