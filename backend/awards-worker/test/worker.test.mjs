/* Voting rules for the Cloudflare server: node backend/awards-worker/test/worker.test.mjs */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';
import { OPTIONS, Poll, worker, makePoll, fakeSocket, call as rawCall, netOf } from './harness.mjs';
/* The poll page always sends a phone id; tests that don't set one get a stable one per device (noPhone: true sends none). */
const call = (poll, method, p, body, headers) => {
  if (method === 'POST' && body && typeof body === 'object' && !body.dfp && !body.hw && !body.noPhone && body.kind !== 'about') {
    body = { ...body, dfp: Buffer.from(String(body.device)).toString('hex').padEnd(32, '0').slice(-32) };
  }
  return rawCall(poll, method, p, body, headers);
};

const here = path.dirname(url.fileURLToPath(import.meta.url));
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('ok  ' + name); };
const dev = (i) => 'v26-' + String(i).padStart(4, '0') + '-aaaa-bbbb-cccc-0123456789ab';
const P = '0000';
const sum = (counts) => Object.values(counts).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0);

/* Run every check on a clock set before any category has closed, so the tests do not depend on today's date. */
{ const real = Date.now, shift = Date.parse('2026-12-28T12:00:00+03:00') - real(); Date.now = () => real() + shift; }

await t('categories and options match the poll page and the old server exactly', async () => {
  const html = fs.readFileSync(path.join(here, '..', '..', '..', 'drafts', 'awards-poll', 'index.html'), 'utf8');
  const page = {};
  for (const m of html.matchAll(/\{id:'([\w-]+)', slug:[^\n]*\n[^\n]*\n\s*o:\[(.*?)\]\},?\n/g)) page[m[1]] = [...m[2].matchAll(/\['([\w-]+)','/g)].map((x) => x[1]);
  assert.deepStrictEqual(OPTIONS, page);
  const gs = fs.readFileSync(path.join(here, '..', '..', 'awards', 'Code.gs'), 'utf8');
  const old = JSON.parse(gs.match(/var OPTIONS = (\{[\s\S]*?\});/)[1].replace(/'/g, '"'));
  assert.deepStrictEqual(OPTIONS, old);
});

await t('PIN change: devices that already voted still get in; the PIN switches itself off at the launch time', async () => {
  const { poll } = makePoll({ PIN: '2027' });
  assert.strictEqual((await call(poll, 'POST', '/', { pin: '2027', device: dev(1), cat: 'movie', opt: 'dc' })).body.ok, true);
  /* the PIN changes: this device has no PIN any more, but it has voted */
  poll.env.PIN = '5555';
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=2027&device=' + dev(2))).body.ok, false, 'a device that never voted needs the new PIN');
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=0000&device=' + dev(1))).body.ok, true, 'a voter gets in');
  assert.strictEqual((await call(poll, 'GET', '/?pin=&device=' + dev(1) + '&mine=1')).body.mine.movie, 'dc');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: '', device: dev(1), cat: 'actor', opt: 'suriya' })).body.ok, true, 'a voter can finish the other categories');
  assert.notStrictEqual((await call(poll, 'GET', '/ws?device=' + dev(1), undefined, { Upgrade: 'websocket' })).status, 403, 'a voter may open the live feed');
  assert.strictEqual((await call(poll, 'GET', '/ws?device=' + dev(2), undefined, { Upgrade: 'websocket' })).status, 403);
  assert.strictEqual((await call(poll, 'POST', '/', { pin: '', device: dev(2), cat: 'movie', opt: 'dc' })).body.error, 'pin');
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=0000&device=bad')).body.ok, false, 'a made-up id gets nothing');
  /* launch time */
  const before = makePoll({ PIN: '2027', PIN_OFF_AT: new Date(Date.now() + 3600e3).toISOString() }).poll;
  assert.deepStrictEqual((await call(before, 'GET', '/?a=check&pin=x')).body, { ok: false, error: 'pin' });
  const after = makePoll({ PIN: '2027', PIN_OFF_AT: new Date(Date.now() - 1000).toISOString() }).poll;
  assert.deepStrictEqual((await call(after, 'GET', '/?a=check')).body, { ok: true, open: true });
  assert.strictEqual((await call(after, 'POST', '/', { device: dev(7), cat: 'movie', opt: 'dc' })).body.ok, true);
});

await t('PIN: wrong or missing is refused everywhere; default 0000; "off" opens it', async () => {
  const { poll } = makePoll();
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=1234')).body.ok, false);
  assert.deepStrictEqual((await call(poll, 'GET', '/?a=check&pin=0000')).body, { ok: true, open: false });
  assert.strictEqual((await call(poll, 'GET', '/?pin=9')).body.error, 'pin');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: '1', device: dev(1), cat: 'movie', opt: 'dc' })).body.error, 'pin');
  assert.strictEqual((await call(poll, 'GET', '/ws?pin=1', undefined, { Upgrade: 'websocket' })).status, 403);
  const open = makePoll({ PIN: 'off' }).poll;
  assert.deepStrictEqual((await call(open, 'GET', '/?a=check')).body, { ok: true, open: true });
  assert.strictEqual((await call(open, 'POST', '/', { device: dev(1), cat: 'movie', opt: 'dc' })).body.ok, true);
  const custom = makePoll({ PIN: '4821' }).poll;
  assert.strictEqual((await call(custom, 'GET', '/?a=check&pin=0000')).body.ok, false);
  assert.strictEqual((await call(custom, 'GET', '/?a=check&pin=4821')).body.ok, true);
});

