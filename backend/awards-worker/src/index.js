/**
 * Vaagai Awards 2026 voting server on Cloudflare (Worker + one SQLite Durable Object).
 *
 * Same request format as the old Google Apps Script server, so the poll page works with either:
 *   GET  /?a=check&pin=…                PIN check ({ok, open})
 *   GET  /?pin=…[&device=…&mine=1]      current counts (+ this device's votes)
 *   POST /  {pin, device, cat, opt, …}  cast a vote
 *   POST /  {kind:'about', pin, device, city, age}   optional city and age
 *   GET  /ws?pin=…                      WebSocket: new counts are pushed the moment anyone votes
 * Owner-only (need ADMIN_KEY):
 *   GET  /export.csv?key=…&what=votes|voters
 *   GET  /admin/stats?key=…
 *   GET  /admin/summary?key=…           totals, voters, top cities, age groups, latest votes (owner dashboard)
 *   GET  /ws?key=…                       live updates for the owner dashboard
 *   POST /admin/import?key=…  {votes:[[time, device, cat, opt, fp, ua]], voters:[[time, device, city, age, voted]]}
 *
 * Every vote is one row in a SQLite table whose primary key is (device, category), so a device can
 * never have two votes in one category. A second check stops the same phone voting again from a private
 * window or after clearing its data: a vote is refused when the same phone fingerprint ("dfp", sent by the
 * page) has already voted in that category from the same network (IPv6 /64, or the same IPv4 address). All requests run one at a time inside the Durable Object, and
 * the counts are always computed from the stored rows.
 *
 * Settings (Cloudflare dashboard → Worker → Settings → Variables): PIN (default 0000, "off" opens the
 * poll; it also opens by itself at PIN_OFF_AT, default 3 Dec 2026 5:55 pm IST, "none" disables that; devices that
 * have already voted always get in), CLOSES_AT (default 2026-12-30T21:00:00+03:00, Wednesday 9 pm Kuwait time; Couple Creators closes earlier, at CAT_CLOSES). Secret: ADMIN_KEY.
 */

import { DurableObject } from 'cloudflare:workers';

export const OPTIONS = {
  'journalist': ['aravind-gunasekar', 'shabbir-ahmed', 'kannan-jeevanantham', 'savukku-shankar', 'kishore-k-swamy'],
  'content-creator': ['parithabangal', 'kaathadi-club', 'irfans-view', 'vj-siddhu-vlogz', 'nrfm-vlogs'],
  'couple-creators': ['krish-aish', 'abi-jay', 'sathish-deepa', 'kriti-ifthi', 'shakkthi-sabari'],
  'women-creators-ig': ['legidha', 'sameeha', 'manisha', 'hazel-shiny', 'deepika-venkatachalam'],
  'men-creators-ig': ['sarath-kumar', 'kishore', 'rj-deepak', 'mohamed-ashik', 'veeramani-shanmuganathan'],
  'stressbuster': ['kutty-ak-annna', 'maara', 'raagh-ol'],
  'movie': ['baththa', 'mandaadi', 'dc', 'scene', 'blast'],
  'director': ['karthik-subburaj', 'balaji-tharaneetharan', 'arun-matheswaran', 'mathimaran', 'jithu-madhavan'],
  'actor': ['rishikanth', 'sanath', 'suriya', 'soori', 'vijay-sethupathi'],
  'actress': ['nazriya', 'preity-mukundhan', 'mamitha-baiju', 'anishma-anilkumar', 'radhika-sarathkumar'],
  'song': ['chellame-magale', 'raga-of-revenge', 'radhimaa', 'pavazhamalli', 'neelothi'],
  'movie-reviewer': ['baradwaj-rangan', 'trendswood', 'prashanth-rangasamy', 'chrissuccess', 'blue-sattai-maaran', 'karthick-krishna'],
  'podcast': ['angelin', 'sudhir-srinivasan', 'gobinath', 'ashwin', 'baradwaj-rangan', 'madhesh'],
  'theatre-chennai': ['kasi', 'rohini', 'varadaraja', 'kamala', 'vettri', 'gk', 'sangam', 'vidya'],
  'pollster': ['arungiri', 'vyasa', 'macromatrix', 'idam-valam', 'edwin', 'axis-my-india', 'kamakhya-analytics'],
  'tvk-debut': ['outstanding', 'very-good', 'good', 'average', 'disappointing'],
  'food': ['parotta', 'biryani', 'dosa', 'pongal', 'idli'],
  'ai-model': ['claude', 'chatgpt', 'gemini', 'grok', 'deepseek'],
  'destination': ['ooty', 'kodaikanal', 'valparai', 'kolli-hills', 'pondicherry'],
  'tn-city': ['chennai', 'coimbatore', 'madurai', 'tiruchirappalli', 'thoothukudi'],
};
const DEFAULT_CLOSES = '2026-12-30T21:00:00+03:00'; // Wednesday 9 pm Kuwait time (11:30 pm IST)
/* Categories that close earlier than the rest of the poll. Couple Creators, Go-to Journalist and Feel-Good Podcast were closed early. */
const CAT_CLOSES = { 'couple-creators': '2026-12-28T16:30:00+03:00', 'journalist': '2026-12-28T19:55:00+05:30', 'podcast': '2026-12-29T13:43:00+03:00' };
/* Special category "All-time favourite Villain" (its own page, /awards/villain/). One ballot of up to two different
   villains per device. Stored as the two categories below (first pick, second pick), so the same bot checks and the
   same owner tools apply. It is kept out of OPTIONS and out of the main poll's vote and voter totals. */
