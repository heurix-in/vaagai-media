/* Local stand-in for the deployed Apps Script web app, for browser tests.
 * Behaves like Google's: POST /exec answers with a 302 to an "echo" URL that returns the JSON,
 * both with Access-Control-Allow-Origin: *, and adds random 200-900 ms delays.
 * Usage: node mock-server.js PORT */
const http = require('http');
const { load } = require('./gas-mock');

const g = load();
const echo = new Map();
let n = 0;
const delay = () => new Promise((r) => setTimeout(r, 200 + Math.random() * 700));
const send = (res, code, body, extra = {}) => { res.writeHead(code, Object.assign({ 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, extra)); res.end(body); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  await delay();
  if (u.pathname === '/exec' && req.method === 'GET') return send(res, 200, JSON.stringify(g.get(Object.fromEntries(u.searchParams))));
  if (u.pathname === '/exec' && req.method === 'POST') {
    let b = ''; for await (const c of req) b += c;
    const id = String(++n);
    echo.set(id, JSON.stringify(g.post(b)));
    return send(res, 302, '', { Location: '/echo?id=' + id });
  }
  if (u.pathname === '/echo') return send(res, 200, echo.get(u.searchParams.get('id')) || '{}');
  if (u.pathname === '/__rows') return send(res, 200, JSON.stringify((g.votesSheet() || { rows: [] }).rows.slice(1)));
  if (u.pathname === '/__voters') return send(res, 200, JSON.stringify((g.sheets.Voters || { rows: [] }).rows.slice(1)));
  if (u.pathname === '/__setpin') { g.props.PIN = u.searchParams.get('pin'); return send(res, 200, '{}'); }
  if (req.method === 'OPTIONS') return send(res, 405, '');
  send(res, 404, '{}');
}).listen(+process.argv[2] || 8792, () => console.log('mock api ready'));
