/* Backend rules: node backend/awards/test/backend.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { load } = require('./gas-mock');

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('ok  ' + name); };
const dev = (i) => 'v26-' + String(i).padStart(4, '0') + '-aaaa-bbbb-cccc-0123456789ab';

t('Code.gs categories and options match the poll page exactly', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'drafts', 'awards-poll', 'index.html'), 'utf8');
  const page = {};
  for (const m of html.matchAll(/\{id:'([\w-]+)', slug:[^\n]*\n[^\n]*\n\s*o:\[(.*?)\]\},?\n/g)) page[m[1]] = [...m[2].matchAll(/\['([\w-]+)','/g)].map((x) => x[1]);
  const g = load();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(g.ctx.OPTIONS)), page);
});

t('wrong or missing PIN is refused for check, results and votes', () => {
  const g = load();
  assert.strictEqual(g.get({ a: 'check', pin: '1234' }).ok, false);
  assert.strictEqual(g.get({ a: 'check' }).ok, false);
  assert.strictEqual(g.get({ a: 'check', pin: '0000' }).ok, true);
  assert.strictEqual(g.get({ pin: '9999' }).error, 'pin');
  assert.strictEqual(g.post({ pin: '1111', device: dev(1), cat: 'movie', opt: 'dc' }).error, 'pin');
  assert.strictEqual(g.votesSheet(), undefined, 'nothing written');
});

t('PIN can be changed in Script properties', () => {
  const g = load({ props: { PIN: '4821' } });
  assert.strictEqual(g.get({ a: 'check', pin: '0000' }).ok, false);
  assert.strictEqual(g.get({ a: 'check', pin: '4821' }).ok, true);
});

t('bad input is refused and nothing is stored', () => {
  const g = load();
  assert.strictEqual(g.post({ pin: '0000', device: 'short', cat: 'movie', opt: 'dc' }).error, 'device');
  assert.strictEqual(g.post({ pin: '0000', device: dev(1), cat: 'movie', opt: 'nope' }).error, 'option');
  assert.strictEqual(g.post({ pin: '0000', device: dev(1), cat: 'hacker', opt: 'dc' }).error, 'option');
  assert.strictEqual(g.post({ pin: '0000', device: dev(1), cat: 'constructor', opt: 'dc' }).error, 'option');
  assert.strictEqual(g.post('not json').error, 'bad_request');
  assert.strictEqual(g.get({ pin: '0000' }).total, 0);
});

t('10 devices vote once each: total is exactly 10, 11th makes it 11', () => {
  const g = load();
  const opts = ['baththa', 'mandaadi', 'dc', 'scene', 'blast'];
  for (let i = 0; i < 10; i++) assert.strictEqual(g.post({ pin: '0000', device: dev(i), cat: 'movie', opt: opts[i % 5] }).ok, true);
  let r = g.get({ pin: '0000' });
  assert.strictEqual(Object.values(r.counts.movie).reduce((a, b) => a + b, 0), 10);
  assert.strictEqual(r.voters, 10);
  const r11 = g.post({ pin: '0000', device: dev(10), cat: 'movie', opt: 'dc' });
  assert.strictEqual(r11.counts.movie.dc, 3);
  r = g.get({ pin: '0000' });
  assert.strictEqual(Object.values(r.counts.movie).reduce((a, b) => a + b, 0), 11);
  assert.ok(r.at >= r11.at);
});

t('same device cannot vote twice in a category; first vote stands', () => {
  const g = load();
  g.post({ pin: '0000', device: dev(1), cat: 'actor', opt: 'suriya' });
  const again = g.post({ pin: '0000', device: dev(1), cat: 'actor', opt: 'soori' });
  assert.strictEqual(again.ok, false);
  assert.strictEqual(again.error, 'already_voted');
  assert.strictEqual(again.pick, 'suriya');
  assert.deepStrictEqual(again.counts.actor, { suriya: 1 });
  assert.strictEqual(g.votesSheet().rows.length, 2, 'header + one vote');
});

t('a retried identical vote (dropped connection) is accepted but not counted again', () => {
  const g = load();
  const a = g.post({ pin: '0000', device: dev(2), cat: 'song', opt: 'radhimaa' });
  const b = g.post({ pin: '0000', device: dev(2), cat: 'song', opt: 'radhimaa' });
  assert.strictEqual(a.ok, true); assert.strictEqual(b.ok, true); assert.strictEqual(b.duplicate, true);
  assert.deepStrictEqual(b.counts.song, { radhimaa: 1 });
});

t('one device can vote once in each category', () => {
  const g = load();
  const cats = Object.keys(g.ctx.OPTIONS);
  cats.forEach((c) => assert.strictEqual(g.post({ pin: '0000', device: dev(3), cat: c, opt: g.ctx.OPTIONS[c][0] }).ok, true));
  const r = g.get({ pin: '0000', device: dev(3), mine: '1' });
  assert.strictEqual(r.total, cats.length);
  assert.strictEqual(r.voters, 1);
  assert.strictEqual(Object.keys(r.mine).length, cats.length);
});

t('results tell a returning device what it already voted (after refresh or cleared storage)', () => {
  const g = load();
  g.post({ pin: '0000', device: dev(4), cat: 'director', opt: 'mathimaran' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(g.get({ pin: '0000', device: dev(4), mine: '1' }).mine)), { director: 'mathimaran' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(g.get({ pin: '0000', device: dev(5), mine: '1' }).mine)), {});
});

t('no votes after the closing time', () => {
  const g = load({ props: { CLOSES_AT: '2020-01-01T00:00:00+05:30' } });
  assert.strictEqual(g.post({ pin: '0000', device: dev(1), cat: 'movie', opt: 'dc' }).error, 'closed');
});

t('counts are rebuilt from the sheet when the cache is empty, and never count a pasted duplicate row', () => {
  const g = load();
  for (let i = 0; i < 7; i++) g.post({ pin: '0000', device: dev(i), cat: 'actress', opt: 'nazriya' });
  const sh = g.votesSheet();
  sh.rows.push(sh.rows[1].slice()); // a duplicate row added by hand
  g.cache.clear();
  const r = g.get({ pin: '0000' });
  assert.strictEqual(r.counts.actress.nazriya, 7);
  assert.strictEqual(r.total, 7);
});

t('1,000 votes from 200 devices: counts equal stored rows', () => {
  const g = load();
  const cats = Object.keys(g.ctx.OPTIONS);
  let accepted = 0;
  for (let i = 0; i < 1000; i++) {
    const d = dev(i % 200), c = cats[(i * 7) % cats.length], o = g.ctx.OPTIONS[c][i % g.ctx.OPTIONS[c].length];
    const r = g.post({ pin: '0000', device: d, cat: c, opt: o });
    if (r.ok && !r.duplicate) accepted++;
  }
  const r = g.get({ pin: '0000' });
  const sum = Object.values(r.counts).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0);
  assert.strictEqual(sum, accepted);
  assert.strictEqual(r.total, g.votesSheet().rows.length - 1);
  assert.strictEqual(r.voters, 200);
});

t('clearAllVotes empties the sheet and the counts', () => {
  const g = load();
  g.post({ pin: '0000', device: dev(1), cat: 'movie', opt: 'dc' });
  g.ctx.clearAllVotes();
  assert.strictEqual(g.get({ pin: '0000' }).total, 0);
});

t('PIN set to off opens the poll to everyone', () => {
  const g = load({ props: { PIN: 'off' } });
  const c = g.get({ a: 'check' });
  assert.strictEqual(c.ok, true); assert.strictEqual(c.open, true);
  assert.strictEqual(g.post({ device: dev(1), cat: 'movie', opt: 'dc' }).ok, true);
  assert.strictEqual(load().get({ a: 'check', pin: '0000' }).open, false);
});

t('city and age are optional, checked, and kept once per device (latest answer wins)', () => {
  const g = load();
  g.post({ pin: '0000', device: dev(1), cat: 'movie', opt: 'dc' });
  g.post({ pin: '0000', device: dev(1), cat: 'song', opt: 'radhimaa' });
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(1), city: 'Madurai', age: '27' }).ok, true);
  assert.deepStrictEqual([...g.sheets.Voters.rows[1].slice(1)], [dev(1), 'Madurai', '27', '2']);
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(1), city: '  Tiruchirappalli ', age: '' }).ok, true);
  assert.strictEqual(g.sheets.Voters.rows.length, 2, 'updated, not duplicated');
  assert.deepStrictEqual([...g.sheets.Voters.rows[1].slice(2, 4)], ['Tiruchirappalli', '']);
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(2), city: 'மதுரை' }).ok, true, 'Tamil city names are fine');
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(3), city: '=HYPERLINK("x")' }).error, 'city');
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(3), age: '7' }).error, 'age');
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(3), age: 'abc' }).error, 'age');
  assert.strictEqual(g.post({ kind: 'about', pin: '0000', device: dev(3) }).error, 'empty');
  assert.strictEqual(g.post({ kind: 'about', pin: '9999', device: dev(3), city: 'Salem' }).error, 'pin');
  assert.strictEqual(g.get({ pin: '0000' }).total, 2, 'vote counts untouched');
});

console.log('\n' + pass + ' backend checks passed');