export const VILLAINS = ['mark-antony', 'neelambari', 'siddharth-abhimanyu', 'vinayak-mahadev', 'athreya', 'bhavani', 'vedha', 'christopher',
  'muthupandi', 'thandavan', 'amudhan', 'sudalai', 'badri', 'chakravarthy', 'kothala-thevar', 'madan', 'deva', 'christian-fletcher',
  'nagaraja-cholan', 'janda', 'dharmalingam-gounder', 'robin'];
const VCATS = ['villain', 'villain-2'];
const VILLAIN_OPENS = '2026-12-28T18:30:00+05:30';
const VILLAIN_CLOSES = '2027-01-02T21:00:00+03:00'; // Saturday 9 pm Kuwait time (11:30 pm IST), its own close, later than the rest of the poll
const DEFAULT_PIN_OFF_AT = '2026-12-03T17:55:00+05:30'; // PIN opens up for everyone at 5:55 pm IST on 3 Dec 2026, ahead of the 6 pm launch
const POLL_NAME = 'vaagai-awards-2026';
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
    this.tally = null;
    /* Screens send "ping" to keep the connection open; answered without waking the object. */
    if (typeof this.ctx.setWebSocketAutoResponse === 'function' && typeof WebSocketRequestResponsePair === 'function') {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    }
  }

  /* ---------- settings ---------- */
  pinSetting() { const p = this.env.PIN; return p === undefined || p === null || String(p).trim() === '' ? '0000' : String(p).trim(); }
  /* The PIN switches itself off at PIN_OFF_AT (launch time); set the PIN_OFF_AT variable to "none" to disable that. */
  pinOffAt() { const v = this.env.PIN_OFF_AT === undefined ? DEFAULT_PIN_OFF_AT : String(this.env.PIN_OFF_AT); const t = Date.parse(v); return isNaN(t) ? Infinity : t; }
  pinOff() { return this.pinSetting().toLowerCase() === 'off' || Date.now() >= this.pinOffAt(); }
  /* A device that has already voted keeps access when the PIN changes (its random device id is its pass). */
  hasVoted(device) { return devOk(device) && this.sql.exec('SELECT 1 AS x FROM votes WHERE device = ? LIMIT 1', device).toArray().length > 0; }
  pinOk(p, device) { return this.pinOff() || String(p || '') === this.pinSetting() || this.hasVoted(device); }
  closesAt() { const t = Date.parse(this.env.CLOSES_AT || DEFAULT_CLOSES); return isNaN(t) ? Date.parse(DEFAULT_CLOSES) : t; }
  /* When voting ends for one category: its own earlier time if it has one, never later than the whole poll. */
  closesAtFor(cat) { const own = Date.parse(CAT_CLOSES[cat]); return isNaN(own) ? this.closesAt() : Math.min(own, this.closesAt()); }
  catCloses() { const o = {}; for (const c of Object.keys(CAT_CLOSES)) o[c] = new Date(this.closesAtFor(c)).toISOString(); return o; }
  adminOk(k) { return safeEq(k, this.env.ADMIN_KEY); }

  /* ---------- counts, always from the stored rows ---------- */
  getTally() {
    if (this.tally) return this.tally;
    const counts = {}, vc = {};
    let total = 0, vtotal = 0;
    for (const r of this.sql.exec('SELECT cat, opt, COUNT(*) AS n FROM votes GROUP BY cat, opt').toArray()) {
      if (VCATS.includes(r.cat) && VILLAINS.includes(r.opt)) { vc[r.opt] = (vc[r.opt] || 0) + r.n; vtotal += r.n; continue; }
      if (!isOpt(r.cat, r.opt)) continue;
      (counts[r.cat] = counts[r.cat] || {})[r.opt] = r.n;
      total += r.n;
    }
    const cats = Object.keys(OPTIONS);
    const voters = this.sql.exec(`SELECT COUNT(DISTINCT device) AS n FROM votes WHERE cat IN (${cats.map(() => '?').join(',')})`, ...cats).one().n;
    const live = this.sql.exec("SELECT COUNT(*) AS n FROM votes WHERE src = 'live' AND cat NOT IN ('villain', 'villain-2')").one().n;
    const vvoters = this.sql.exec("SELECT COUNT(*) AS n FROM votes WHERE cat = 'villain'").one().n;
    const villain = { counts: vc, total: vtotal, voters: vvoters, opensAt: new Date(Date.parse(VILLAIN_OPENS)).toISOString(), closesAt: new Date(Date.parse(VILLAIN_CLOSES)).toISOString() };
    this.tally = { counts, voters, total, live, villain, closesAt: new Date(this.closesAt()).toISOString(), catCloses: this.catCloses(), at: Date.now() };
    return this.tally;
  }
  mine(device, dfp, net, hw) {
    const m = {};
    if (hw && net) for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE hw = ? AND net = ?', hw, net).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    /* The same phone on the same network keeps its votes even in another browser (the X or Instagram app's own
       browser, a private window, cleared data), so the poll shows what this phone already picked. A device's own vote wins. */
    if (dfp && net) for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE dfp = ? AND net = ?', dfp, net).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    for (const r of this.sql.exec('SELECT cat, opt FROM votes WHERE device = ?', device).toArray()) if (isOpt(r.cat, r.opt)) m[r.cat] = r.opt;
    return m;
  }
  /* The villain picks this device (or this same phone on this network) already made, first pick first. */
  myVillains(device, dfp, net, hw) {
    const of = (where, ...args) => VCATS.map((c) => this.sql.exec('SELECT opt FROM votes WHERE cat = ? AND ' + where + ' LIMIT 1', c, ...args).toArray()[0])
      .filter(Boolean).map((r) => r.opt);
    let m = devOk(device) ? of('device = ?', device) : [];
    if (!m.length && dfp && net) m = of('dfp = ? AND net = ?', dfp, net);
    if (!m.length && hw && net) m = of('hw = ? AND net = ?', hw, net);
    return m;
  }
  /* One ballot: one or two different villains, written together. The checks are the ones every category uses. */
  voteVillain(b, ip, net) {
    if (!this.pinOk(b.pin, b.device)) return { ok: false, error: 'pin' };
    const dev = b.device, picks = Array.isArray(b.opts) ? b.opts.map(String) : [];
    if (!devOk(dev)) return { ok: false, error: 'device' };
    if (picks.length < 1 || picks.length > 2 || new Set(picks).size !== picks.length || !picks.every((o) => VILLAINS.includes(o))) return { ok: false, error: 'option' };
    if (Date.now() < Date.parse(VILLAIN_OPENS)) return { ok: false, error: 'not_open' };
    if (Date.now() >= Date.parse(VILLAIN_CLOSES)) return { ok: false, error: 'closed' };
    const before = this.myVillains(dev);
    if (before.length) {
      /* Already voted: a retry of the same ballot counts as success, anything else is refused (no adding a second pick later). */
      const same = before.length === picks.length && before.every((o) => picks.includes(o));
      const r = { ...this.getTally(), ok: same, duplicate: true, picks: before };
      if (!same) r.error = 'already_voted';
      return r;
    }
    const dfp = typeof b.dfp === 'string' && HEX.test(b.dfp) ? b.dfp : '';
    const hw = typeof b.hw === 'string' && HEX.test(b.hw) ? b.hw : '';
    if (BLOCKED_IPS.has(ip)) return { ok: false, error: 'busy' };
    if (!dfp && !hw) return { ok: false, error: 'device_check' };
    if (net && this.sql.exec('SELECT COUNT(*) AS n FROM votes WHERE net = ? AND cat = ? AND t > ?', net, 'villain', Date.now() - 36e5).one().n >= NET_HOURLY_CAP) {
      return { ok: false, error: 'busy' };
    }
    if (net) {
      const seen = this.myVillains('', dfp, net, hw);
      if (seen.length) return { ...this.getTally(), ok: false, error: 'same_phone', picks: seen };
    }
    const t = Date.now();
    const tl = this.getTally().villain;
    picks.forEach((opt, i) => this.sql.exec('INSERT INTO votes (device, cat, opt, t, fp, ua, ip, src, dfp, net, hw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      dev, VCATS[i], opt, t, String(b.fp || '').slice(0, 16), String(b.ua || '').slice(0, 160), ip || '', 'live', dfp, net || '', hw));
    /* Same idea as bump(): add this ballot to the counts already held. */
    for (const o of picks) tl.counts[o] = (tl.counts[o] || 0) + 1;
    tl.total += picks.length;
    tl.voters++;
    this.tally.at = Date.now();
    this.changed(true);
    return { ...this.getTally(), ok: true, picks };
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
      if (url.pathname !== '/') return json({ ok: false, error: 'not_found' }, 404);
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
        return json(b.kind === 'about' ? this.saveAbout(b) : b.cat === 'villain' ? this.voteVillain(b, ip, net) : this.vote(b, ip, net));
      }
      return json({ ok: false, error: 'method' }, 405);
    } catch (e) {
      return json({ ok: false, error: 'server' }, 500);
    }
  }

  get(p, net) {
    if (!this.pinOk(p.pin, p.device)) return { ok: false, error: 'pin' };
    if (p.a === 'check') return { ok: true, open: this.pinOff() };
    const res = { ok: true, ...this.getTally(), now: Date.now() };
    if (devOk(p.device) && p.mine === '1') {
      const hw = HEX.test(p.hw || '') ? p.hw : '';
      /* Votes cast before the hardware id existed get it the next time their own browser opens the poll. */
      if (hw) this.sql.exec("UPDATE votes SET hw = ? WHERE device = ? AND (hw IS NULL OR hw = '')", hw, p.device);
      res.mine = this.mine(p.device, HEX.test(p.dfp || '') ? p.dfp : '', net, hw);
      res.myVillains = this.myVillains(p.device, HEX.test(p.dfp || '') ? p.dfp : '', net, hw);
    }
    return res;
  }

  vote(b, ip, net) {
    if (!this.pinOk(b.pin, b.device)) return { ok: false, error: 'pin' };
    const dev = b.device, cat = String(b.cat || ''), opt = String(b.opt || '');
    if (!devOk(dev)) return { ok: false, error: 'device' };
    if (!isOpt(cat, opt)) return { ok: false, error: 'option' };
    if (Date.now() >= this.closesAtFor(cat)) return { ok: false, error: 'closed' };
    const prev = this.sql.exec('SELECT opt FROM votes WHERE device = ? AND cat = ?', dev, cat).toArray()[0];
    if (prev) {
      /* Already voted here: a retry of the same vote counts as success, a different pick is refused. */
      const r = { ...this.getTally(), ok: prev.opt === opt, duplicate: true, pick: prev.opt, mine: this.mine(dev) };
      if (!r.ok) r.error = 'already_voted';
      return r;
    }
    const dfp = typeof b.dfp === 'string' && HEX.test(b.dfp) ? b.dfp : '';
    const hw = typeof b.hw === 'string' && HEX.test(b.hw) ? b.hw : '';
    if (BLOCKED_IPS.has(ip)) return { ok: false, error: 'busy' };
    /* The poll page always sends its phone ids; a request without them is a script calling the server directly. */
    if (!dfp && !hw) return { ok: false, error: 'device_check' };
    if (net && this.sql.exec('SELECT COUNT(*) AS n FROM votes WHERE net = ? AND cat = ? AND t > ?', net, cat, Date.now() - 36e5).one().n >= NET_HOURLY_CAP) {
      return { ok: false, error: 'busy' };
    }
    if (net && (dfp || hw)) {
      /* Same phone, same network, new device ID (the X or Instagram browser, a private window, cleared data): the first vote stands. */
      const same = (dfp && this.sql.exec('SELECT opt FROM votes WHERE cat = ? AND dfp = ? AND net = ? LIMIT 1', cat, dfp, net).toArray()[0])
        || (hw && this.sql.exec('SELECT opt FROM votes WHERE hw = ? AND net = ? AND cat = ? LIMIT 1', hw, net, cat).toArray()[0]);
      if (same) return { ...this.getTally(), ok: false, error: 'same_phone', pick: same.opt };
    }
    const newVoter = !this.hasVoted(dev);
    this.getTally();
    this.sql.exec('INSERT INTO votes (device, cat, opt, t, fp, ua, ip, src, dfp, net, hw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      dev, cat, opt, Date.now(), String(b.fp || '').slice(0, 16), String(b.ua || '').slice(0, 160), ip || '', 'live', dfp, net || '', hw);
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
    return { ok: true, total: t.total, devices: t.voters, liveVotes: live, importedVotes: t.total - live, cityAgeAnswers: voters, counts: t.counts, villain: t.villain };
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
    return { ...st, cities, ages, ageAnswers, recent, lastHour: perHour, pin: this.pinOff() ? 'off' : 'on', closesAt: new Date(this.closesAt()).toISOString(), catCloses: this.catCloses(), at: Date.now() };
  }
  exportCsv(what) {
    let rows;
    if (what === 'voters') {
      rows = [['Time (IST)', 'Device', 'City', 'Age', 'Categories voted', 'Source']];
      for (const r of this.sql.exec('SELECT * FROM voters ORDER BY t').toArray()) rows.push([ist(r.t), r.device, r.city, r.age, r.voted, r.src]);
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
