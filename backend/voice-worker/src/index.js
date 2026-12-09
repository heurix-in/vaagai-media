/**
 * Vaagai People's Voice opinion server on Cloudflare (Worker + one SQLite Durable Object).
 * A copy of the Vaagai Awards voting server with its own poll list and its own database, so the awards are never
 * touched. Same request format and the same fair-voting checks: one vote per device and poll, a phone/network
 * check, a per-network hourly limit, and owner tools (export, stats, summary, remove, restore) behind ADMIN_KEY.
 * Open to everyone. To close it again for a preview, set the PIN variable to a 4-digit PIN.
 * Extra bot block (People's Voice only): every vote needs a signed one-time token that the page asks for when it opens,
 * and the vote only counts if it arrives a few seconds after the token was issued. A sudden jump for one option is not
 * counted straight away: those votes are held (held_votes) for the owner to release or set aside. The hold is OFF by
 * default; set the SURGE_HOLD variable to "on" to use it.
 */

import { DurableObject } from 'cloudflare:workers';

export const OPTIONS = {
  // People's Voice poll 1: the proposed new Secretariat at Pattinapakkam.
  'secretariat-pattinapakkam': ['support', 'reconsider', 'unsure'],
};
const DEFAULT_CLOSES = '2099-12-31T23:59:00+05:30'; // opinion polls stay open until the owner sets CLOSES_AT
const DEFAULT_PIN_OFF_AT = 'none'; // no automatic switch-off time; the PIN setting alone decides (default "off")
const POLL_NAME = 'vaagai-voice';
const ORIGINS = ['https://vaagaimedia.in', 'https://www.vaagaimedia.in'];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const isCat = (c) => Object.prototype.hasOwnProperty.call(OPTIONS, c);
const isOpt = (c, o) => isCat(c) && OPTIONS[c].includes(o);
const devOk = (d) => typeof d === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(d);
const ist = (t) => new Date(t + 5.5 * 36e5).toISOString().replace('T', ' ').slice(0, 19);
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"' : s; };
const safeEq = (a, b) => {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0;
};
/* The network a vote came from: an IPv6 /64 (one home or phone connection), or the IPv4 address. */
const HEX = /^[a-f0-9]{16,64}$/;
/* Network ids (hashed, never the raw address) that ran vote-stuffing scripts on 5 Dec 2026. */
const BLOCKED_IPS = new Set(['5c0ca722569c', '1b5b93503e85']);
/* At most this many votes per category per hour from one network (home Wi-Fi, an IPv6 /64, one IPv4 address). */
const NET_HOURLY_CAP = 20;
/* One-time vote token: a vote counts only this long after the page asked for its token, and the token expires after 6 hours. */
const TOKEN_MIN_MS = 4000;
const TOKEN_MAX_MS = 6 * 36e5;
/* Surge hold: when one option gets this many votes in 10 minutes, at least 90% of all votes in that time, and at least
   5x its usual pace over the hour before, new votes for it are held for review instead of counted. */
const SURGE_WINDOW_MS = 10 * 60e3, SURGE_MIN = 30, SURGE_SHARE = 0.9, SURGE_FACTOR = 5;
const VOTE_COLS = 'device, cat, opt, t, fp, ua, ip, src, dfp, net, hw';
export function netOf(addr) {
  addr = String(addr || '').trim().toLowerCase();
  if (!addr.includes(':')) return addr;
  const [head, tail] = addr.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined && tail ? tail.split(':') : [];
  const full = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((x) => (parseInt(x || '0', 16) || 0).toString(16)).join(':') + '::/64';
}
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, msg) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(msg))).slice(0, 24);
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allow = ORIGINS.includes(origin) || LOCAL.test(origin) ? origin : ORIGINS[0];
    const cors = { 'Access-Control-Allow-Origin': allow, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const stub = env.POLL.get(env.POLL.idFromName(POLL_NAME));
    const res = await stub.fetch(req);
    if (res.status === 101) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};

