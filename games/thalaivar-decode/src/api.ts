// Optional leaderboard client. With no CONFIG.apiBase, every call resolves to null and the game stays offline.
import { CONFIG } from './config';

export interface BoardRow { rank: number; name: string; district: string | null; score: number; accuracy: number }
export interface Board { day: string; participants: number; daily: BoardRow[]; allTime: BoardRow[] }
export const leaderboardEnabled = () => !!CONFIG.apiBase;

export async function fetchBoard(day: string): Promise<Board | null> {
  if (!CONFIG.apiBase) return null;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/leaderboard?day=${encodeURIComponent(day)}`);
    if (!r.ok) return null;
    return (await r.json()) as Board;
  } catch { return null; }
}

export interface Submission {
  day: string; deviceId: string; name: string; district: string;
  answers: { qid: string; choice: string | null; ms: number; extraTime?: boolean; skipped?: boolean }[];
}
export async function submitScore(s: Submission): Promise<{ ok: boolean; score?: number; rank?: number; error?: string }> {
  if (!CONFIG.apiBase) return { ok: false, error: 'offline' };
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(s) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, ...j } : { ok: false, error: j.error || String(r.status) };
  } catch { return { ok: false, error: 'network' }; }
}
