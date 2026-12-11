// Draws the share certificate on a canvas. Sizes: 1080×1350 (post), 1080×1920 (story), 1200×630 (link card).
import { CONFIG } from './config';

export interface CertData {
  name: string; score: number; accuracy: number; correct: number; total: number;
  className: string; tier: number; title: string; challenge: string; lang: 'en' | 'ta'; modeLabel: string;
}
export const CERT_SIZES: [number, number][] = [[1080, 1350], [1080, 1920], [1200, 630]];

const GOLD = ['#7a5410', '#c99a2e', '#e9c766', '#8a6414'];
function gold(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  GOLD.forEach((c, i) => g.addColorStop(i / 3, c));
  return g;
}
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, font: string) {
  let s = size; ctx.font = `${font} ${s}px ${FONTS}`;
  while (ctx.measureText(text).width > max && s > 12) { s -= 2; ctx.font = `${font} ${s}px ${FONTS}`; }
}
const FONTS = `'Bebas', 'Anek Tamil Expanded', Arial, sans-serif`;
const SANS = `'Anek Tamil Expanded', Arial, sans-serif`;
const SCRIPT = `'Million Dreams', 'Anek Tamil Expanded', cursive`;
const INK = '#0c0b0a';

function emblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, tier: number) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
  ctx.lineWidth = r * 0.09; ctx.strokeStyle = gold(ctx, cx - r, cy - r, cx + r, cy + r); ctx.stroke();
  ctx.setLineDash([r * 0.05, r * 0.09]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(233,199,102,.5)';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  // sunglasses
  const s = r / 54; ctx.translate(cx - 60 * s, cy - 60 * s); ctx.scale(s, s);
  ctx.fillStyle = gold(ctx, 36, 54, 84, 72);
  ctx.beginPath(); ctx.moveTo(36, 54); ctx.lineTo(84, 54); ctx.quadraticCurveTo(84, 72, 70, 72); ctx.quadraticCurveTo(62, 72, 60, 62);
  ctx.quadraticCurveTo(58, 72, 50, 72); ctx.quadraticCurveTo(36, 72, 36, 54); ctx.fill();
  ctx.fillStyle = '#ffe08a';
  for (let i = 0; i <= tier; i++) { const x = 60 + (i - tier / 2) * 14; star(ctx, x, 36, 6); }
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(38, 88); ctx.quadraticCurveTo(60, 98, 82, 88); ctx.stroke();
  ctx.restore();
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
let grainTile: HTMLCanvasElement | null = null;
function grain(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // one small noise tile, made once and repeated: fast enough to redraw on every keystroke on a phone
  if (!grainTile) {
    grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 256;
    const g = grainTile.getContext('2d');
    if (g) for (let i = 0; i < 730; i++) { g.fillStyle = `rgba(12,11,10,${Math.random() * 0.03})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5); }
  }
  const pat = ctx.createPattern(grainTile, 'repeat');
  if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
}

export async function drawCertificate(canvas: HTMLCanvasElement, d: CertData, w: number, h: number) {
  try { await (document as any).fonts?.ready; } catch { /* fonts optional */ }
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const wide = w > h;
  // background
  ctx.fillStyle = '#fbfaf6'; ctx.fillRect(0, 0, w, h);
  const spot = ctx.createRadialGradient(w / 2, 0, 10, w / 2, h * 0.2, h * 0.9);
  spot.addColorStop(0, 'rgba(242,207,110,.42)'); spot.addColorStop(0.5, 'rgba(242,207,110,.08)'); spot.addColorStop(1, 'rgba(242,207,110,0)');
  ctx.fillStyle = spot; ctx.fillRect(0, 0, w, h);
  // sunburst rays behind everything
  ctx.save(); ctx.translate(w / 2, h * 0.42); ctx.fillStyle = 'rgba(201,154,46,.06)';
  for (let i = 0; i < 24; i += 2) { const a0 = (i * Math.PI) / 12, a1 = ((i + 1) * Math.PI) / 12, R = Math.max(w, h);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a0) * R, Math.sin(a0) * R); ctx.lineTo(Math.cos(a1) * R, Math.sin(a1) * R); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  // film strips top and bottom
  const fs = Math.round(Math.min(w, h) * 0.05);
  ctx.fillStyle = INK; ctx.fillRect(0, 0, w, fs); ctx.fillRect(0, h - fs, w, fs);
  ctx.fillStyle = '#fbfaf6';
  for (let x = fs * 0.4; x < w; x += fs * 0.9) { ctx.fillRect(x, fs * 0.3, fs * 0.45, fs * 0.4); ctx.fillRect(x, h - fs * 0.7, fs * 0.45, fs * 0.4); }
  grain(ctx, w, h);
  // frame
  const m = Math.round(Math.min(w, h) * 0.075);
  ctx.strokeStyle = gold(ctx, 0, 0, w, h); ctx.lineWidth = Math.max(4, m * 0.18); ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(12,11,10,.35)'; ctx.strokeRect(m * 1.25, m * 1.25, w - 2.5 * m, h - 2.5 * m);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cx = wide ? w * 0.36 : w / 2;
  const unit = wide ? h / 630 : w / 1080;
  const col = wide ? w * 0.6 : w * 0.82;
  let y = wide ? h * 0.19 : h * (h > 1600 ? 0.12 : 0.115);
  // brand
  ctx.fillStyle = INK;
  ctx.font = `600 ${24 * unit}px ${SANS}`; (ctx as any).letterSpacing = `${8 * unit}px`;
  ctx.fillText(`${CONFIG.brand.toUpperCase()} PRESENTS`, cx, y);
  (ctx as any).letterSpacing = '0px';
  y += (wide ? 62 : 92) * unit;
  ctx.fillStyle = gold(ctx, cx - 400, y - 50, cx + 400, y + 50);
  fitText(ctx, 'THALAIVAR DECODE', col, (wide ? 84 : 124) * unit, '400');
  ctx.fillText('THALAIVAR DECODE', cx, y);
  y += (wide ? 44 : 62) * unit;
  ctx.fillStyle = '#7a705f'; fitText(ctx, d.lang === 'ta' ? 'ரசிகர் சான்றிதழ்' : 'CERTIFICATE OF FANDOM', col, 30 * unit, '600'); ctx.fillText(d.lang === 'ta' ? 'ரசிகர் சான்றிதழ்' : 'CERTIFICATE OF FANDOM', cx, y);
  // emblem
  let er = (wide ? 0 : h > 1600 ? 170 : 130) * unit;
  if (!wide) { y += er + 40 * unit; emblem(ctx, cx, y, er, d.tier); y += er + 70 * unit; }
  else { er = 150 * unit; emblem(ctx, w * 0.79, h * 0.5, er, d.tier); y += 70 * unit; }
  // name + class
  if (d.name) { ctx.fillStyle = INK; ctx.font = `400 ${84 * unit}px ${SCRIPT}`; let fsz = 84; while (ctx.measureText(d.name).width > col && fsz > 20) { fsz -= 4; ctx.font = `400 ${fsz * unit}px ${SCRIPT}`; } ctx.fillText(d.name, cx, y); y += 80 * unit; }
  ctx.fillStyle = gold(ctx, cx - 300, y - 30, cx + 300, y + 30); fitText(ctx, d.className, col, 64 * unit, '400'); ctx.fillText(d.className, cx, y);
  y += (wide ? 76 : 110) * unit;
  // stats
  const stats: [string, string][] = [[String(d.score), d.lang === 'ta' ? 'புள்ளிகள்' : 'SCORE'], [`${d.accuracy}%`, d.lang === 'ta' ? 'துல்லியம்' : 'ACCURACY'], [`${d.correct}/${d.total}`, d.lang === 'ta' ? 'சரி' : 'CORRECT']];
  const gap = (wide ? 210 : 290) * unit;
  stats.forEach(([v, l], i) => {
    const x = cx + (i - 1) * gap;
    ctx.fillStyle = INK; ctx.font = `400 ${(wide ? 62 : 84) * unit}px ${FONTS}`; ctx.fillText(v, x, y);
    ctx.fillStyle = '#7a705f'; ctx.font = `500 ${20 * unit}px ${SANS}`; ctx.fillText(l, x, y + (wide ? 44 : 56) * unit);
  });
  y += (wide ? 110 : 160) * unit;
  ctx.fillStyle = '#7a705f'; fitText(ctx, d.modeLabel, col, 26 * unit, '500'); ctx.fillText(d.modeLabel, cx, y);
  y += (wide ? 50 : 80) * unit;
  ctx.fillStyle = '#c8102e'; fitText(ctx, d.challenge, col, (wide ? 34 : 46) * unit, '400'); ctx.fillText(d.challenge, cx, y);
  // footer
  ctx.fillStyle = INK;
  ctx.font = `600 ${22 * unit}px ${SANS}`;
  ctx.fillText(CONFIG.gameUrl.replace(/^https?:\/\//, ''), w / 2, h - m * 1.75);
  ctx.fillStyle = '#7a705f'; ctx.font = `400 ${17 * unit}px ${SANS}`;
  ctx.fillText(`#${CONFIG.hashtag}  ·  ${CONFIG.brand}`, w / 2, h - m * 1.45);
  return canvas;
}

export function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
}

let downloadsNs: any = null;
const inArtifact = typeof window !== 'undefined' && !!(window as any).claude?.use;
if (inArtifact) { Promise.resolve((window as any).claude.use('downloads')).then((d: any) => { downloadsNs = d; }).catch(() => {}); }
/** True when saving a file can work here (always on a normal website; in a Claude artifact, once the capability is ready). */
export const canSave = () => !inArtifact || !!downloadsNs;

/** Saves a file. Inside a Claude artifact it uses the downloads capability; on a normal site it uses a link. */
export async function saveFile(filename: string, blob: Blob): Promise<'saved' | 'declined' | 'failed'> {
  if (inArtifact) {
    if (!downloadsNs) return 'failed';
    try { await downloadsNs.save({ filename, data: blob }); return 'saved'; }
    catch (e: any) { return e?.code === 'declined' ? 'declined' : 'failed'; }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); return 'saved';
  } catch { return 'failed'; }
}
