/* Voting rules for the People's Voice server: node backend/voice-worker/test/worker.test.mjs */
import assert from 'node:assert';
import { OPTIONS, makePoll as makePollRaw, call as rawCall } from './harness.mjs';

const call = (poll, method, p, body, headers) => rawCall(poll, method, p, body, headers);
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('ok  ' + name); };
const dev = (i) => 'vc-' + String(i).padStart(4, '0') + '-aaaa-bbbb-cccc-0123456789ab';
const phone = (i) => Buffer.from('p' + i).toString('hex').padEnd(32, '0').slice(-32);
const CAT = 'secretariat-pattinapakkam';
const PINV = '7316';
/* the server is open by default; these tests run it in PIN mode unless they say otherwise */
/* the vote token's minimum wait is 0 here so tests run fast; the token tests below turn the real 4 seconds back on */
const makePoll = (env = {}) => makePollRaw({ PIN: PINV, TOKEN_MIN_MS: '0', SURGE_HOLD: 'off', ...env });
const tokenFor = async (poll, i, pin = PINV) => (await call(poll, 'GET', '/?a=token&device=' + dev(i) + (pin ? '&pin=' + pin : ''))).body.token;
const vote = async (poll, i, opt, extra = {}, headers = {}) => call(poll, 'POST', '/', { pin: PINV, device: dev(i), cat: CAT, opt, dfp: phone(i), hw: phone(i + 5000), token: await tokenFor(poll, i), ...extra }, headers);

await t('open by default: no PIN needed', async () => {
  const { poll } = makePollRaw({ TOKEN_MIN_MS: '0' });
  assert.strictEqual((await call(poll, 'GET', '/?a=check')).body.open, true);
  const token = (await call(poll, 'GET', '/?a=token&device=' + dev(9))).body.token;
  assert.strictEqual((await call(poll, 'POST', '/', { device: dev(9), cat: CAT, opt: 'support', dfp: phone(9), hw: phone(5009), token })).body.ok, true);
});

await t('one poll with three options: support, reconsider, unsure', () => {
  assert.deepStrictEqual(Object.keys(OPTIONS), [CAT]);
  assert.deepStrictEqual(OPTIONS[CAT], ['support', 'reconsider', 'unsure']);
});

await t('PIN mode (can be switched on again for a preview): wrong or missing is refused everywhere, the right one opens it, "off" opens it for everyone', async () => {
  const { poll } = makePoll();
  assert.strictEqual((await call(poll, 'GET', '/?a=check')).body.error, 'pin');
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=0000')).body.error, 'pin');
  assert.strictEqual((await call(poll, 'GET', '/?a=check&pin=' + PINV)).body.ok, true);
  assert.strictEqual((await call(poll, 'GET', '/')).body.error, 'pin');
  const noPin = await call(poll, 'POST', '/', { device: dev(1), cat: CAT, opt: 'support', dfp: phone(1), hw: phone(5001) });
  assert.strictEqual(noPin.body.error, 'pin');
  const r = await vote(poll, 1, 'support');
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.counts[CAT].support, 1);
  /* a device that has voted keeps access even if the PIN changes */
  poll.env.PIN = '1111';
  assert.strictEqual((await call(poll, 'GET', '/?device=' + dev(1))).body.ok, true);
  assert.strictEqual((await call(poll, 'GET', '/?device=' + dev(2))).body.error, 'pin');
  const open = makePoll({ PIN: 'off' }).poll;
  assert.strictEqual((await call(open, 'GET', '/?a=check')).body.open, true);
  const t3 = (await call(open, 'GET', '/?a=token&device=' + dev(3))).body.token;
  assert.strictEqual((await call(open, 'POST', '/', { device: dev(3), cat: CAT, opt: 'unsure', dfp: phone(3), hw: phone(5003), token: t3 })).body.ok, true);
});

await t('a device votes once: the same pick is a harmless retry, a different pick is refused', async () => {
  const { poll } = makePoll();
  await vote(poll, 1, 'support');
  assert.strictEqual((await vote(poll, 1, 'support')).body.ok, true);
  const r = await vote(poll, 1, 'reconsider');
  assert.strictEqual(r.body.ok, false);
  assert.strictEqual(r.body.error, 'already_voted');
  assert.strictEqual((await call(poll, 'GET', '/?pin=' + PINV)).body.total, 1);
});

await t('unknown poll, unknown option and bad device ids are refused', async () => {
  const { poll } = makePoll();
  assert.strictEqual((await call(poll, 'POST', '/', { pin: PINV, device: dev(1), cat: 'movie', opt: 'support', dfp: phone(1) })).body.error, 'option');
  assert.strictEqual((await vote(poll, 1, 'mandaadi')).body.error, 'option');
  assert.strictEqual((await call(poll, 'POST', '/', { pin: PINV, device: 'short', cat: CAT, opt: 'support', dfp: phone(1) })).body.error, 'device');
});

await t('a request without phone ids (a script calling the server directly) is refused', async () => {
  const { poll } = makePoll();
  const r = await call(poll, 'POST', '/', { pin: PINV, device: dev(1), cat: CAT, opt: 'support' });
  assert.strictEqual(r.body.ok, false);
  assert.strictEqual(r.body.error, 'device_check');
});