await t('bad input is refused and nothing is stored', async () => {
  const { poll } = makePoll();
  for (const [b, err] of [[{ pin: P, device: 'short', cat: 'movie', opt: 'dc' }, 'device'], [{ pin: P, device: dev(1), cat: 'movie', opt: 'nope' }, 'option'],
    [{ pin: P, device: dev(1), cat: 'constructor', opt: 'dc' }, 'option'], [{ pin: P, device: dev(1), cat: '__proto__', opt: 'dc' }, 'option'], ['not json', 'bad_request']]) {
    assert.strictEqual((await call(poll, 'POST', '/', b)).body.error, err);
  }
  assert.strictEqual((await call(poll, 'GET', '/?pin=0000')).body.total, 0);
  assert.strictEqual((await call(poll, 'GET', '/nope?pin=0000')).status, 404);
});

await t('10 devices vote: total exactly 10; the 11th makes 11', async () => {
  const { poll } = makePoll();
  const o = OPTIONS.movie;
  for (let i = 0; i < 10; i++) assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(i), cat: 'movie', opt: o[i % 5] })).body.ok, true);
  let r = (await call(poll, 'GET', '/?pin=0000')).body;
  assert.strictEqual(sum(r.counts), 10); assert.strictEqual(r.voters, 10); assert.strictEqual(r.total, 10);
  const r11 = (await call(poll, 'POST', '/', { pin: P, device: dev(10), cat: 'movie', opt: 'dc' })).body;
  assert.strictEqual(r11.counts.movie.dc, 3); assert.strictEqual(r11.total, 11);
  r = (await call(poll, 'GET', '/?pin=0000')).body;
  assert.strictEqual(r.total, 11); assert.ok(r.at >= r11.at);
});

await t('same device cannot vote twice in a category; first vote stands; retries are not double-counted', async () => {
  const { poll, db } = makePoll();
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'actor', opt: 'suriya' });
  const again = (await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'actor', opt: 'soori' })).body;
  assert.strictEqual(again.ok, false); assert.strictEqual(again.error, 'already_voted'); assert.strictEqual(again.pick, 'suriya');
  const retry = (await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'actor', opt: 'suriya' })).body;
  assert.strictEqual(retry.ok, true); assert.strictEqual(retry.duplicate, true);
  assert.deepStrictEqual(retry.counts.actor, { suriya: 1 });
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM votes').get().n, 1);
  assert.throws(() => db.prepare("INSERT INTO votes (device, cat, opt, t) VALUES (?, 'actor', 'soori', 1)").run(dev(1)), /UNIQUE|PRIMARY/, 'the database itself refuses a second row');
});

await t('one device votes once in every category; "mine" restores them after a refresh', async () => {
  const { poll } = makePoll();
  for (const c of Object.keys(OPTIONS)) assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(3), cat: c, opt: OPTIONS[c][0] })).body.ok, true);
  const r = (await call(poll, 'GET', '/?pin=0000&device=' + dev(3) + '&mine=1')).body;
  const n = Object.keys(OPTIONS).length;
  assert.strictEqual(r.total, n); assert.strictEqual(r.voters, 1); assert.strictEqual(Object.keys(r.mine).length, n);
  assert.deepStrictEqual((await call(poll, 'GET', '/?pin=0000&device=' + dev(4) + '&mine=1')).body.mine, {});
});

