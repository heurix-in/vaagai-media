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
const makePoll = (env = {}) => makePollRaw({ PIN: PINV, ...env });
const vote = (poll, i, opt, extra = {}, headers = {}) => call(poll, 'POST', '/', { pin: PINV, device: dev(i), cat: CAT, opt, dfp: phone(i), hw: phone(i + 5000), ...extra }, headers);

await t('open by default: no PIN needed', async () => {
  const { poll } = makePollRaw();
  assert.strictEqual((await call(poll, 'GET', '/?a=check')).body.open, true);
  assert.strictEqual((await call(poll, 'POST', '/', { device: dev(9), cat: CAT, opt: 'support', dfp: phone(9), hw: phone(5009) })).body.ok, true);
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
  assert.strictEqual((await call(open, 'POST', '/', { device: dev(3), cat: CAT, opt: 'unsure', dfp: phone(3), hw: phone(5003) })).body.ok, true);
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
  const again = await call(poll, 'POST', '/', { pin: PINV, device: dev(2), cat: CAT, opt: 'reconsider', dfp: phone(1), hw: phone(5001) }, home);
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

await t('owner tools need the key; export lists the votes', async () => {
  const { poll } = makePoll({ ADMIN_KEY: 'k'.repeat(24) });
  await vote(poll, 1, 'support');
  assert.strictEqual((await call(poll, 'GET', '/admin/summary?key=wrong')).status, 403);
  assert.strictEqual((await call(poll, 'GET', '/admin/summary?key=' + 'k'.repeat(24))).body.ok, true);
  const csv = (await call(poll, 'GET', '/export.csv?key=' + 'k'.repeat(24))).body;
  assert.ok(String(csv).includes(CAT + ',support'));
});

console.log(`\n${pass} checks passed`);
