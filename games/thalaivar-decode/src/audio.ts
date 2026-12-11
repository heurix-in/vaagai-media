// Original sound effects made with WebAudio at run time. No audio files, muted by default.
let ctx: AudioContext | null = null;
let muted = true;
export function setMuted(m: boolean) { muted = m; if (!m) unlock(); }
function unlock() {
  try { ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); if (ctx.state === 'suspended') void ctx.resume(); } catch { /* no audio */ }
}
if (typeof window !== 'undefined') {
  const onGesture = () => { if (!muted) unlock(); };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture);
}
function ac(): AudioContext | null {
  if (muted) return null;
  try { ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; } catch { return null; }
}
function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.12) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = 0;
  o.connect(g).connect(c.destination);
  const t = c.currentTime + start;
  g.gain.linearRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t); o.stop(t + dur + 0.05);
}
export const sfx = {
  correct() { tone(523.25, 0, 0.25, 'triangle'); tone(659.25, 0.08, 0.25, 'triangle'); tone(783.99, 0.16, 0.45, 'triangle'); },
  wrong() { tone(196, 0, 0.35, 'sawtooth', 0.06); tone(155.56, 0.12, 0.4, 'sawtooth', 0.05); },
  tick() { tone(1200, 0, 0.05, 'square', 0.03); },
  click() { tone(880, 0, 0.06, 'triangle', 0.05); },
  fanfare() { [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.12, 0.5, 'triangle', 0.1)); },
};
