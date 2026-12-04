/**
 * Vaagai Awards 2026 voting backend (Google Apps Script web app + Google Sheet).
 *
 * Every vote is one row in the "Votes" sheet. Counts are always worked out from those rows,
 * so the numbers on the site can never drift from what is stored.
 *
 * Rules enforced here (not just in the browser):
 *  - the PIN must match (Script property PIN, default 0000; set it to off to open the poll to everyone)
 *  - one vote per device in each category: a second attempt is refused and the first vote stands
 *  - only real categories and options are accepted
 *  - no votes after the closing time
 *  - votes are written one at a time under a lock, so two people voting at the same moment
 *    can't overwrite each other or be counted twice
 *
 * Setup steps are in backend/awards/README.md.
 */

var OPTIONS = {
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
  'tn-city': ['chennai', 'coimbatore', 'madurai', 'tiruchirappalli', 'thoothukudi']
};
var DEFAULT_CLOSES = '2026-12-31T23:59:00+05:30';
var SHEET = 'Votes';
var HEAD = ['Time (IST)', 'Device', 'Category', 'Option', 'Key', 'Browser check', 'Browser'];
var CACHE_KEY = 'tally-v1';

/* ---------- helpers ---------- */
function prop_(k, d) { var v = PropertiesService.getScriptProperties().getProperty(k); return v === null || v === '' ? d : v; }
function pinOff_() { return String(prop_('PIN', '0000')).trim().toLowerCase() === 'off'; }
function pinOk_(p) { return pinOff_() || String(p || '') === String(prop_('PIN', '0000')); }
function closesAt_() { var t = Date.parse(prop_('CLOSES_AT', DEFAULT_CLOSES)); return isNaN(t) ? Date.parse(DEFAULT_CLOSES) : t; }
function devOk_(d) { return typeof d === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(d); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:G').setNumberFormat('@'); /* keep IDs as plain text */
  }
  return sh;
}
/* Device, Category, Option, Key for every stored vote */
function rows_(sh) {
  var n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 2, n, 4).getDisplayValues() : [];
}
/* Counts from the stored rows. A device counts once per category even if a duplicate row was ever pasted in by hand. */
function tally_(rows) {
  var counts = {}, seen = {}, devs = {}, total = 0;
  for (var i = 0; i < rows.length; i++) {
    var dev = rows[i][0], cat = rows[i][1], opt = rows[i][2], key = dev + '|' + cat;
    if (!OPTIONS.hasOwnProperty(cat) || OPTIONS[cat].indexOf(opt) < 0 || seen[key]) continue;
    seen[key] = opt; devs[dev] = 1; total++;
    counts[cat] = counts[cat] || {};
    counts[cat][opt] = (counts[cat][opt] || 0) + 1;
  }
  return {counts: counts, voters: Object.keys(devs).length, total: total, seen: seen};
}
function mineFrom_(seen, dev) {
  var m = {};
  for (var cat in OPTIONS) if (seen[dev + '|' + cat]) m[cat] = seen[dev + '|' + cat];
  return m;
}
function publicTally_(t) { return {counts: t.counts, voters: t.voters, total: t.total, closesAt: new Date(closesAt_()).toISOString(), at: Date.now()}; }
function cachePut_(t) { CacheService.getScriptCache().put(CACHE_KEY, JSON.stringify(publicTally_(t)), 21600); }

/* Current counts. Served from the cache, which is refreshed on every vote while holding the lock. */
function currentTally_() {
  var c = CacheService.getScriptCache().get(CACHE_KEY);
  if (c) return JSON.parse(c);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    c = CacheService.getScriptCache().get(CACHE_KEY);
    if (c) return JSON.parse(c);
    var t = tally_(rows_(sheet_()));
    cachePut_(t);
    return publicTally_(t);
  } finally { lock.releaseLock(); }
}

/* ---------- GET: PIN check and results ---------- */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!pinOk_(p.pin)) return out_({ok: false, error: 'pin'});
  if (p.a === 'check') return out_({ok: true, open: pinOff_()});
  var res = currentTally_();
  res.ok = true;
  if (devOk_(p.device) && p.mine === '1') res.mine = mineFrom_(tally_(rows_(sheet_())).seen, p.device);
  return out_(res);
}

/* ---------- POST: cast a vote ---------- */
function doPost(e) {
  var b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ok: false, error: 'bad_request'}); }
  return out_(b && b.kind === 'about' ? saveAbout_(b) : castVote_(b));
}

