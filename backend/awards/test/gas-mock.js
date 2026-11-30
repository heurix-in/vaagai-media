/* Runs backend/awards/Code.gs in Node with in-memory stand-ins for the Google services it uses. Test use only. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(opts = {}) {
  const props = Object.assign({}, opts.props || {});
  const cache = new Map();
  const sheets = {};
  let locked = false, lockWaits = 0;

  function makeSheet(name) {
    const rows = [];
    const sh = {
      name, rows,
      getLastRow: () => rows.length,
      appendRow: (r) => { rows.push(r.map(String)); },
      getRange: (a, b, c, d) => {
        if (typeof a === 'string') return { setNumberFormat() { return this; } };
        return {
          setValues: (v) => { v.forEach((r, i) => { rows[a - 1 + i] = r.map(String); }); return { setFontWeight() {} }; },
          getDisplayValues: () => rows.slice(a - 1, a - 1 + c).map((r) => r.slice(b - 1, b - 1 + d)),
        };
      },
      setFrozenRows() {},
      deleteRows: (start, n) => { rows.splice(start - 1, n); },
    };
    return sh;
  }
  const ctx = {
    console,
    JSON, Date, Object, String, Math, isNaN,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({
      waitLock: () => { lockWaits++; if (locked) throw new Error('lock re-entered'); locked = true; },
      releaseLock: () => { locked = false; },
    }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet(n)) }),
      flush() {},
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ body: s, setMimeType() { return this; } }) },
    Utilities: { formatDate: (d) => d.toISOString() },
    Logger: { log: (m) => (opts.log || (() => {}))(m) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  return {
    ctx, props, cache, sheets,
    get: (params) => JSON.parse(ctx.doGet({ parameter: params }).body),
    post: (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).body),
    votesSheet: () => sheets.Votes,
    stats: () => ({ lockWaits }),
  };
}
module.exports = { load };