await t('no votes after the closing time', async () => {
  const { poll } = makePoll({ CLOSES_AT: '2020-01-01T00:00:00+05:30' });
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc' })).body.error, 'closed');
});

await t('Couple Creators closes on its own earlier time; every other category stays open until Wednesday 9 pm Kuwait', async () => {
  const realNow = Date.now;
  try {
    const { poll } = makePoll();
    const tally = (await call(poll, 'GET', '/?pin=' + P)).body;
    assert.strictEqual(tally.closesAt, '2026-12-30T18:00:00.000Z', 'whole poll: Wed 30 Dec 9 pm Kuwait');
    assert.strictEqual(tally.catCloses['couple-creators'], '2026-12-28T13:30:00.000Z', 'couple creators: 28 Dec 4:30 pm Kuwait');
    /* Before the couple-creators time both categories take votes. */
    Date.now = () => Date.parse('2026-12-28T16:29:00+03:00');
    assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'couple-creators', opt: 'abi-jay' })).body.ok, true);
    /* Just after it: couple creators is closed, the rest still open, and the closed one's tally stays readable. */
    Date.now = () => Date.parse('2026-12-28T16:30:00+03:00');
    assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'couple-creators', opt: 'abi-jay' })).body.error, 'closed');
    assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: 'scene' })).body.ok, true);
    assert.strictEqual((await call(poll, 'GET', '/?pin=' + P)).body.counts['couple-creators']['abi-jay'], 1);
    /* Wednesday after 9 pm Kuwait: everything is closed. */
    Date.now = () => Date.parse('2026-12-30T21:00:01+03:00');
    assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(3), cat: 'movie', opt: 'scene' })).body.error, 'closed');
    /* A dashboard CLOSES_AT earlier than the category time still wins. */
    const early = makePoll({ CLOSES_AT: '2026-12-27T00:00:00+05:30' }).poll;
    Date.now = () => Date.parse('2026-12-27T12:00:00+05:30');
    assert.strictEqual((await call(early, 'POST', '/', { pin: P, device: dev(4), cat: 'couple-creators', opt: 'abi-jay' })).body.error, 'closed');
  } finally { Date.now = realNow; }
});

await t('villain category: opens 6:30 pm IST, one ballot of up to two, same bot checks, kept out of the main totals', async () => {
  const realNow = Date.now;
  try {
    const { poll } = makePoll({ ADMIN_KEY: 'k-123456789' });
    const home = { 'CF-Connecting-IP': '49.37.1.1' };
    const ballot = (d, opts, extra = {}, h = home) => call(poll, 'POST', '/', { pin: P, device: dev(d), cat: 'villain', opts, dfp: String(d).padStart(32, 'f'), ...extra, ...(extra.noPhone ? { dfp: '' } : {}) }, h).then((r) => r.body);
    Date.now = () => Date.parse('2026-12-28T18:29:59+05:30');
    assert.strictEqual((await ballot(1, ['bhavani'])).error, 'not_open');
    Date.now = () => Date.parse('2026-12-28T18:30:00+05:30');
    for (const bad of [[], ['bhavani', 'bhavani'], ['bhavani', 'deva', 'badri'], ['nobody']]) assert.strictEqual((await ballot(1, bad)).error, 'option');
    assert.strictEqual((await ballot(1, ['bhavani', 'deva'])).ok, true);
    assert.strictEqual((await ballot(1, ['deva', 'bhavani'])).ok, true, 'a retry of the same ballot is fine');
    assert.strictEqual((await ballot(1, ['badri'])).error, 'already_voted');
    assert.strictEqual((await ballot(2, ['badri'])).ok, true);
    assert.strictEqual((await ballot(2, ['badri', 'deva'])).error, 'already_voted', 'no adding a second pick later');
    assert.strictEqual((await ballot(3, ['janda'], { dfp: 'a'.repeat(32) })).ok, true);
    assert.strictEqual((await ballot(4, ['robin'], { dfp: 'a'.repeat(32) })).error, 'same_phone');
    assert.strictEqual((await ballot(5, ['robin'], { noPhone: true })).error, 'device_check');
    for (let i = 100; i < 117; i++) assert.strictEqual((await ballot(i, ['deva', 'madan'])).ok, true);
    assert.strictEqual((await ballot(200, ['deva'])).error, 'busy', '20 ballots per network per hour');
    const r = (await call(poll, 'GET', '/?pin=' + P + '&device=' + dev(1) + '&mine=1')).body;
    assert.deepStrictEqual(r.myVillains, ['bhavani', 'deva']);
    assert.strictEqual(r.villain.voters, 20); assert.strictEqual(r.villain.total, 38);
    assert.strictEqual(r.villain.counts.deva, 18); assert.strictEqual(r.total, 0); assert.strictEqual(r.voters, 0);
    assert.strictEqual(r.counts.villain, undefined);
    assert.strictEqual((await call(poll, 'GET', '/admin/stats?key=k-123456789')).body.importedVotes, 0);
    const running = JSON.stringify(r.villain.counts); poll.tally = null; /* recount from the stored rows must match */
    assert.deepStrictEqual(poll.getTally().villain.counts, JSON.parse(running));
    assert.strictEqual(poll.getTally().villain.voters, 20); assert.strictEqual(poll.getTally().villain.total, 38);
    Date.now = () => Date.parse('2026-12-30T21:00:01+03:00');
    assert.strictEqual((await ballot(299, ['deva'], {}, { 'CF-Connecting-IP': '49.37.8.8' })).ok, true, 'still open after the other awards close');
    assert.strictEqual(poll.getTally().villain.closesAt, '2027-01-02T18:00:00.000Z');
    Date.now = () => Date.parse('2027-01-02T21:00:01+03:00');
    assert.strictEqual((await ballot(300, ['deva'], {}, { 'CF-Connecting-IP': '49.37.9.9' })).error, 'closed');
  } finally { Date.now = realNow; }
});