/* ---------- optional city and age, asked after the last category ---------- */
var ABOUT_SHEET = 'Voters';
var ABOUT_HEAD = ['Time (IST)', 'Device', 'City', 'Age', 'Categories voted'];
function aboutSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ABOUT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ABOUT_SHEET);
    sh.getRange(1, 1, 1, ABOUT_HEAD.length).setValues([ABOUT_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:E').setNumberFormat('@');
  }
  return sh;
}
function saveAbout_(b) {
  if (!pinOk_(b.pin)) return {ok: false, error: 'pin'};
  if (!devOk_(b.device)) return {ok: false, error: 'device'};
  var city = String(b.city || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (city && !/^[\p{L}\p{M} .,'()-]+$/u.test(city)) return {ok: false, error: 'city'};
  var age = String(b.age === undefined || b.age === null ? '' : b.age).trim();
  if (age && !(/^\d{1,3}$/.test(age) && +age >= 10 && +age <= 100)) return {ok: false, error: 'age'};
  if (!city && !age) return {ok: false, error: 'empty'};
  var lock = LockService.getScriptLock();
  try { lock.waitLock(28000); } catch (err) { return {ok: false, error: 'busy'}; }
  try {
    var voted = Object.keys(mineFrom_(tally_(rows_(sheet_())).seen, b.device)).length;
    var sh = aboutSheet_(), n = sh.getLastRow() - 1, row = -1;
    var devs = n > 0 ? sh.getRange(2, 2, n, 1).getDisplayValues() : [];
    for (var i = 0; i < devs.length; i++) if (devs[i][0] === b.device) { row = i + 2; break; }
    var vals = [Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'), b.device, city, age, String(voted)];
    if (row > 0) sh.getRange(row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
    SpreadsheetApp.flush();
    return {ok: true};
  } finally { lock.releaseLock(); }
}

function castVote_(b) {
  if (!b || !pinOk_(b.pin)) return {ok: false, error: 'pin'};
  var dev = b.device, cat = String(b.cat || ''), opt = String(b.opt || '');
  if (!devOk_(dev)) return {ok: false, error: 'device'};
  if (!OPTIONS.hasOwnProperty(cat) || OPTIONS[cat].indexOf(opt) < 0) return {ok: false, error: 'option'};
  if (Date.now() >= closesAt_()) return {ok: false, error: 'closed'};

  var lock = LockService.getScriptLock();
  try { lock.waitLock(28000); } catch (err) { return {ok: false, error: 'busy'}; }
  try {
    var sh = sheet_(), rows = rows_(sh), t = tally_(rows), key = dev + '|' + cat, prev = t.seen[key];
    if (prev) {
      /* Already voted here. A retry of the same vote is reported as success; a different pick is refused. */
      var r = publicTally_(t);
      r.ok = prev === opt; r.duplicate = true; r.pick = prev; r.mine = mineFrom_(t.seen, dev);
      if (!r.ok) r.error = 'already_voted';
      return r;
    }
    var now = new Date();
    sh.appendRow([Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'), dev, cat, opt, key,
                  String(b.fp || '').slice(0, 16), String(b.ua || '').slice(0, 120)]);
    SpreadsheetApp.flush();
    rows.push([dev, cat, opt, key]);
    t = tally_(rows);
    cachePut_(t);
    var res = publicTally_(t);
    res.ok = true; res.pick = opt; res.mine = mineFrom_(t.seen, dev);
    return res;
  } finally { lock.releaseLock(); }
}

/* ---------- tools you can run from the Apps Script editor ---------- */

/* Run once after pasting the code: creates the Votes sheet and sets the PIN to 0000. */
function setup() {
  sheet_();
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('PIN')) p.setProperty('PIN', '0000');
  CacheService.getScriptCache().remove(CACHE_KEY);
  Logger.log('Ready. PIN is ' + p.getProperty('PIN') + '. Rows stored: ' + rows_(sheet_()).length);
}

/* Recounts everything from the sheet and prints it, so you can check the site's numbers. */
function recount() {
  var t = tally_(rows_(sheet_()));
  cachePut_(t);
  Logger.log('Votes: ' + t.total + ' from ' + t.voters + ' devices');
  for (var cat in OPTIONS) Logger.log(cat + ': ' + JSON.stringify(t.counts[cat] || {}));
}

/* Clears every vote (for example after the testing round, before the public launch). Cannot be undone. */
function clearAllVotes() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = sheet_(), n = sh.getLastRow() - 1;
    if (n > 0) sh.deleteRows(2, n);
    CacheService.getScriptCache().remove(CACHE_KEY);
    Logger.log('Cleared ' + Math.max(n, 0) + ' votes.');
  } finally { lock.releaseLock(); }
}