await t('the same phone on the same network cannot vote again with a new device id', async () => {
  const { poll } = makePoll();
  const home = { 'CF-Connecting-IP': '203.0.113.7' };
  assert.strictEqual((await vote(poll, 1, 'support', {}, home)).body.ok, true);
  const again = await call(poll, 'POST', '/', { pin: PINV, device: dev(2), cat: CAT, opt: 'reconsider', dfp: phone(1), hw: phone(5001), token: await tokenFor(poll, 2) }, home);
  assert.strictEqual(again.body.ok, false);
  assert.strictEqual(again.body.error, 'same_phone');
  assert.strictEqual((await call(poll, 'GET', '/?pin=' + PINV)).body.total, 1);
});

await t('one network is limited per hour (20 votes), other networks are not affected', async () => {
  const { poll } = makePoll();
  const net = { 'CF-Connecting-IP': '198.51.100.9' };
  let ok = 0;
  for (let i = 1; i <= 25; i++) if ((await vote(poll, i, 'support', {}, net)).body.ok) ok++;
  assert.strictEqual(ok, 20);
  assert.strictEqual((await vote(poll, 99, 'reconsider', {}, { 'CF-Connecting-IP': '198.51.100.10' })).body.ok, true);
});

await t('counts add up and live sockets are told about each vote', async () => {
  const { poll, sockets } = makePoll();
  const s = { got: [], closed: false, send(m) { this.got.push(JSON.parse(m)); }, close() { this.closed = true; } };
  sockets.add(s);
  await vote(poll, 1, 'support'); await vote(poll, 2, 'reconsider'); await vote(poll, 3, 'reconsider'); await vote(poll, 4, 'unsure');
  const c = (await call(poll, 'GET', '/?pin=' + PINV)).body;
  assert.deepStrictEqual(c.counts[CAT], { support: 1, reconsider: 2, unsure: 1 });
  assert.strictEqual(c.total, 4);
  assert.strictEqual(s.got.at(-1).total, 4);
});


await t('a vote needs its one-time token: none, a forged one, another device\'s, or a reused one is refused', async () => {
  const { poll } = makePoll();
  const base = (i) => ({ pin: PINV, device: dev(i), cat: CAT, opt: 'support', dfp: phone(i), hw: phone(i + 5000) });
  assert.strictEqual((await call(poll, 'POST', '/', base(1))).body.error, 'token');
  const good = await tokenFor(poll, 1);
  const forged = good.slice(0, -3) + (good.endsWith('abc') ? 'def' : 'abc');
  assert.strictEqual((await call(poll, 'POST', '/', { ...base(1), token: forged })).body.error, 'token');
  assert.strictEqual((await call(poll, 'POST', '/', { ...base(1), token: 'x.y.z' })).body.error, 'token');
  /* a token issued to device 2 is no good for device 1 */
  assert.strictEqual((await call(poll, 'POST', '/', { ...base(1), token: await tokenFor(poll, 2) })).body.error, 'token');
  assert.strictEqual((await call(poll, 'GET', '/?a=token&pin=' + PINV + '&device=short')).body.error, 'device');
  assert.strictEqual((await call(poll, 'POST', '/', { ...base(1), token: good })).body.ok, true);
  /* the same token cannot carry a second vote (even for another category or after the first vote is set aside) */
  poll.sql.exec('DELETE FROM votes'); poll.tally = null;
  const replay = await call(poll, 'POST', '/', { ...base(1), token: good });
  assert.strictEqual(replay.body.ok, false);
  assert.strictEqual(replay.body.error, 'token');
  assert.strictEqual((await call(poll, 'GET', '/?pin=' + PINV)).body.total, 0);
});

await t('a vote that arrives before the minimum wait is refused as too_fast and the same token works after the wait', async () => {
  const { poll } = makePoll({ TOKEN_MIN_MS: '300' });
  const token = await tokenFor(poll, 1);
  const body = { pin: PINV, device: dev(1), cat: CAT, opt: 'support', dfp: phone(1), hw: phone(5001), token };
  const early = await call(poll, 'POST', '/', body);
  assert.strictEqual(early.body.ok, false);
  assert.strictEqual(early.body.error, 'too_fast');
  assert.ok(early.body.retryMs > 0 && early.body.retryMs <= 300);
  await new Promise((r) => setTimeout(r, 350));
  assert.strictEqual((await call(poll, 'POST', '/', body)).body.ok, true);
  /* the default minimum wait is a few seconds */
  const dflt = makePollRaw({ PIN: 'off' }).poll;
  const tk = await call(dflt, 'GET', '/?a=token&device=' + dev(2));
  assert.ok(tk.body.minWaitMs >= 3000);
});

await t('an old token (over 6 hours) is refused; the page asks for a new one', async () => {
  const { poll } = makePoll();
  const token = await tokenFor(poll, 1);
  const real = Date.now;
  Date.now = () => real() + 7 * 36e5;
  try {
    const r = await call(poll, 'POST', '/', { pin: PINV, device: dev(1), cat: CAT, opt: 'support', dfp: phone(1), hw: phone(5001), token });
    assert.strictEqual(r.body.error, 'token');
  } finally { Date.now = real; }
});

