/* Local copy of the Cloudflare voting server for browser tests: the real Worker + Durable Object code,
 * real SQLite, real WebSockets (minimal server-side framing), random 30-150 ms delays.
 * Serves the API at / and /exec (so the same browser test works). Usage: node local-server.mjs PORT */
import http from 'node:http';
import crypto from 'node:crypto';
import { worker, makePoll } from './harness.mjs';

const env = { ADMIN_KEY: 'test-admin-key-123' };
const { poll, db } = makePoll(env);
const wenv = { POLL: { idFromName: () => 'id', get: () => ({ fetch: (req) => poll.fetch(req) }) } };
const delay = () => new Promise((r) => setTimeout(r, 30 + Math.random() * 120));

function wsFrame(text) {
  const p = Buffer.from(text);
  const head = p.length < 126 ? Buffer.from([0x81, p.length]) : p.length < 65536 ? Buffer.from([0x81, 126, p.length >> 8, p.length & 255]) : null;
  if (!head) throw new Error('frame too big');
  return Buffer.concat([head, p]);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' }); res.end(body); };
  if (u.pathname === '/__rows') return send(200, JSON.stringify(db.prepare('SELECT t, device, cat, opt FROM votes ORDER BY t').all().map((r) => [String(r.t), r.device, r.cat, r.opt])));
  if (u.pathname === '/__voters') return send(200, JSON.stringify(db.prepare('SELECT t, device, city, age, voted FROM voters').all().map((r) => [String(r.t), r.device, r.city, r.age, String(r.voted)])));
  /* Changing a setting on Cloudflare deploys a new version, which drops every open live connection. */
  if (u.pathname === '/__setpin') { env.PIN = u.searchParams.get('pin'); for (const w of poll.ctx.getWebSockets()) w.close(); return send(200, '{}'); }
  if (u.pathname === '/__sockets') return send(200, JSON.stringify({ open: poll.ctx.getWebSockets().length }));
  await delay();
  let body;
  if (req.method === 'POST') { body = ''; for await (const c of req) body += c; }
  const path = u.pathname === '/exec' ? '/' : u.pathname;
  const r = await worker.fetch(new Request('http://127.0.0.1' + path + u.search, { method: req.method, body, headers: { Origin: req.headers.origin || '', 'CF-Connecting-IP': process.env.TEST_IP || '' } }), wenv);
  const headers = Object.fromEntries(r.headers);
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
});

server.on('upgrade', (req, socket) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/ws' || !(poll.pinOk(u.searchParams.get('pin')) || poll.adminOk(u.searchParams.get('key')))) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const ws = { closed: false, send(m) { if (this.closed) throw new Error('closed'); socket.write(wsFrame(m)); }, close() { this.closed = true; socket.end(); } };
  socket.on('close', () => { ws.closed = true; });
  socket.on('error', () => { ws.closed = true; });
  socket.on('data', (buf) => { if ((buf[0] & 0x0f) === 8) ws.close(); }); /* client close frame */
  poll.attach(ws);
});

server.listen(+process.argv[2] || 8792, () => console.log('local Cloudflare-style server ready'));
