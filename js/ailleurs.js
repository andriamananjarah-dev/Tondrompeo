// ailleurs.js — chercher une chanson sur d'autres sites (Chordify, YouTube, le web, Ultimate Guitar).
// Ce ne sont que des liens : rien n'est copié dans l'app, la page s'ouvre sur l'autre site.
import { esc, norm, I, openSheet } from './ui.js';

// Les barres « / » cassent l'adresse de recherche de Chordify : on les remplace par des espaces.
const tidy = (s) => String(s || '').replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Texte à chercher pour une chanson : le titre sans « (Live) », « - Remastered »…, puis l'artiste. */
export function songQuery(title, artist = '') {
  const t = tidy(String(title || '')
    .replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ')
    .replace(/\s+[-–—]\s+.*\b(live|remaster(ed)?|version|edit|mix|acoustic|acoustique|guitar|gitara|guitare|piano|key of|feat|ft)\b.*$/i, '')) || tidy(title);
  const a = tidy(artist);
  return a && !norm(t).includes(norm(a)) ? `${t} ${a}` : t;
}

// Ordre : d'abord ce qui marche le mieux pour les chansons malgaches.
export const SITES = [
  { id: 'chordify', name: 'Chordify', desc: "Accords devinés à l'écoute de la vidéo", icon: I.sound,
    url: (q) => `https://chordify.net/search/${encodeURIComponent(q)}` },
  { id: 'youtube', name: 'YouTube', desc: 'Tutos guitare en vidéo', icon: I.video,
    url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} guitar tutorial`)}` },
  { id: 'web', name: 'Web', desc: 'Grilles sur Facebook, des blogs, en PDF', icon: I.globe,
    url: (q) => `https://www.google.com/search?q=${encodeURIComponent(`${q} tondrompeo OR accords OR chords`)}` },
  { id: 'ug', name: 'Ultimate Guitar', desc: 'Grilles écrites par des guitaristes', icon: I.guitar,
    url: (q) => `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(q)}` },
];

const linkHTML = (s, q) => `<a class="aw-row" data-site="${s.id}" href="${esc(s.url(q))}" target="_blank" rel="noopener">${s.icon}<span class="aw-t"><b>${esc(s.name)}</b><small>${esc(s.desc)}</small></span>${I.ext}</a>`;

/** Liens vers les autres sites, à placer dans une page ou une feuille */
export function elsewhereLinks(q) {
  const v = tidy(q);
  return `<div class="aw">${SITES.map((s) => linkHTML(s, v)).join('')}</div>`;
}

/** Feuille « Chercher ailleurs », avec le texte recherché modifiable.
 *  onAdd(texte) : bouton « J'ai trouvé une grille : l'ajouter » (coller la grille trouvée dans l'app). */
export function openElsewhere(q, { onAdd = null } = {}) {
  const add = onAdd ? `<button class="btn ghost wide aw-add" data-aw="add">${I.plus} J'ai trouvé une grille : l'ajouter</button>` : '';
  const sh = openSheet('Chercher ailleurs', `<label class="aw-q">${I.search}<input type="search" enterkeyhint="search" value="${esc(tidy(q))}" aria-label="Texte recherché" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></label>${elsewhereLinks(q)}${add}`);
  const input = sh.querySelector('.aw-q input');
  if (onAdd) sh.querySelector('[data-aw=add]').addEventListener('click', () => onAdd(tidy(input.value)));
  input.addEventListener('input', () => {
    const v = tidy(input.value);
    sh.querySelectorAll('.aw-row').forEach((a) => { a.href = SITES.find((s) => s.id === a.dataset.site).url(v); });
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  return sh;
}