await t('5,000 votes from 600 devices (burst, all at once): counts equal stored rows, nothing lost or doubled', async () => {
  const { poll, db } = makePoll();
  const cats = Object.keys(OPTIONS);
  const jobs = [];
  for (let i = 0; i < 5000; i++) {
    const c = cats[(i * 7) % cats.length];
    jobs.push(call(poll, 'POST', '/', { pin: P, device: dev(i % 600), cat: c, opt: OPTIONS[c][i % OPTIONS[c].length] }));
  }
  const res = await Promise.all(jobs);
  const accepted = res.filter((r) => r.body.ok && !r.body.duplicate).length;
  const rows = db.prepare('SELECT COUNT(*) n FROM votes').get().n;
  const r = (await call(poll, 'GET', '/?pin=0000')).body;
  assert.strictEqual(rows, accepted); assert.strictEqual(r.total, rows); assert.strictEqual(sum(r.counts), rows); assert.strictEqual(r.voters, 600);
});

await t('votes survive a restart (counts come from storage, not memory)', async () => {
  const file = path.join(os.tmpdir(), 'vaagai-poll-' + Date.now() + '.db');
  const a = makePoll({}, file);
  for (let i = 0; i < 7; i++) await call(a.poll, 'POST', '/', { pin: P, device: dev(i), cat: 'song', opt: 'radhimaa' });
  a.db.close();
  const b = makePoll({}, file);
  assert.deepStrictEqual((await call(b.poll, 'GET', '/?pin=0000')).body.counts, { song: { radhimaa: 7 } });
  b.db.close(); fs.unlinkSync(file);
});

await t('live push: every open screen gets the new counts the moment a vote is saved', async () => {
  const { poll } = makePoll();
  const s1 = fakeSocket(), s2 = fakeSocket();
  poll.attach(s1); poll.attach(s2);
  assert.strictEqual(s1.got[0].type, 'tally'); assert.strictEqual(s1.got[0].total, 0);
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc' });
  assert.strictEqual(s1.got.at(-1).total, 1); assert.strictEqual(s2.got.at(-1).counts.movie.dc, 1);
  s2.close();
  await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: 'dc' });
  assert.strictEqual(s1.got.at(-1).total, 2, 'a closed screen does not break the others');
  const before = s1.got.length;
  await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: 'blast' });
  assert.strictEqual(s1.got.length, before, 'a refused vote pushes nothing');
});

