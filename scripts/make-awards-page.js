#!/usr/bin/env node
/*
 * Builds the live /awards/ page from the poll draft (drafts/awards-poll/index.html).
 *  - option photos become small files in public/awards/img/ instead of being embedded
 *  - the voting server address comes from config/awards.json ("apiUrl")
 *  - while "testing" is true the page asks search engines not to index it
 *
 * Usage: node scripts/make-awards-page.js [--api URL] [--out DIR]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'awards.json'), 'utf8'));
const api = arg('--api') !== undefined ? arg('--api') : cfg.apiUrl;
const out = path.resolve(arg('--out') || path.join(ROOT, 'public', 'awards'));
const draftDir = path.join(ROOT, 'drafts', 'awards-poll');

if (!api || !/^https?:\/\//.test(api)) {
  console.error('No voting server address. Put the Apps Script web app URL in config/awards.json as "apiUrl".');
  process.exit(1);
}

let html = fs.readFileSync(path.join(draftDir, 'index.html'), 'utf8');

/* photos: data URIs -> img/<category>--<option>.jpg */
const m = /const PH = (\{[\s\S]*?\});\n/.exec(html);
if (!m) throw new Error('photo map (const PH) not found in the draft');
const ph = JSON.parse(m[1]);
const imgDir = path.join(out, 'img');
fs.rmSync(imgDir, { recursive: true, force: true });
fs.mkdirSync(imgDir, { recursive: true });
const files = {};
for (const [k, uri] of Object.entries(ph)) {
  const name = k.replace('/', '--') + '.jpg';
  if (!/^[a-z0-9-]+\.jpg$/.test(name)) throw new Error('bad photo key ' + k);
  const b64 = /^data:image\/jpeg;base64,(.+)$/.exec(uri);
  if (!b64) throw new Error('photo ' + k + ' is not a JPEG data URI');
  fs.writeFileSync(path.join(imgDir, name), Buffer.from(b64[1], 'base64'));
  files[k] = 'img/' + name;
}
html = html.replace(m[0], 'const PH = ' + JSON.stringify(files) + ';\n');

/* voting server */
const marker = "const API = '' /*@API*/;";
if (!html.includes(marker)) throw new Error('API marker not found in the draft');
html = html.replace(marker, 'const API = ' + JSON.stringify(api) + ';');

/* site details */
html = html.replace('<link rel="artifact-thumbnail" href="thumb.png">\n', '');
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<link rel="icon" href="../img/vaagai-logo.svg" type="image/svg+xml">' +
  (cfg.testing ? '\n<meta name="robots" content="noindex, nofollow">' : ''));

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);

/* owner dashboard (private, not linked): same categories, names and photos as the poll */
{
  const draft = fs.readFileSync(path.join(draftDir, 'index.html'), 'utf8');
  const qs = /const QS = (\[[\s\S]*?\n\])\.map\(/.exec(draft);
  const logo = /const LOGO = ('[^']*');/.exec(draft);
  if (!qs || !logo) throw new Error('could not read categories or logo from the draft');
  const list = new Function('return ' + qs[1])();
  const cats = list.map((q) => ({ id: q.id, t: q.t, sec: q.sec, opts: q.o.map(([id, name, sub, mark]) => ({ id, name, sub: sub || '', mark: mark || '', photo: files[q.id + '/' + id] ? '../' + files[q.id + '/' + id] : '' })) }));
  let owner = fs.readFileSync(path.join(draftDir, 'owner.html'), 'utf8');
  for (const [mk, val] of [["const API = '' /*@API*/;", 'const API = ' + JSON.stringify(api.replace(/\/exec$/, '').replace(/\/$/, '')) + ';'],
                           ['const CATS = [] /*@CATS*/;', 'const CATS = ' + JSON.stringify(cats) + ';'],
                           ["const LOGO_SRC = '' /*@LOGO*/;", 'const LOGO_SRC = ' + logo[1] + ';']]) {
    if (!owner.includes(mk)) throw new Error('marker missing in owner.html: ' + mk);
    owner = owner.replace(mk, () => val);
  }
  fs.mkdirSync(path.join(out, 'owner'), { recursive: true });
  fs.writeFileSync(path.join(out, 'owner', 'index.html'), owner);
  console.log('Wrote owner dashboard (' + cats.length + ' categories).');
}
fs.copyFileSync(path.join(draftDir, 'thumb.png'), path.join(out, 'thumb.png'));
console.log('Wrote ' + path.relative(ROOT, out) + '/index.html (' + Math.round(html.length / 1024) + ' KB) and ' + Object.keys(files).length + ' photos. API: ' + api);
