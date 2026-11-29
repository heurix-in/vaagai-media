'use strict';
// Helpers to turn a raw post into headline + body.
const LEAD_EMOJI = /^[\s\u{1F6A8}\u{1F534}\u{1F4E2}\u{26A1}\u{2757}\u{203C}\u{1F525}\u{1F4CC}\u{1F449}\u{2B55}\u{FE0F}\u{1F6D1}\u{1F4E3}\u{1F399}\u{1F3A5}\u{1F4F0}\u{1F4AF}]+/u;
const URL_RE = /https?:\/\/\S+/g;

function cleanText(t) {
  return String(t || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/https?:\/\/t\.co\/\w+\s*$/g, '')
    .replace(/\r/g, '')
    .trim();
}

function deriveHeadline(text, max = 140) {
  let t = cleanText(text).replace(LEAD_EMOJI, '').replace(URL_RE, '').trim();
  // Drop leading "BREAKING:" style labels
  t = t.replace(/^(breaking|just in|update|alert)\s*[:\-–|]\s*/i, '');
  const firstLine = t.split(/\n+/)[0].trim();
  // First sentence: split on . ! ? or Tamil/Devanagari danda, but not inside numbers like 3.11 or abbreviations like Dr.
  const m = firstLine.match(/^(.+?[^\d\s.](?:[.!?।]|\.\.\.))(?=\s+\S)/u);
  let h = (m && m[1].length >= 25 ? m[1] : firstLine).trim();
  h = h.replace(/\s+#\w+(\s+#\w+)*\s*$/u, '').replace(/#(?=[\p{L}\p{N}])/gu, '').replace(/[.]$/, '').trim();
  if (!h) h = t.slice(0, max);
  if ([...h].length > max) {
    const cut = [...h].slice(0, max).join('');
    h = cut.replace(/\s+\S*$/, '') + '…';
  }
  return h || 'Post from Vaagai Media';
}

function deriveBody(text, headline) {
  const t = cleanText(text).replace(LEAD_EMOJI, '').trim();
  // A truncated headline means the first sentence was long: show the full text as the body.
  if (headline.endsWith('…')) return t;
  const h = headline;
  if (t.startsWith(h)) {
    const rest = t.slice(h.length).replace(/^[.!?।\s]+/, '').trim();
    return rest;
  }
  return t;
}

function excerpt(s, n = 180) {
  const a = [...String(s || '').replace(/\s+/g, ' ').trim()];
  if (a.length <= n) return a.join('');
  return a.slice(0, n).join('').replace(/\s+\S*$/, '') + '…';
}

const hasTamil = (s) => /[\u0B80-\u0BFF]/.test(s || '');

module.exports = { cleanText, deriveHeadline, deriveBody, excerpt, hasTamil };