await t('city and age: optional, checked, one row per device, latest answer wins', async () => {
  const { poll, db } = makePoll();
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc' });
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'song', opt: 'radhimaa' });
  assert.strictEqual((await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(1), city: 'Madurai', age: '27' })).body.ok, true);
  assert.deepStrictEqual({ ...db.prepare('SELECT city, age, voted FROM voters').get() }, { city: 'Madurai', age: '27', voted: 2 });
  await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(1), city: ' Tiruchirappalli ', age: '' });
  assert.deepStrictEqual({ ...db.prepare('SELECT COUNT(*) n, city, age FROM voters').get() }, { n: 1, city: 'Tiruchirappalli', age: '' });
  assert.strictEqual((await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(2), city: 'மதுரை' })).body.ok, true);
  for (const [b, err] of [[{ city: '=HYPERLINK("x")' }, 'city'], [{ age: '7' }, 'age'], [{ age: 'abc' }, 'age'], [{}, 'empty']]) {
    assert.strictEqual((await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(3), ...b })).body.error, err);
  }
  assert.strictEqual((await call(poll, 'GET', '/?pin=0000')).body.total, 2, 'vote counts untouched');
});

await t('owner tools need the admin key; import from the Google Sheet is safe to repeat', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k-123456789' });
  assert.strictEqual((await call(poll, 'GET', '/admin/stats?key=wrong')).status, 403);
  assert.strictEqual((await call(poll, 'GET', '/export.csv')).status, 403);
  assert.strictEqual((await makePoll().poll.fetch(new Request('https://x/admin/stats?key='))).status, 403, 'no key configured = locked');
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'blast' });
  const sheet = {
    votes: [['2026-11-30 23:40:00', dev(1), 'movie', 'dc', 'abc', 'UA'], ['2026-11-30 23:41:00', dev(2), 'movie', 'dc', '', ''],
            ['2026-11-30 23:41:00', dev(2), 'song', 'radhimaa', '', ''], ['x', 'bad', 'movie', 'dc'], ['x', dev(3), 'movie', 'gone']],
    voters: [['2026-11-30 23:42:00', dev(2), 'Chennai', '30', '2']],
  };
  const r1 = (await call(poll, 'POST', '/admin/import?key=k-123456789', sheet)).body;
  assert.deepStrictEqual([r1.importedVotes, r1.skippedVotes, r1.importedVoters, r1.total], [2, 3, 1, 3], 'existing live vote kept; bad rows skipped');
  const r2 = (await call(poll, 'POST', '/admin/import?key=k-123456789', sheet)).body;
  assert.deepStrictEqual([r2.importedVotes, r2.total], [0, 3], 'running the import again changes nothing');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: 'blast' })).body.error, 'already_voted', 'imported votes lock the device');
  const st = (await call(poll, 'GET', '/admin/stats?key=k-123456789')).body;
  assert.deepStrictEqual([st.total, st.liveVotes, st.importedVotes, st.devices, st.cityAgeAnswers], [3, 1, 2, 2, 1]);
  const csv = (await call(poll, 'GET', '/export.csv?key=k-123456789')).body;
  assert.ok(csv.startsWith('Time (IST),Device,Category,Option')); assert.strictEqual(csv.trim().split('\n').length, 4);
  assert.ok((await call(poll, 'GET', '/export.csv?key=k-123456789&what=voters')).body.includes('Chennai'));
});

