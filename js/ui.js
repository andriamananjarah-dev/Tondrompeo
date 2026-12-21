// ui.js — petits outils partagés par tous les écrans de l'app
export const $ = (s, root = document) => root.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

export const store = {
  get(k, d = null) { try { const v = localStorage.getItem('tp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) {
    const s = JSON.stringify(v);
    try { localStorage.setItem('tp:' + k, s); return true; } catch (e) { return false; }
  },
  del(k) { try { localStorage.removeItem('tp:' + k); } catch (e) { /* rien */ } },
};

/** Date du jour sur l'appareil, au format AAAA-MM-JJ */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const I = {
  back: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  starOn: '<svg class="i" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  music: '<svg class="i" viewBox="0 0 24 24"><path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  user: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-3.9 3.6-6.2 7.5-6.2s6.9 2.3 7.5 6.2"/></svg>',
  clock: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><path d="M12 7.3V12l3.2 2"/></svg>',
  refresh: '<svg class="i" viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.8h-4.8"/></svg>',
  info: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><path d="M12 11v5.5M12 7.6v.4"/></svg>',
  capo: '<svg class="i" viewBox="0 0 24 24"><path d="M6.5 3v18M10.5 3v18M14.5 3v18M18.5 3v18" stroke-width="1.4"/><rect x="3" y="8.2" width="18" height="4.6" rx="2.3" fill="currentColor" stroke="none"/></svg>',
  grid: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></svg>',
  text: '<svg class="i" viewBox="0 0 24 24"><path d="M3 19l5-13 5 13M4.9 14.4h6.2"/><path d="M14.6 19l3.2-8.3 3.2 8.3M15.8 16.2h4.1"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v12M6.8 11l5.2 5.2 5.2-5.2"/><path d="M5 20h14"/></svg>',
  pause: '<svg class="i" viewBox="0 0 24 24"><path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/></svg>',
  video: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="3.5"/><path d="M10.4 9.4v5.2l4.4-2.6z" fill="currentColor"/></svg>',
  ext: '<svg class="i" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5H10"/></svg>',
  sound: '<svg class="i" viewBox="0 0 24 24"><path d="M4 9.5v5h3.6l4.9 4V5.5l-4.9 4z" fill="currentColor"/><path d="M16 8.6a4.8 4.8 0 0 1 0 6.8M18.6 6a8.4 8.4 0 0 1 0 12"/></svg>',
  share: '<svg class="i share" viewBox="0 0 24 24"><path d="M12 3.5v11M8.2 7.3L12 3.5l3.8 3.8"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>',
  offline: '<svg class="i" viewBox="0 0 24 24"><path d="M7 18.5h-.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.6 8.1 4.2 4.2 0 0 1 17.5 16.5"/><path d="M12 11v9M8.8 16.8L12 20l3.2-3.2"/></svg>',
  upload: '<svg class="i" viewBox="0 0 24 24"><path d="M12 15V4M8 7.8L12 4l4 3.8"/><path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>',
  guitar: '<svg class="i" viewBox="0 0 24 24"><path d="M14.5 9.5L20 4M18 2.5l3.5 3.5"/><path d="M13 11a3.2 3.2 0 0 0-4.6-.5c-.8.8-.9 1.9-1.9 2.4-1.3.6-2.6.4-3.4 1.5-1.4 1.9-.4 4.4 1.3 5.6 1.6 1.3 4.1 1.6 5.6-.3.9-1.1.4-2.3 1.2-3.5.6-.9 1.7-1 2.4-1.8A3.2 3.2 0 0 0 13 11z"/><circle cx="9.6" cy="14.4" r="1.3"/></svg>',
  target: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/></svg>',
  fork: '<svg class="i" viewBox="0 0 24 24"><path d="M8.5 2.8v6.4a3.5 3.5 0 0 0 7 0V2.8"/><path d="M12 12.8v8.4"/><circle cx="12" cy="21.2" r=".4" fill="currentColor"/></svg>',
  mic: '<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3.2" width="6" height="11.3" rx="3"/><path d="M5.6 11.5a6.4 6.4 0 0 0 12.8 0M12 17.9v3.2"/></svg>',
  play: '<svg class="i" viewBox="0 0 24 24"><path d="M8 5.2v13.6l10.6-6.8z" fill="currentColor"/></svg>',
  stop: '<svg class="i" viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor"/></svg>',
  check: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12.6l4.4 4.4L19 7.4"/></svg>',
  plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  skip: '<svg class="i" viewBox="0 0 24 24"><path d="M5.5 6l8 6-8 6z" fill="currentColor"/><path d="M17.5 6v12"/></svg>',
  flame: '<svg class="i" viewBox="0 0 24 24"><path d="M12 21.2c-3.7 0-6.3-2.6-6.3-6.1 0-3.4 2.5-5.3 3.8-8 .5 1.9 1.4 2.8 2.5 3.2-.1-3.2.9-5.7 3.2-7.9.3 3.2 3.1 5.9 3.1 9.6 0 5-2.6 9.2-6.3 9.2z"/></svg>',
  metro: '<svg class="i" viewBox="0 0 24 24"><path d="M9 3.3h6l3.8 17.4H5.2z"/><path d="M12 16l5-8.6M7.6 16.2h8.8"/></svg>',
  lyrics: '<svg class="i" viewBox="0 0 24 24"><path d="M4.5 6h15M4.5 10.3h15M4.5 14.6h10M4.5 18.9h7"/></svg>',
  spotify: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M7.4 9.5c3.2-1 6.6-.7 9.3.9M7.9 12.7c2.5-.7 5.2-.5 7.4.8M8.5 15.8c1.9-.5 3.8-.4 5.5.5"/></svg>',
  cal: '<svg class="i" viewBox="0 0 24 24"><rect x="3.8" y="5" width="16.4" height="15.2" rx="3"/><path d="M3.8 9.6h16.4M8.4 3v4M15.6 3v4"/></svg>',
  link: '<svg class="i" viewBox="0 0 24 24"><path d="M10 14a4.2 4.2 0 0 0 6 .2l2.8-2.8a4.2 4.2 0 0 0-6-6L11.5 6.7"/><path d="M14 10a4.2 4.2 0 0 0-6-.2l-2.8 2.8a4.2 4.2 0 0 0 6 6l1.3-1.3"/></svg>',
  edit: '<svg class="i" viewBox="0 0 24 24"><path d="M4.5 19.5l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z"/><path d="M13.6 7.2l3.2 3.2"/></svg>',
  paste: '<svg class="i" viewBox="0 0 24 24"><rect x="5.5" y="5" width="13" height="15.5" rx="2.2"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M9 11h6M9 14.5h6"/></svg>',
  globe: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><path d="M3.3 12h17.4M12 3.3c2.3 2.4 3.5 5.3 3.5 8.7s-1.2 6.3-3.5 8.7c-2.3-2.4-3.5-5.3-3.5-8.7S9.7 5.7 12 3.3z"/></svg>',
};

// ---------------------------------------------------------------------------
// Nettoyage au changement d'écran (micro, métronome…)
// ---------------------------------------------------------------------------
const leaving = [];
export function onLeave(fn) { leaving.push(fn); }
export function runLeave() {
  while (leaving.length) { try { leaving.pop()(); } catch (e) { /* rien */ } }
}

// ---------------------------------------------------------------------------
// Feuilles (pop-up) et notifications
// ---------------------------------------------------------------------------
let sheetEl = null, backEl = null;
export function openSheet(title, body, { cls = '', onClose = null } = {}) {
  closeSheet(true);
  backEl = el('<div class="backdrop"></div>');
  sheetEl = el(`<div class="sheet ${cls}" role="dialog" aria-modal="true"><div class="grab"><i></i></div><div class="sh"><h3>${esc(title)}</h3><button class="ib" data-close aria-label="Fermer">${I.x}</button></div><div class="sc">${body}</div></div>`);
  document.body.append(backEl, sheetEl);
  sheetEl._onClose = onClose;
  backEl.addEventListener('click', () => closeSheet());
  backEl.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  sheetEl.querySelector('[data-close]').addEventListener('click', () => closeSheet());
  dragToClose(sheetEl);
  requestAnimationFrame(() => requestAnimationFrame(() => { backEl && backEl.classList.add('show'); sheetEl && sheetEl.classList.add('show'); }));
  return sheetEl;
}
export function closeSheet(instant = false) {
  if (!sheetEl) return;
  const s = sheetEl, b = backEl;
  sheetEl = backEl = null;
  if (s._onClose) s._onClose();
  if (instant) { s.remove(); b.remove(); return; }
  s.classList.remove('show'); b.classList.remove('show');
  setTimeout(() => { s.remove(); b.remove(); }, 320);
}
export const sheetOpen = () => sheetEl;
function dragToClose(sheet) {
  let y0 = null, dy = 0;
  const start = (e) => { y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; };
  const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; e.preventDefault(); };
  const end = () => {
    if (y0 == null) return;
    y0 = null; sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 90) closeSheet();
  };
  for (const h of [sheet.querySelector('.grab'), sheet.querySelector('.sh')]) {
    h.addEventListener('touchstart', start, { passive: true });
    h.addEventListener('touchmove', move, { passive: false });
    h.addEventListener('touchend', end);
    h.addEventListener('touchcancel', end);
  }
}

export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = el('<div class="toast" role="status"></div>'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2400);
}