const fromNet = (i) => ({ 'CF-Connecting-IP': '192.0.2.' + (i % 250) + ((i / 250) | 0 ? '' : '') });
await t('surge hold: a sudden jump for one option is held, not counted; the owner can release or set it aside', async () => {
  const KEY = 'k'.repeat(24);
  const { poll } = makePoll({ SURGE_HOLD: 'on', ADMIN_KEY: KEY });
  /* ordinary traffic: a mix of options is never held */
  for (let i = 1; i <= 6; i++) assert.strictEqual((await vote(poll, i, ['support', 'reconsider', 'unsure'][i % 3], {}, fromNet(i))).body.held, undefined);
  /* a script piling onto one option from many networks */
  let held = 0, counted = 0;
  for (let i = 100; i < 150; i++) { const r = await vote(poll, i, 'reconsider', {}, fromNet(i)); assert.strictEqual(r.body.ok, true); if (r.body.held) held++; else counted++; }
  assert.ok(held > 0 && counted > 0, 'held ' + held + ' counted ' + counted);
  const tally = (await call(poll, 'GET', '/?pin=' + PINV)).body;
  assert.strictEqual(tally.total, 6 + counted, 'held votes are not in the count');
  const sum = (await call(poll, 'GET', '/admin/held?key=' + KEY)).body;
  assert.strictEqual(sum.held, held);
  assert.strictEqual(sum.byOption[CAT + '/reconsider'].n, held);
  /* a held voter sees their own pick, a reload does not let them vote again, and the page is told it is held */
  const lastDev = dev(149);
  const mine = (await call(poll, 'GET', '/?pin=' + PINV + '&mine=1&device=' + lastDev)).body;
  assert.strictEqual(mine.mine[CAT], 'reconsider');
  assert.deepStrictEqual(mine.held, [CAT]);
  const again = await vote(poll, 149, 'reconsider');
  assert.strictEqual(again.body.ok, true); assert.strictEqual(again.body.held, true);
  assert.strictEqual((await vote(poll, 149, 'support')).body.error, 'already_voted');
  /* owner tools need the key and a filter */
  assert.strictEqual((await call(poll, 'POST', '/admin/held/release?key=wrong', { all: true })).status, 403);
  assert.strictEqual((await call(poll, 'POST', '/admin/held/release?key=' + KEY, {})).body.error, 'filter');
  const dry = (await call(poll, 'POST', '/admin/held/release?key=' + KEY, { all: true, dry: true })).body;
  assert.strictEqual(dry.matched, held);
  assert.strictEqual((await call(poll, 'GET', '/?pin=' + PINV)).body.total, 6 + counted);
  /* set half aside, release the rest */
  const first = poll.sql.exec('SELECT MIN(t) AS t FROM held_votes').one().t;
  const aside = (await call(poll, 'POST', '/admin/held/discard?key=' + KEY, { opt: 'reconsider', until: new Date(first).toISOString(), reason: 'test bot' })).body;
  assert.ok(aside.setAside >= 1);
  const rel = (await call(poll, 'POST', '/admin/held/release?key=' + KEY, { all: true })).body;
  assert.strictEqual(rel.released, held - aside.setAside);
  assert.strictEqual((await call(poll, 'GET', '/?pin=' + PINV)).body.total, 6 + counted + rel.released);
  assert.strictEqual((await call(poll, 'GET', '/admin/held?key=' + KEY)).body.held, 0);
  assert.strictEqual(poll.sql.exec("SELECT COUNT(*) AS n FROM removed_votes WHERE reason = 'test bot'").one().n, aside.setAside);
});

await t('surge hold can be switched off, and a normal burst of mixed opinions is never held', async () => {
  const { poll } = makePoll({ SURGE_HOLD: 'off' });
  let held = 0;
  for (let i = 1; i <= 45; i++) { const r = await vote(poll, i, 'support', {}, fromNet(i)); if (r.body.held) held++; }
  assert.strictEqual(held, 0);
  const mixed = makePoll({ SURGE_HOLD: 'on' }).poll;
  for (let i = 1; i <= 60; i++) { const r = await vote(mixed, i, ['support', 'reconsider', 'unsure'][i % 3], {}, fromNet(i)); assert.strictEqual(r.body.held, undefined); }
  assert.strictEqual((await call(mixed, 'GET', '/?pin=' + PINV)).body.total, 60);
});

await t('owner tools need the key; export lists the votes', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k'.repeat(24) });
  await vote(poll, 1, 'support');
  assert.strictEqual((await call(poll, 'GET', '/admin/summary?key=wrong')).status, 403);
  assert.strictEqual((await call(poll, 'GET', '/admin/summary?key=' + 'k'.repeat(24))).body.ok, true);
  const csv = (await call(poll, 'GET', '/export.csv?key=' + 'k'.repeat(24))).body;
  assert.ok(String(csv).includes(CAT + ',support'));
});

console.log(`\n${pass} checks passed`);