await t('export escapes spreadsheet formulas', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k-123456789' });
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc', ua: '=HYPERLINK("http://x")' });
  const csv = (await call(poll, 'GET', '/export.csv?key=k-123456789')).body;
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`));
});

await t('Worker: CORS only for vaagaimedia.in (and local testing); preflight answered', async () => {
  const { poll } = makePoll();
  const env = { POLL: { idFromName: () => 'id', get: () => ({ fetch: (req) => poll.fetch(req) }) } };
  const site = await worker.fetch(new Request('https://w.dev/?a=check&pin=0000', { headers: { Origin: 'https://vaagaimedia.in' } }), env);
  assert.strictEqual(site.headers.get('Access-Control-Allow-Origin'), 'https://vaagaimedia.in');
  const other = await worker.fetch(new Request('https://w.dev/?a=check&pin=0000', { headers: { Origin: 'https://evil.example' } }), env);
  assert.strictEqual(other.headers.get('Access-Control-Allow-Origin'), 'https://vaagaimedia.in');
  const pre = await worker.fetch(new Request('https://w.dev/', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8791' } }), env);
  assert.strictEqual(pre.status, 204); assert.strictEqual(pre.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8791');
});

await t('owner summary: totals, cities (merged regardless of case), age groups, latest votes; owner can open live updates', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k-123456789' });
  for (let i = 0; i < 4; i++) await call(poll, 'POST', '/', { pin: P, device: dev(i), cat: 'movie', opt: i < 3 ? 'dc' : 'blast' });
  await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(0), city: 'Madurai', age: '17' });
  await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(1), city: 'madurai ', age: '22' });
  await call(poll, 'POST', '/', { kind: 'about', pin: P, device: dev(2), city: 'Chennai', age: '' });
  assert.strictEqual((await call(poll, 'GET', '/admin/summary?key=nope')).status, 403);
  const s = (await call(poll, 'GET', '/admin/summary?key=k-123456789')).body;
  assert.strictEqual(s.total, 4); assert.strictEqual(s.devices, 4); assert.strictEqual(s.cityAgeAnswers, 3);
  assert.deepStrictEqual(s.cities, [['Madurai', 2], ['Chennai', 1]]);
  assert.deepStrictEqual(s.ages.filter((a) => a[1]), [['Under 18', 1], ['18–24', 1]]); assert.strictEqual(s.ageAnswers, 2);
  assert.strictEqual(s.recent.length, 4); assert.strictEqual(s.lastHour, 4); assert.strictEqual(s.pin, 'on');
  assert.strictEqual((await call(poll, 'GET', '/ws?key=k-123456789')).status, 426, 'owner key accepted for live updates (needs a real WebSocket)');
  assert.strictEqual((await call(poll, 'GET', '/ws?key=wrong', undefined, { Upgrade: 'websocket' })).status, 403);
});

await t('same phone on the same network cannot vote again from a private window or with cleared data', async () => {
  const { poll, db } = makePoll();
  const phone = 'a'.repeat(32), other = 'b'.repeat(32);
  const home = { 'CF-Connecting-IP': '2405:201:e01c:9a7b:1111:2222:3333:4444' }, homeToo = { 'CF-Connecting-IP': '2405:201:e01c:9a7b::99' };
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc', dfp: phone }, home)).body.ok, true);
  const again = (await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: 'blast', dfp: phone }, homeToo)).body;
  assert.strictEqual(again.ok, false); assert.strictEqual(again.error, 'same_phone'); assert.strictEqual(again.pick, 'dc');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'song', opt: 'radhimaa', dfp: phone }, homeToo)).body.ok, true, 'other categories are fine');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(3), cat: 'movie', opt: 'blast', dfp: other }, home)).body.ok, true, 'a different phone on the same Wi-Fi can vote');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(4), cat: 'movie', opt: 'blast', dfp: phone }, { 'CF-Connecting-IP': '49.36.10.20' })).body.ok, true, 'same phone model on another network can vote');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(5), cat: 'movie', opt: 'blast', dfp: phone }, { 'CF-Connecting-IP': '49.36.10.20' })).body.error, 'same_phone');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM votes WHERE cat = 'movie'").get().n, 3);
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(6), cat: 'movie', opt: 'blast', noPhone: true }, home)).body.error, 'device_check', 'a request with no phone id (a script) is refused');
});

await t('the same phone on the same network sees its earlier picks in another browser (X app, private window)', async () => {
  const { poll } = makePoll();
  const phone = 'c'.repeat(32), home = { 'CF-Connecting-IP': '2405:201:e01c:9a7b:1111:2222:3333:4444' }, homeToo = { 'CF-Connecting-IP': '2405:201:e01c:9a7b::77' };
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc', dfp: phone }, home);
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'song', opt: 'radhimaa', dfp: phone }, home);
  const q = (d, f, h) => call(poll, 'GET', '/?pin=' + P + '&device=' + d + '&mine=1' + (f ? '&dfp=' + f : ''), undefined, h);
  assert.deepStrictEqual((await q(dev(2), phone, homeToo)).body.mine, { movie: 'dc', song: 'radhimaa' }, 'new browser, same phone and network');
  assert.deepStrictEqual((await q(dev(2), 'd'.repeat(32), homeToo)).body.mine, {}, 'a different phone sees nothing of it');
  assert.deepStrictEqual((await q(dev(2), phone, { 'CF-Connecting-IP': '49.36.10.20' })).body.mine, {}, 'same phone model on another network sees nothing');
  assert.deepStrictEqual((await q(dev(2), '', homeToo)).body.mine, {}, 'old pages without a phone id are unchanged');
  assert.deepStrictEqual((await q(dev(1), '', home)).body.mine, { movie: 'dc', song: 'radhimaa' }, 'the original device still sees its own');
});

await t('the X / Instagram browser on the same phone sees earlier picks and cannot vote again, even when the full phone id differs', async () => {
  const { poll } = makePoll();
  const hw = 'e'.repeat(32), home = { 'CF-Connecting-IP': '2405:201:e01c:9a7b:1111:2222:3333:4444' };
  /* Voted in Chrome before the hardware id existed. */
  await call(poll, 'POST', '/', { pin: P, device: dev(1), cat: 'movie', opt: 'dc', dfp: 'a'.repeat(32) }, home);
  const q = (d, f, h, hdr) => call(poll, 'GET', '/?pin=' + P + '&device=' + d + '&mine=1&dfp=' + f + (h ? '&hw=' + h : ''), undefined, hdr);
  assert.deepStrictEqual((await q(dev(2), 'b'.repeat(32), hw, home)).body.mine, {}, 'not yet tagged');
  assert.deepStrictEqual((await q(dev(1), 'a'.repeat(32), hw, home)).body.mine, { movie: 'dc' }, 'Chrome reopens and tags its rows');
  assert.deepStrictEqual((await q(dev(2), 'b'.repeat(32), hw, home)).body.mine, { movie: 'dc' }, 'in-app browser now sees the pick');
  const r = await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'movie', opt: OPTIONS.movie[1], dfp: 'b'.repeat(32), hw }, home);
  assert.strictEqual(r.body.error, 'same_phone');
  assert.deepStrictEqual((await q(dev(3), 'c'.repeat(32), hw, { 'CF-Connecting-IP': '49.36.10.20' })).body.mine, {}, 'same model elsewhere sees nothing');
  const ok = await call(poll, 'POST', '/', { pin: P, device: dev(2), cat: 'song', opt: OPTIONS.song[0], dfp: 'b'.repeat(32), hw }, home);
  assert.strictEqual(ok.body.ok, true, 'a new category still votes');
});

await t('counts kept up vote by vote always equal a fresh recount of the stored rows', async () => {
  const { poll, db } = makePoll();
  const cats = Object.keys(OPTIONS);
  for (let i = 1; i <= 60; i++) {
    for (let k = 0; k < 1 + (i % 4); k++) {
      const cat = cats[(i + k * 3) % cats.length], opt = OPTIONS[cat][(i * 7 + k) % OPTIONS[cat].length];
      await call(poll, 'POST', '/', { pin: P, device: dev(i), cat, opt }, { 'CF-Connecting-IP': '49.36.' + (i % 200) + '.' + k });
    }
    if (i % 17 === 0) await call(poll, 'POST', '/', { pin: P, device: dev(i), cat: cats[0], opt: OPTIONS[cats[0]][0] }); /* a repeat */
  }
  const live = (await call(poll, 'GET', '/?pin=0000&device=' + dev(1))).body;
  const fresh = new Poll(poll.ctx, poll.env).getTally();
  assert.deepStrictEqual(live.counts, fresh.counts);
  assert.strictEqual(live.total, fresh.total);
  assert.strictEqual(live.voters, fresh.voters);
  assert.strictEqual(live.total, db.prepare('SELECT COUNT(*) n FROM votes').get().n);
  assert.strictEqual(live.voters, db.prepare('SELECT COUNT(DISTINCT device) n FROM votes').get().n);
});

await t('upgrading the live database (made before the phone check) keeps every vote', async () => {
  const file = path.join(os.tmpdir(), 'vaagai-old-' + Date.now() + '.db');
  const { DatabaseSync } = await import('node:sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE votes (device TEXT NOT NULL, cat TEXT NOT NULL, opt TEXT NOT NULL, t INTEGER NOT NULL, fp TEXT, ua TEXT, ip TEXT, src TEXT, PRIMARY KEY (device, cat))`);
  old.exec(`CREATE TABLE voters (device TEXT PRIMARY KEY, city TEXT, age TEXT, voted INTEGER, t INTEGER, src TEXT)`);
  for (let i = 0; i < 5; i++) old.prepare("INSERT INTO votes VALUES (?, 'movie', 'dc', 1, '', '', '', 'live')").run(dev(i));
  old.close();
  const a = makePoll({}, file);
  assert.strictEqual((await call(a.poll, 'GET', '/?pin=0000')).body.counts.movie.dc, 5);
  assert.strictEqual((await call(a.poll, 'POST', '/', { pin: P, device: dev(9), cat: 'movie', opt: 'dc', dfp: 'c'.repeat(32) }, { 'CF-Connecting-IP': '1.2.3.4' })).body.ok, true);
  a.db.close();
  const b = makePoll({}, file);
  assert.strictEqual((await call(b.poll, 'GET', '/?pin=0000')).body.counts.movie.dc, 6, 'a second start after the upgrade is fine too');
  b.db.close(); fs.unlinkSync(file);
});

