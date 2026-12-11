import { CONFIG } from './config';
let ready = false;
export function initAnalytics() {
  if (!CONFIG.gaId || ready || typeof document === 'undefined') return;
  ready = true;
  const s = document.createElement('script'); s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${CONFIG.gaId}`; document.head.appendChild(s);
  const w = window as any; w.dataLayer = w.dataLayer || []; w.gtag = function () { w.dataLayer.push(arguments); };
  w.gtag('js', new Date()); w.gtag('config', CONFIG.gaId);
}
export function track(event: string, params: Record<string, unknown> = {}) { try { (window as any).gtag?.('event', event, params); } catch { /* ignore */ } }
