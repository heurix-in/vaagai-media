// Small progressive enhancements: carousel/chip arrows and live "x ago" labels.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-scroll]');
  if (!b) return;
  const track = b.dataset.target ? document.getElementById(b.dataset.target) : b.parentElement.querySelector('[data-scroller]');
  if (track) track.scrollBy({ left: +b.dataset.scroll * track.clientWidth * 0.85, behavior: 'smooth' });
});
function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 604800) return Math.floor(s / 86400) + 'd ago';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function tick() { document.querySelectorAll('time[data-ago]').forEach((t) => (t.textContent = ago(t.getAttribute('datetime')))); }
setInterval(tick, 60000);
tick();

// Keep the date bar current (static pages are pre-rendered).
(function dates() {
  const tz = document.body.dataset.tz || undefined;
  const o = { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
  const en = document.querySelector('.d-en'), ta = document.querySelector('.d-ta');
  try { if (en) en.textContent = new Date().toLocaleDateString('en-US', o); if (ta) ta.textContent = new Date().toLocaleDateString('ta-IN', o); } catch {}
})();

// Static-hosting search: reads data/search.json and renders results client-side.
(async function staticSearch() {
  const box = document.getElementById('static-search');
  if (!box) return;
  const q = (new URLSearchParams(location.search).get('q') || '').trim();
  const input = document.querySelector('.search input'); if (input) input.value = q;
  const h1 = document.querySelector('.cat-head h1'); if (h1) h1.textContent = 'Search: ' + (q || '…');
  if (q) document.title = 'Search: ' + q + ' — Vaagai Media';
  const intro = document.querySelector('.cat-head p');
  document.querySelectorAll('.empty').forEach((e) => e.remove());
  if (!q) { if (intro) intro.textContent = 'Type a word in the search box.'; return; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const data = await (await fetch(box.dataset.src)).json();
  const ql = q.toLowerCase();
  const hits = data.filter((p) => p.t.toLowerCase().includes(ql)).slice(0, 60);
  if (intro) intro.textContent = hits.length + (hits.length === 60 ? '+' : '') + ' stories';
  const base = box.dataset.src.replace(/data\/search\.json$/, '');
  box.innerHTML = '<div class="grid">' + hits.map((p) => `<article class="card"><a href="${base}post/${p.id}/" tabindex="-1">${p.i ? `<div class="thumb wide"><img src="${esc(p.i)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : `<div class="thumb wide ph" style="--c:${p.cc}"><span>${esc((p.cn || 'V')[0])}</span></div>`}</a><a class="kicker" style="--c:${p.cc}" href="${base}category/${p.c}/">${esc(p.cn)}</a><h3 class="hl"><a href="${base}post/${p.id}/">${esc(p.h)}</a></h3><div class="meta"><time datetime="${p.d}" data-ago></time></div></article>`).join('') + '</div>';
  tick();
})();

// Flashcard dots: follow the swipe position, and jump to a card when tapped.
document.querySelectorAll('[data-dots]').forEach((track) => {
  const dots = document.getElementById(track.dataset.dots);
  if (!dots) return;
  const btns = [...dots.querySelectorAll('button')];
  const cards = [...track.children];
  const set = (i) => btns.forEach((b, j) => { b.classList.toggle('on', j === i); if (j === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  let raf;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const left = track.scrollLeft, max = track.scrollWidth - track.clientWidth;
      let i = cards.reduce((best, c, j) => (Math.abs(c.offsetLeft - track.offsetLeft - left) < Math.abs(cards[best].offsetLeft - track.offsetLeft - left) ? j : best), 0);
      if (max > 0 && left >= max - 4) i = cards.length - 1;
      set(i);
    });
  }, { passive: true });
  dots.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]');
    if (b) track.scrollTo({ left: cards[+b.dataset.to].offsetLeft - track.offsetLeft, behavior: 'smooth' });
  });
});