await t('network id: IPv6 grouped by /64, IPv4 kept whole', () => {
  assert.strictEqual(netOf('2405:201:e01c:9a7b:1111:2222:3333:4444'), netOf('2405:201:e01c:9a7b::1'));
  assert.notStrictEqual(netOf('2405:201:e01c:9a7b::1'), netOf('2405:201:e01c:9a7c::1'));
  assert.strictEqual(netOf('::1'), '0:0:0:0::/64');
  assert.strictEqual(netOf('49.36.10.20'), '49.36.10.20');
});

await t('vote-stuffing: no phone id refused, 20 per category per network per hour, the bot networks are blocked', async () => {
  const { poll } = makePoll();
  const wifi = { 'CF-Connecting-IP': '49.36.10.21' };
  for (let i = 0; i < 20; i++) assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(100 + i), cat: 'tvk-debut', opt: 'disappointing', dfp: (i + 10).toString(16).padStart(32, 'e') }, wifi)).body.ok, true);
  const r = (await call(poll, 'POST', '/', { pin: P, device: dev(200), cat: 'tvk-debut', opt: 'disappointing', dfp: 'f'.repeat(32) }, wifi)).body;
  assert.strictEqual(r.error, 'busy', 'the 21st vote in an hour from one network is refused');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(200), cat: 'movie', opt: 'dc', dfp: 'f'.repeat(32) }, wifi)).body.ok, true, 'other categories are separate');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(201), cat: 'tvk-debut', opt: 'good', dfp: 'd'.repeat(32) }, { 'CF-Connecting-IP': '8.8.4.4' })).body.ok, true, 'other networks are unaffected');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: P, device: dev(202), cat: 'movie', opt: 'dc', noPhone: true }, { 'CF-Connecting-IP': '8.8.4.5' })).body.error, 'device_check');
});

