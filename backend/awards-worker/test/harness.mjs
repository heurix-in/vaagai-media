/* Runs src/index.js in Node: real SQLite (node:sqlite) behind the Durable Object storage API,
   a stand-in for 'cloudflare:workers', and fake WebSockets. Test use only. */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '..', 'src', 'index.js'), 'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }');
const tmp = path.join(here, '.index.test.mjs');
fs.writeFileSync(tmp, src);
const mod = await import(url.pathToFileURL(tmp).href + '?v=' + Date.now());
fs.unlinkSync(tmp);

export const { OPTIONS, Poll, netOf } = mod;
export const worker = mod.default;

export function makeSql(db) {
  return {
    exec(q, ...params) {
      const st = db.prepare(q);
      if (/^\s*(SELECT|WITH)/i.test(q)) {
        const rows = st.all(...params);
        return { toArray: () => rows, one: () => { if (rows.length !== 1) throw new Error('one(): ' + rows.length + ' rows'); return rows[0]; }, rowsWritten: 0 };
      }
      const r = st.run(...params);
      return { toArray: () => [], one: () => { throw new Error('no rows'); }, rowsWritten: Number(r.changes) };
    },
  };
}

export function makePoll(env = {}, file = ':memory:') {
  const db = new DatabaseSync(file);
  const sockets = new Set();
  const ctx = {
    storage: { sql: makeSql(db) },
    acceptWebSocket: (ws) => sockets.add(ws),
    getWebSockets: () => [...sockets].filter((s) => !s.closed),
  };
  if (env.PIN_OFF_AT === undefined) env.PIN_OFF_AT = 'none'; // tests never depend on the real launch time (the same env object is kept: callers change it live)
  const poll = new Poll(ctx, env);
  return { poll, db, sockets, ctx };
}

export function fakeSocket() {
  const s = { got: [], closed: false, send(m) { if (this.closed) throw new Error('closed'); this.got.push(JSON.parse(m)); }, close() { this.closed = true; } };
  return s;
}

/* Calls poll.fetch like the Worker would. */
export async function call(poll, method, pathq, body, headers = {}) {
  const req = new Request('https://vaagai-awards.example.workers.dev' + pathq, { method, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), headers });
  const res = await poll.fetch(req);
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; } catch (e) { return { status: res.status, body: text }; }
}
