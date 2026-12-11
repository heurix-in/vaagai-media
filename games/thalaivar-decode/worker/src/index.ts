// THALAIVAR DECODE leaderboard: Cloudflare Worker + D1.
// GET  /api/leaderboard?day=YYYY-MM-DD   daily top 20, all-time top 20, real participant count
// POST /api/submit                        { day, deviceId, name, district, answers[] }
import { dailyKey } from '../../src/game/engine';
import { scoreSubmission, type SubAnswer } from './score';

export interface Env { DB: D1Database; ALLOWED_ORIGIN: string; IP_SALT: string; RATE_LIMIT_PER_HOUR?: string }

const json = (body: unknown, status: number, cors: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? '';
    const allowed = env.ALLOWED_ORIGIN.split(',').map((s) => s.trim());
    const cors: HeadersInit = { 'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0], 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('day') ?? '') ? url.searchParams.get('day')! : dailyKey();
      const [count, daily, all] = await env.DB.batch([
        env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE day = ?').bind(day),
        env.DB.prepare('SELECT name, district, score, accuracy FROM scores WHERE day = ? ORDER BY score DESC, created_at ASC LIMIT 20').bind(day),
        env.DB.prepare(`SELECT name, district, score, accuracy FROM scores s WHERE score = (SELECT MAX(score) FROM scores WHERE device_hash = s.device_hash)
                        GROUP BY device_hash ORDER BY score DESC, created_at ASC LIMIT 20`),
      ]);
      const rows = (r: any) => (r.results as any[]).map((x, i) => ({ rank: i + 1, name: x.name, district: x.district || null, score: x.score, accuracy: x.accuracy }));
      return json({ day, participants: (count.results[0] as any).n, daily: rows(daily), allTime: rows(all) }, 200, { ...cors, 'cache-control': 'public, max-age=30' });
    }

    if (req.method === 'POST' && url.pathname === '/api/submit') {
      let body: any;
      try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400, cors); }
      const today = dailyKey();
      if (body.day !== today) return json({ error: 'not_today' }, 400, cors);
      const deviceId = clean(body.deviceId, 64);
      if (deviceId.length < 8) return json({ error: 'bad_device' }, 400, cors);
      const ip = req.headers.get('cf-connecting-ip') ?? '0.0.0.0';
      const ipHash = await sha256(`${env.IP_SALT}:${ip}`);
      const deviceHash = await sha256(`${env.IP_SALT}:${deviceId}`);
      const limit = Number(env.RATE_LIMIT_PER_HOUR ?? 20);
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE ip_hash = ? AND created_at > datetime('now', '-1 hour')").bind(ipHash).first<{ n: number }>();
      if ((recent?.n ?? 0) >= limit) return json({ error: 'rate_limited' }, 429, cors);
      await env.DB.prepare('INSERT INTO submissions (ip_hash) VALUES (?)').bind(ipHash).run();

      const result = scoreSubmission(today, body.answers as SubAnswer[]);
      if (!result.ok) return json({ error: result.error }, 400, cors);
      const name = clean(body.name, 40) || 'Fan';
      const district = clean(body.district, 40) || null;
      try {
        await env.DB.prepare('INSERT INTO scores (day, device_hash, name, district, score, correct, accuracy) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(today, deviceHash, name, district, result.score, result.correct, result.accuracy).run();
      } catch { return json({ error: 'already_played' }, 409, cors); }
      const better = await env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE day = ? AND score > ?').bind(today, result.score).first<{ n: number }>();
      return json({ score: result.score, rank: (better?.n ?? 0) + 1 }, 200, cors);
    }
    return json({ error: 'not_found' }, 404, cors);
  },
};