await t('owner can set bot votes aside (counted first with dry), and put them back', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k-123456789' });
  const K = '?key=k-123456789';
  const botUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:161.0) Gecko/20100101 Firefox/161.0';
  for (let i = 0; i < 6; i++) await call(poll, 'POST', '/', { pin: P, device: dev(300 + i), cat: 'tvk-debut', opt: 'disappointing', ua: botUA, fp: 'bot', dfp: (i + 1).toString(16).padStart(32, 'a') }, { 'CF-Connecting-IP': '10.0.0.' + i });
  await call(poll, 'POST', '/', { pin: P, device: dev(400), cat: 'tvk-debut', opt: 'outstanding', ua: 'Real phone', fp: 'real' }, { 'CF-Connecting-IP': '10.0.1.1' });
  const since = new Date(Date.now() - 60e3).toISOString();
  assert.strictEqual((await call(poll, 'POST', '/admin/remove' + K, { since })).body.error, 'filter', 'needs a narrowing filter');
  assert.strictEqual((await call(poll, 'POST', '/admin/remove?key=x', { since, ua: botUA })).status, 403);
  const dry = (await call(poll, 'POST', '/admin/remove' + K, { since, ua: botUA, fp: 'bot', dry: true })).body;
  assert.strictEqual(dry.matched, 6); assert.strictEqual(sum((await call(poll, 'GET', '/?pin=' + P)).body.counts), 7, 'dry run changes nothing');
  const done = (await call(poll, 'POST', '/admin/remove' + K, { since, ua: botUA, fp: 'bot', reason: 'bot test' })).body;
  assert.strictEqual(done.removed, 6);
  const after = (await call(poll, 'GET', '/?pin=' + P)).body;
  assert.deepStrictEqual(after.counts['tvk-debut'], { outstanding: 1 }); assert.strictEqual(after.voters, 1);
  const back = (await call(poll, 'POST', '/admin/restore' + K, { reason: 'bot test' })).body;
  assert.strictEqual(back.restored, 6); assert.strictEqual(back.total, 7);
});

console.log('\n' + pass + ' Cloudflare server checks passed');