export class Poll extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env || {};
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS votes (device TEXT NOT NULL, cat TEXT NOT NULL, opt TEXT NOT NULL, t INTEGER NOT NULL,
      fp TEXT, ua TEXT, ip TEXT, src TEXT, PRIMARY KEY (device, cat))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS voters (device TEXT PRIMARY KEY, city TEXT, age TEXT, voted INTEGER, t INTEGER, src TEXT)`);
    for (const col of ['dfp', 'net', 'hw']) {
      try { this.sql.exec('SELECT ' + col + ' FROM votes LIMIT 1'); } catch (e) { this.sql.exec('ALTER TABLE votes ADD COLUMN ' + col + ' TEXT'); }
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS votes_phone ON votes (cat, dfp, net)');
    /* "What did this phone already pick?" looks rows up by phone + network: without this index it reads the whole table. */
    this.sql.exec('CREATE INDEX IF NOT EXISTS votes_phone_net ON votes (dfp, net)');
    /* "hw" is a second, hardware-only phone id (screen, graphics chip, cores, time zone). It reads the same in Chrome and
       in the X / Instagram app's own browser, where the full phone id can differ (language list, canvas, memory). */
    this.sql.exec('CREATE INDEX IF NOT EXISTS votes_hw_net ON votes (hw, net)');
    /* The owner screen's "latest votes" and "last hour" read only recent rows through this. */
    this.sql.exec('CREATE INDEX IF NOT EXISTS votes_time ON votes (t)');
    /* Speed limit: "how many votes in this category from this network in the last hour" reads only those rows. */
    this.sql.exec('CREATE INDEX IF NOT EXISTS votes_net_cat ON votes (net, cat, t)');
    /* Votes set aside by the owner (bots, scripts). Kept, not deleted, so a removal can be checked or undone. */
    this.sql.exec(`CREATE TABLE IF NOT EXISTS removed_votes (device TEXT, cat TEXT, opt TEXT, t INTEGER, fp TEXT, ua TEXT, ip TEXT, src TEXT,
      dfp TEXT, net TEXT, hw TEXT, removed_at INTEGER, reason TEXT)`);
    /* Votes held back by the surge rule, waiting for the owner. Same columns as votes. */
    this.sql.exec(`CREATE TABLE IF NOT EXISTS held_votes (device TEXT NOT NULL, cat TEXT NOT NULL, opt TEXT NOT NULL, t INTEGER NOT NULL,
      fp TEXT, ua TEXT, ip TEXT, src TEXT, dfp TEXT, net TEXT, hw TEXT, PRIMARY KEY (device, cat))`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS held_time ON held_votes (t)');
    /* Vote tokens already used (a token works once). */
    this.sql.exec('CREATE TABLE IF NOT EXISTS used_tokens (nonce TEXT PRIMARY KEY, t INTEGER)');
    this.priorCache = {};
    this.tally = null;
    /* Screens send "ping" to keep the connection open; answered without waking the object. */
    if (typeof this.ctx.setWebSocketAutoResponse === 'function' && typeof WebSocketRequestResponsePair === 'function') {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    }
  }

  /* ---------- settings ---------- */
  pinSetting() { const p = this.env.PIN; return p === undefined || p === null || String(p).trim() === '' ? 'off' : String(p).trim(); }
  /* The PIN switches itself off at PIN_OFF_AT (launch time); set the PIN_OFF_AT variable to "none" to disable that. */
  pinOffAt() { const v = this.env.PIN_OFF_AT === undefined ? DEFAULT_PIN_OFF_AT : String(this.env.PIN_OFF_AT); const t = Date.parse(v); return isNaN(t) ? Infinity : t; }
  pinOff() { return this.pinSetting().toLowerCase() === 'off' || Date.now() >= this.pinOffAt(); }
  /* A device that has already voted keeps access when the PIN changes (its random device id is its pass). */
  hasVoted(device) { return devOk(device) && this.sql.exec('SELECT 1 AS x FROM votes WHERE device = ? LIMIT 1', device).toArray().length > 0; }
  pinOk(p, device) { return this.pinOff() || String(p || '') === this.pinSetting() || this.hasVoted(device); }
  closesAt() { const t = Date.parse(this.env.CLOSES_AT || DEFAULT_CLOSES); return isNaN(t) ? Date.parse(DEFAULT_CLOSES) : t; }
  adminOk(k) { return safeEq(k, this.env.ADMIN_KEY); }

  /* ---------- one-time vote token ---------- */
  minWait() { const v = this.env.TOKEN_MIN_MS; return v === undefined || v === '' || isNaN(+v) ? TOKEN_MIN_MS : +v; }
  tokenSecret() { return 'vaagai-voice-token|' + (this.env.TOKEN_KEY || this.env.ADMIN_KEY || this.memKey || (this.memKey = crypto.randomUUID())); }
  async mintToken(device) {
    const t = Date.now().toString(36), nonce = toHex(crypto.getRandomValues(new Uint8Array(8)));
    return t + '.' + nonce + '.' + await hmac(this.tokenSecret(), t + '|' + nonce + '|' + device);
  }
  /* Checks the signature, the device it was issued to and its age. Whether it was already used is checked inside vote(). */
  async checkToken(tok, device) {
    const m = /^([a-z0-9]{6,12})\.([a-f0-9]{16})\.([a-f0-9]{24})$/.exec(String(tok || ''));
    if (!m || !devOk(device)) return { status: tok ? 'invalid' : 'missing' };
    if (!safeEq(await hmac(this.tokenSecret(), m[1] + '|' + m[2] + '|' + device), m[3])) return { status: 'invalid' };
    const age = Date.now() - parseInt(m[1], 36);
    if (age < 0) return { status: 'invalid' };
    if (age < this.minWait()) return { status: 'early', retryMs: this.minWait() - age };
    if (age > TOKEN_MAX_MS) return { status: 'expired' };
    return { status: 'ok', nonce: m[2] };
  }

  /* ---------- surge hold ---------- */
  /* How many votes (counted or held) this option usually gets per 10 minutes, from the hour before the last 10 minutes. */
  priorRate(cat, opt, now) {
    const key = cat + '|' + opt, c = this.priorCache[key];
    if (c && now - c.t < 6e4) return c.v;
    const lo = now - SURGE_WINDOW_MS - 36e5, hi = now - SURGE_WINDOW_MS;
    const n = this.sql.exec(`SELECT (SELECT COUNT(*) FROM votes WHERE cat = ? AND opt = ? AND t > ? AND t <= ?)
      + (SELECT COUNT(*) FROM held_votes WHERE cat = ? AND opt = ? AND t > ? AND t <= ?) AS n`, cat, opt, lo, hi, cat, opt, lo, hi).one().n;
    const v = n / 6;
    this.priorCache[key] = { t: now, v };
    return v;
  }
  surgeHold(cat, opt, now) {
    if (String(this.env.SURGE_HOLD || 'off').toLowerCase() !== 'on') return false; // off unless SURGE_HOLD is set to "on"
    const since = now - SURGE_WINDOW_MS;
    const rows = this.sql.exec(`SELECT opt, COUNT(*) AS n FROM (SELECT opt FROM votes WHERE cat = ? AND t > ? UNION ALL SELECT opt FROM held_votes WHERE cat = ? AND t > ?) GROUP BY opt`, cat, since, cat, since).toArray();
    let total = 1, mine = 1; // this vote counts too
    for (const r of rows) { total += r.n; if (r.opt === opt) mine += r.n; }
    if (mine < SURGE_MIN || mine / total < SURGE_SHARE) return false;
    return mine >= SURGE_FACTOR * Math.max(this.priorRate(cat, opt, now), 2);
  }
  heldOf(device) {
    const h = {};
    if (devOk(device)) for (const r of this.sql.exec('SELECT cat, opt FROM held_votes WHERE device = ?', device).toArray()) if (isOpt(r.cat, r.opt)) h[r.cat] = r.opt;
    return h;
  }

  /* ---------- counts, always from the stored rows ---------- */
  getTally() {
    if (this.tally) return this.tally;
    const counts = {};
    let total = 0;
    for (const r of this.sql.exec('SELECT cat, opt, COUNT(*) AS n FROM votes GROUP BY cat, opt').toArray()) {
      if (!isOpt(r.cat, r.opt)) continue;
      (counts[r.cat] = counts[r.cat] || {})[r.opt] = r.n;
      total += r.n;
    }
    const cats = Object.keys(OPTIONS);
    const voters = this.sql.exec(`SELECT COUNT(DISTINCT device) AS n FROM votes WHERE cat IN (${cats.map(() => '?').join(',')})`, ...cats).one().n;
    const live = this.sql.exec("SELECT COUNT(*) AS n FROM votes WHERE src = 'live'").one().n;
    this.tally = { counts, voters, total, live, closesAt: new Date(this.closesAt()).toISOString(), at: Date.now() };
    return this.tally;
  }
  mine(device, dfp, net, hw) {
    const m = {};
    if (hw && net) for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE hw = ? AND net = ?', hw, net).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    /* The same phone on the same network keeps its votes even in another browser (the X or Instagram app's own
       browser, a private window, cleared data), so the poll shows what this phone already picked. A device's own vote wins. */
    if (dfp && net) for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE dfp = ? AND net = ?', dfp, net).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE device = ?', device).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    /* A vote held for review still shows as this device's own pick. */
    return { ...m, ...this.heldOf(device) };
  }
  /* A live vote adds itself to the counts it already holds, so one vote costs a couple of row reads instead of a full
     re-count (the Cloudflare free plan caps rows read per day). Anything else that edits votes calls changed() and recounts. */
  bump(cat, opt, newVoter) {
    const t = this.tally;
    if (!t) return;
    (t.counts[cat] = t.counts[cat] || {})[opt] = (t.counts[cat][opt] || 0) + 1;
    t.total++;
    t.live = (t.live || 0) + 1;
    if (newVoter) t.voters++;
    t.at = Date.now();
  }
  changed(keep) {
    if (!keep) this.tally = null;
    const msg = JSON.stringify({ type: 'tally', ...this.getTally() });
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch (e) { /* closed */ } }
  }

  /* ---------- live push ---------- */
  attach(ws) {
    this.ctx.acceptWebSocket(ws);
    ws.send(JSON.stringify({ type: 'tally', ...this.getTally() }));
  }
  webSocketMessage(ws, msg) { if (msg === 'ping') { try { ws.send('pong'); } catch (e) { /* closed */ } } }
  webSocketClose(ws) { try { ws.close(); } catch (e) { /* already closed */ } }
  webSocketError() {}

  /* ---------- requests ---------- */
  async fetch(req) {
    const url = new URL(req.url);
    const p = Object.fromEntries(url.searchParams);
    try {
      if (url.pathname === '/ws') {
        if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, error: 'websocket' }, 426);
        if (!this.pinOk(p.pin, p.device) && !this.adminOk(p.key)) return json({ ok: false, error: 'pin' }, 403);
        const pair = new WebSocketPair();
        this.attach(pair[1]);
        return new Response(null, { status: 101, webSocket: pair[0] });
      }
      if (url.pathname === '/export.csv') return this.adminOk(p.key) ? this.exportCsv(p.what) : json({ ok: false, error: 'key' }, 403);
      if (url.pathname === '/admin/stats') return this.adminOk(p.key) ? json(this.stats()) : json({ ok: false, error: 'key' }, 403);
      if (url.pathname === '/admin/summary') return this.adminOk(p.key) ? json(this.summary()) : json({ ok: false, error: 'key' }, 403);
      if (url.pathname === '/admin/import' && req.method === 'POST') {
        if (!this.adminOk(p.key)) return json({ ok: false, error: 'key' }, 403);
        return json(this.importRows(await req.json()));
      }
      if (url.pathname === '/admin/remove' && req.method === 'POST') {
        if (!this.adminOk(p.key)) return json({ ok: false, error: 'key' }, 403);
        return json(this.removeVotes(await req.json()));
      }
      if (url.pathname === '/admin/restore' && req.method === 'POST') {
        if (!this.adminOk(p.key)) return json({ ok: false, error: 'key' }, 403);
        return json(this.restoreVotes(await req.json()));
      }
      if (url.pathname === '/admin/held') return this.adminOk(p.key) ? json(this.heldSummary()) : json({ ok: false, error: 'key' }, 403);
      if ((url.pathname === '/admin/held/release' || url.pathname === '/admin/held/discard') && req.method === 'POST') {
        if (!this.adminOk(p.key)) return json({ ok: false, error: 'key' }, 403);
        return json(this.reviewHeld(await req.json(), url.pathname.endsWith('/release')));
      }
      if (url.pathname !== '/') return json({ ok: false, error: 'not_found' }, 404);
      if (req.method === 'GET' && p.a === 'token') {
        if (!this.pinOk(p.pin, p.device)) return json({ ok: false, error: 'pin' });
        if (!devOk(p.device)) return json({ ok: false, error: 'device' });
        return json({ ok: true, token: await this.mintToken(p.device), minWaitMs: this.minWait(), at: Date.now() });
      }
      if (req.method === 'GET') {
        const addr = req.headers.get('CF-Connecting-IP') || '';
        return json(this.get(p, p.mine === '1' && addr ? await sha('vaagai26net|' + netOf(addr)) : ''));
      }
      if (req.method === 'POST') {
        let b;
        try { b = JSON.parse(await req.text()); } catch (e) { return json({ ok: false, error: 'bad_request' }); }
        if (!b || typeof b !== 'object') return json({ ok: false, error: 'bad_request' });
        const addr = req.headers.get('CF-Connecting-IP') || '';
        const ip = addr ? await sha('vaagai26|' + addr) : '', net = addr ? await sha('vaagai26net|' + netOf(addr)) : '';
        if (b.kind === 'about') return json(this.saveAbout(b));
        return json(this.vote(b, ip, net, await this.checkToken(b.token, b.device)));
      }
      return json({ ok: false, error: 'method' }, 405);
    } catch (e) {
      return json({ ok: false, error: 'server' }, 500);
    }
  }

  get(p, net) {
    if (!this.pinOk(p.pin, p.device)) return { ok: false, error: 'pin' };
    if (p.a === 'check') return { ok: true, open: this.pinOff() };
    const res = { ok: true, ...this.getTally() };
    if (devOk(p.device) && p.mine === '1') {
      const hw = HEX.test(p.hw || '') ? p.hw : '';
      /* Votes cast before the hardware id existed get it the next time their own browser opens the poll. */
      if (hw) this.sql.exec("UPDATE votes SET hw = ? WHERE device = ? AND (hw IS NULL OR hw = '')", hw, p.device);
      res.mine = this.mine(p.device, HEX.test(p.dfp || '') ? p.dfp : '', net, hw);
      const h = this.heldOf(p.device);
      if (Object.keys(h).length) res.held = Object.keys(h);
    }
    return res;
  }

  vote(b, ip, net, tok) {
    if (!this.pinOk(b.pin, b.device)) return { ok: false, error: 'pin' };
    const dev = b.device, cat = String(b.cat || ''), opt = String(b.opt || '');
    if (!devOk(dev)) return { ok: false, error: 'device' };
    if (!isOpt(cat, opt)) return { ok: false, error: 'option' };
    if (Date.now() >= this.closesAt()) return { ok: false, error: 'closed' };
    const prev = this.sql.exec('SELECT opt FROM votes WHERE device = ? AND cat = ?', dev, cat).toArray()[0];
    const prevHeld = prev ? null : this.sql.exec('SELECT opt FROM held_votes WHERE device = ? AND cat = ?', dev, cat).toArray()[0];
    if (prev || prevHeld) {
      /* Already voted here: a retry of the same vote counts as success, a different pick is refused. */
      const was = (prev || prevHeld).opt;
      const r = { ...this.getTally(), ok: was === opt, duplicate: true, pick: was, mine: this.mine(dev) };
      if (prevHeld) r.held = true;
      if (!r.ok) r.error = 'already_voted';
      return r;
    }
    const dfp = typeof b.dfp === 'string' && HEX.test(b.dfp) ? b.dfp : '';
    const hw = typeof b.hw === 'string' && HEX.test(b.hw) ? b.hw : '';
    if (BLOCKED_IPS.has(ip)) return { ok: false, error: 'busy' };
    /* The poll page always sends its phone ids; a request without them is a script calling the server directly. */
    if (!dfp && !hw) return { ok: false, error: 'device_check' };
    /* One-time token from the page: signed for this device, old enough, and not used before. */
    if (!tok || tok.status === 'early') return tok && tok.status === 'early' ? { ok: false, error: 'too_fast', retryMs: tok.retryMs } : { ok: false, error: 'token' };
    if (tok.status !== 'ok') return { ok: false, error: 'token' };
    if (this.sql.exec('SELECT 1 AS x FROM used_tokens WHERE nonce = ?', tok.nonce).toArray().length) return { ok: false, error: 'token' };
    if (net && this.sql.exec('SELECT (SELECT COUNT(*) FROM votes WHERE net = ? AND cat = ? AND t > ?) + (SELECT COUNT(*) FROM held_votes WHERE net = ? AND cat = ? AND t > ?) AS n',
      net, cat, Date.now() - 36e5, net, cat, Date.now() - 36e5).one().n >= NET_HOURLY_CAP) {
      return { ok: false, error: 'busy' };
    }
    if (net && (dfp || hw)) {
      /* Same phone, same network, new device ID (the X or Instagram browser, a private window, cleared data): the first vote stands. */
      const same = (dfp && this.sql.exec('SELECT opt FROM votes WHERE cat = ? AND dfp = ? AND net = ? LIMIT 1', cat, dfp, net).toArray()[0])
        || (hw && this.sql.exec('SELECT opt FROM votes WHERE hw = ? AND net = ? AND cat = ? LIMIT 1', hw, net, cat).toArray()[0])
        || (dfp && this.sql.exec('SELECT opt FROM held_votes WHERE cat = ? AND dfp = ? AND net = ? LIMIT 1', cat, dfp, net).toArray()[0])
        || (hw && this.sql.exec('SELECT opt FROM held_votes WHERE hw = ? AND net = ? AND cat = ? LIMIT 1', hw, net, cat).toArray()[0]);
      if (same) return { ...this.getTally(), ok: false, error: 'same_phone', pick: same.opt };
    }
    const now = Date.now();
    const row = [dev, cat, opt, now, String(b.fp || '').slice(0, 16), String(b.ua || '').slice(0, 160), ip || '', 'live', dfp, net || '', hw];
    this.sql.exec('INSERT INTO used_tokens (nonce, t) VALUES (?, ?)', tok.nonce, now);
    if (Math.random() < 0.02) this.sql.exec('DELETE FROM used_tokens WHERE t < ?', now - 2 * TOKEN_MAX_MS);
    if (this.surgeHold(cat, opt, now)) {
      /* A sudden jump for one option: keep the vote aside for the owner instead of counting it. */
      this.sql.exec('INSERT INTO held_votes (' + VOTE_COLS + ') VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...row);
      return { ...this.getTally(), ok: true, held: true, pick: opt, mine: this.mine(dev) };
    }
    const newVoter = !this.hasVoted(dev);
    this.getTally();
    this.sql.exec('INSERT INTO votes (' + VOTE_COLS + ') VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...row);
    this.bump(cat, opt, newVoter);
    this.changed(true);
    return { ...this.getTally(), ok: true, pick: opt, mine: this.mine(dev) };
  }

  saveAbout(b) {
    if (!this.pinOk(b.pin, b.device)) return { ok: false, error: 'pin' };
    if (!devOk(b.device)) return { ok: false, error: 'device' };
    const city = String(b.city || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (city && !/^[\p{L}\p{M} .,'()-]+$/u.test(city)) return { ok: false, error: 'city' };
    const age = String(b.age === undefined || b.age === null ? '' : b.age).trim();
    if (age && !(/^\d{1,3}$/.test(age) && +age >= 10 && +age <= 100)) return { ok: false, error: 'age' };
    if (!city && !age) return { ok: false, error: 'empty' };
    const voted = Object.keys(this.mine(b.device)).length;
    this.sql.exec(`INSERT INTO voters (device, city, age, voted, t, src) VALUES (?, ?, ?, ?, ?, 'live')
      ON CONFLICT(device) DO UPDATE SET city = excluded.city, age = excluded.age, voted = excluded.voted, t = excluded.t, src = 'live'`,
      b.device, city, age, voted, Date.now());
    return { ok: true };
  }

  /* ---------- owner tools ---------- */
  stats() {
    const t = this.getTally();
    const live = t.live;
    const voters = this.sql.exec('SELECT COUNT(*) AS n FROM voters').one().n;
    const held = this.sql.exec('SELECT COUNT(*) AS n FROM held_votes').one().n;
    return { ok: true, total: t.total, held, devices: t.voters, liveVotes: live, importedVotes: t.total - live, cityAgeAnswers: voters, counts: t.counts };
  }
  summary() {
    const st = this.stats();
    const cityRows = this.sql.exec("SELECT city FROM voters WHERE city <> ''").toArray();
    const byCity = {};
    for (const r of cityRows) {
      const k = r.city.trim().toLowerCase().replace(/\s+/g, ' ');
      const e = byCity[k] || (byCity[k] = { name: r.city.trim(), n: 0 });
      e.n++;
    }
    const cities = Object.values(byCity).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 30).map((e) => [e.name, e.n]);
    const groups = [['Under 18', 10, 17], ['18–24', 18, 24], ['25–34', 25, 34], ['35–44', 35, 44], ['45–54', 45, 54], ['55+', 55, 200]];
    const ages = groups.map(([label]) => [label, 0]);
    let ageAnswers = 0;
    for (const r of this.sql.exec("SELECT age FROM voters WHERE age <> ''").toArray()) {
      const a = +r.age; const i = groups.findIndex(([, lo, hi]) => a >= lo && a <= hi);
      if (i >= 0) { ages[i][1]++; ageAnswers++; }
    }
    const recent = this.sql.exec('SELECT t, cat, opt, src FROM votes ORDER BY t DESC LIMIT 25').toArray().map((r) => [r.t, r.cat, r.opt, r.src]);
    const perHour = this.sql.exec('SELECT COUNT(*) AS n FROM votes WHERE t > ?', Date.now() - 36e5).one().n;
    return { ...st, cities, ages, ageAnswers, recent, lastHour: perHour, pin: this.pinOff() ? 'off' : 'on', closesAt: new Date(this.closesAt()).toISOString(), at: Date.now() };
  }
  exportCsv(what) {
    let rows;
    if (what === 'voters') {
      rows = [['Time (IST)', 'Device', 'City', 'Age', 'Categories voted', 'Source']];
      for (const r of this.sql.exec('SELECT * FROM voters ORDER BY t').toArray()) rows.push([ist(r.t), r.device, r.city, r.age, r.voted, r.src]);
    } else if (what === 'held') {
      rows = [['Time (IST)', 'Device', 'Category', 'Option', 'Browser check', 'Network check', 'Phone check', 'Source', 'Browser']];
      for (const r of this.sql.exec('SELECT * FROM held_votes ORDER BY t').toArray()) rows.push([ist(r.t), r.device, r.cat, r.opt, r.fp, r.ip, (r.dfp || '').slice(0, 12), r.src, r.ua]);
    } else {
      rows = [['Time (IST)', 'Device', 'Category', 'Option', 'Browser check', 'Network check', 'Phone check', 'Source', 'Browser']];
      for (const r of this.sql.exec('SELECT * FROM votes ORDER BY t').toArray()) rows.push([ist(r.t), r.device, r.cat, r.opt, r.fp, r.ip, (r.dfp || '').slice(0, 12), r.src, r.ua]);
    }
    return new Response(rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  /* Sets votes aside into removed_votes. Every filter given must match (AND). ips / fp / ua narrow it to the bot;
     "since" is required so an empty filter can never sweep the whole poll. dry: true only counts. */
  voteFilter(f) {
    f = f || {};
    const where = ["src = 'live'"], args = [];
    const since = Date.parse(f.since || ''); if (isNaN(since)) return null;
    where.push('t >= ?'); args.push(since);
    const until = Date.parse(f.until || ''); if (!isNaN(until)) { where.push('t <= ?'); args.push(until); }
    const ips = Array.isArray(f.ips) ? f.ips.filter((x) => /^[a-f0-9]{12}$/.test(x)) : [];
    if (ips.length) { where.push('ip IN (' + ips.map(() => '?').join(',') + ')'); args.push(...ips); }
    if (f.ua) { where.push('ua = ?'); args.push(String(f.ua)); }
    if (f.fp) { where.push('fp = ?'); args.push(String(f.fp)); }
    if (f.emptyPhone) where.push("(dfp IS NULL OR dfp = '') AND (hw IS NULL OR hw = '')");
    if (Array.isArray(f.cats) && f.cats.length) { where.push('cat IN (' + f.cats.map(() => '?').join(',') + ')'); args.push(...f.cats.map(String)); }
    if (!ips.length && !f.ua && !f.fp) return null;
    return { sql: where.join(' AND '), args };
  }
  removeVotes(f) {
    const w = this.voteFilter(f);
    if (!w) return { ok: false, error: 'filter' };
    const by = {};
    for (const r of this.sql.exec('SELECT cat, opt, COUNT(*) AS n FROM votes WHERE ' + w.sql + ' GROUP BY cat, opt', ...w.args).toArray()) by[r.cat + '/' + r.opt] = r.n;
    const n = Object.values(by).reduce((a, b) => a + b, 0);
    if (f.dry || !n) return { ok: true, dry: !!f.dry, matched: n, byOption: by };
    const reason = String(f.reason || 'removed').slice(0, 80);
    this.sql.exec(`INSERT INTO removed_votes SELECT device, cat, opt, t, fp, ua, ip, src, dfp, net, hw, ?, ? FROM votes WHERE ` + w.sql, Date.now(), reason, ...w.args);
    this.sql.exec('DELETE FROM votes WHERE ' + w.sql, ...w.args);
    this.changed();
    return { ok: true, removed: n, byOption: by, reason, total: this.getTally().total };
  }
  /* Puts back every vote set aside under one reason (a device that has since voted again in that category keeps its new vote). */
  restoreVotes(f) {
    const reason = String((f && f.reason) || '');
    if (!reason) return { ok: false, error: 'reason' };
    const c = this.sql.exec(`INSERT INTO votes (device, cat, opt, t, fp, ua, ip, src, dfp, net, hw)
      SELECT device, cat, opt, t, fp, ua, ip, src, dfp, net, hw FROM removed_votes WHERE reason = ? ON CONFLICT(device, cat) DO NOTHING`, reason);
    this.sql.exec('DELETE FROM removed_votes WHERE reason = ?', reason);
    this.changed();
    return { ok: true, restored: c.rowsWritten, total: this.getTally().total };
  }
  /* Votes the surge rule is holding: how many, for which option, when, and from which networks. */
  heldSummary() {
    const byOption = {};
    for (const r of this.sql.exec('SELECT cat, opt, COUNT(*) AS n, MIN(t) AS a, MAX(t) AS z FROM held_votes GROUP BY cat, opt').toArray()) byOption[r.cat + '/' + r.opt] = { n: r.n, first: ist(r.a), last: ist(r.z) };
    const nets = this.sql.exec('SELECT ip, COUNT(*) AS n FROM held_votes GROUP BY ip ORDER BY n DESC LIMIT 8').toArray().map((r) => [r.ip, r.n]);
    const held = this.sql.exec('SELECT COUNT(*) AS n FROM held_votes').one().n;
    return { ok: true, held, byOption, topSources: nets, counted: this.getTally().total };
  }
  heldFilter(f) {
    f = f || {};
    const where = [], args = [];
    const since = Date.parse(f.since || ''); if (!isNaN(since)) { where.push('t >= ?'); args.push(since); }
    const until = Date.parse(f.until || ''); if (!isNaN(until)) { where.push('t <= ?'); args.push(until); }
    const ips = Array.isArray(f.ips) ? f.ips.filter((x) => /^[a-f0-9]{12}$/.test(x)) : [];
    if (ips.length) { where.push('ip IN (' + ips.map(() => '?').join(',') + ')'); args.push(...ips); }
    if (f.cat) { where.push('cat = ?'); args.push(String(f.cat)); }
    if (f.opt) { where.push('opt = ?'); args.push(String(f.opt)); }
    if (!where.length && f.all !== true) return null; // an empty filter never sweeps everything unless "all" is said outright
    return { sql: where.length ? where.join(' AND ') : '1 = 1', args };
  }
  /* release: put held votes into the count. discard: set them aside (into removed_votes, so they can still be restored). dry: only count. */
  reviewHeld(f, release) {
    const w = this.heldFilter(f);
    if (!w) return { ok: false, error: 'filter' };
    const by = {};
    for (const r of this.sql.exec('SELECT cat, opt, COUNT(*) AS n FROM held_votes WHERE ' + w.sql + ' GROUP BY cat, opt', ...w.args).toArray()) by[r.cat + '/' + r.opt] = r.n;
    const n = Object.values(by).reduce((a, b) => a + b, 0);
    if (f.dry || !n) return { ok: true, dry: !!f.dry, matched: n, byOption: by };
    if (release) {
      this.sql.exec('INSERT INTO votes (' + VOTE_COLS + ') SELECT ' + VOTE_COLS + ' FROM held_votes WHERE ' + w.sql + ' ON CONFLICT(device, cat) DO NOTHING', ...w.args);
    } else {
      const reason = String(f.reason || 'held: set aside').slice(0, 80);
      this.sql.exec('INSERT INTO removed_votes (' + VOTE_COLS + ', removed_at, reason) SELECT ' + VOTE_COLS + ', ?, ? FROM held_votes WHERE ' + w.sql, Date.now(), reason, ...w.args);
    }
    this.sql.exec('DELETE FROM held_votes WHERE ' + w.sql, ...w.args);
    this.changed();
    return { ok: true, [release ? 'released' : 'setAside']: n, byOption: by, total: this.getTally().total };
  }
  /* Copies votes from the old Google Sheet. Safe to run more than once: a device's existing vote is never replaced. */
  importRows(body) {
    const parseT = (s) => { const t = Date.parse(String(s || '').replace(' ', 'T') + '+05:30'); return isNaN(t) ? Date.now() : t; };
    let votes = 0, skipped = 0, voters = 0;
    for (const r of (body && body.votes) || []) {
      const [time, dev, cat, opt, fp, ua] = r || [];
      if (!devOk(dev) || !isOpt(cat, opt)) { skipped++; continue; }
      const c = this.sql.exec(`INSERT INTO votes (device, cat, opt, t, fp, ua, ip, src) VALUES (?, ?, ?, ?, ?, ?, '', 'sheet')
        ON CONFLICT(device, cat) DO NOTHING`, dev, cat, opt, parseT(time), String(fp || '').slice(0, 16), String(ua || '').slice(0, 160));
      if (c.rowsWritten > 0) votes++; else skipped++;
    }
    for (const r of (body && body.voters) || []) {
      const [time, dev, city, age, voted] = r || [];
      if (!devOk(dev)) continue;
      const c = this.sql.exec(`INSERT INTO voters (device, city, age, voted, t, src) VALUES (?, ?, ?, ?, ?, 'sheet') ON CONFLICT(device) DO NOTHING`,
        dev, String(city || '').slice(0, 40), String(age || '').slice(0, 3), +voted || 0, parseT(time));
      if (c.rowsWritten > 0) voters++;
    }
    if (votes) this.changed();
    return { ok: true, importedVotes: votes, skippedVotes: skipped, importedVoters: voters, total: this.getTally().total };
  }
}
