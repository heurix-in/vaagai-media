// localStorage wrapper. Every call is guarded, so the game still works where storage is blocked.
const PREFIX = 'td:';
const mem = new Map<string, string>();
function get(k: string): string | null { try { return localStorage.getItem(PREFIX + k); } catch { return mem.get(k) ?? null; } }
function set(k: string, v: string) { try { localStorage.setItem(PREFIX + k, v); } catch { mem.set(k, v); } }
export function load<T>(k: string, fallback: T): T { const v = get(k); if (v == null) return fallback; try { return JSON.parse(v) as T; } catch { return fallback; } }
export function save(k: string, v: unknown) { set(k, JSON.stringify(v)); }

export interface Prefs { lang: 'en' | 'ta'; muted: boolean; untimed: boolean; reduced: boolean }
export const prefs = {
  get: (): Prefs => load<Prefs>('prefs', { lang: 'en', muted: true, untimed: false, reduced: false }),
  set: (p: Prefs) => save('prefs', p),
};
export function unlockedLevel(mode: string): number { return load<number>(`unlock:${mode}`, 1); }
export function unlock(mode: string, level: number) { if (level > unlockedLevel(mode)) save(`unlock:${mode}`, Math.min(5, level)); }
export function personalBest(key: string): number { return load<number>(`best:${key}`, 0); }
export function recordBest(key: string, score: number): boolean { const prev = personalBest(key); if (score > prev) { save(`best:${key}`, score); return true; } return false; }
export function deviceId(): string {
  let id = load<string>('device', '');
  if (!id) { id = (crypto as any).randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); save('device', id); }
  return id;
}
export function dailyPlayed(day: string): number | null { return load<number | null>(`daily:${day}`, null); }
export function markDaily(day: string, score: number) { save(`daily:${day}`, score); }
