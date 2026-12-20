// practice.js — exercices du jour et programme de la semaine
import { $, esc, store, I, onLeave, openSheet, toast, today } from './ui.js';
import { parseChordName, makeVoicing, voicingsFor, mod12, normQ, TUNING } from './music.js';
import { diagramSVG, strum, audioCtx } from './diagram.js';
import { PitchListener, freqToMidi, noteOf, micError } from './pitch.js';
import { songChords } from './parser.js';
import { songStore } from './db.js';

// ---------------------------------------------------------------------------
// Accords utilisés dans les exercices : cases (grave -> aigu), doigts, barré
// ---------------------------------------------------------------------------
const CH = {
  Em: ['022000', '023000'], Am: ['x02210', '002310'], C: ['x32010', '032010'], G: ['320003', '210003'],
  D: ['xx0232', '000132'], E: ['022100', '023100'], A: ['x02220', '001230'], Dm: ['xx0231', '000231'],
  Fmaj7: ['xx3210', '003210'], 'F·': ['xx3211', '003211', 1], F: ['133211', '134211', 1], Bm: ['x24432', '013421', 2],
  G7: ['320001', '320001'], D7: ['xx0212', '000213'], A7: ['x02020', '002030'], E7: ['020100', '020100'], C7: ['x32310', '032410'],
  Cmaj7: ['x32000', '032000'], Amaj7: ['x02120', '002130'], Dmaj7: ['xx0222', '000123'],
  Am7: ['x02010', '002010'], Em7: ['020000', '020000'], Dm7: ['xx0211', '000211', 1],
  Cadd9: ['x32033', '021034'], Dsus2: ['xx0230', '000130'], Asus2: ['x02200', '001200'],
};
const LABEL = { 'F·': 'F (petit barré)' };
const SYMBOL = (n) => (n === 'F·' ? 'F' : n);

function voicing(name) {
  const c = CH[name];
  if (c) {
    const frets = [...c[0]].map((x) => (x === 'x' ? -1 : +x));
    const fingers = [...c[1]].map((x) => (x === 'x' ? 0 : +x));
    return makeVoicing(frets, fingers, 'ex', c[2] ?? undefined);
  }
  const ch = parseChordName(name);
  return ch ? voicingsFor(ch, 0)[0] : null;
}
const lefty = () => !!(store.get('settings', {}) || {}).lefty;
const chordCard = (name, cls = '') => {
  const v = voicing(name);
  return `<button class="pc-ch ${cls}" data-strum="${esc(name)}"><div class="nm">${esc(LABEL[name] || name)}</div>${v ? diagramSVG(v, { lefty: lefty() }) : ''}</button>`;
};

/** Tablature à partir d'une suite de notes [corde (0 = Mi grave), case] */
function tabOf(steps) {
  const names = ['E', 'A', 'D', 'G', 'B', 'e'];
  const lines = names.map((n) => n + '|-');
  for (const [s, f] of steps) {
    const w = String(f).length;
    for (let i = 0; i < 6; i++) lines[i] += (i === s ? String(f) : '-'.repeat(w)) + '--';
  }
  return lines.map((l) => l + '|').reverse().join('\n');
}

const STRING_NAME = ['6e corde (Mi grave)', '5e corde (La)', '4e corde (Ré)', '3e corde (Sol)', '2e corde (Si)', '1re corde (Mi aigu)'];

// ---------------------------------------------------------------------------
// Les exercices
// ---------------------------------------------------------------------------
const PENTA = [[0, 5], [0, 8], [1, 5], [1, 7], [2, 5], [2, 7], [3, 5], [3, 7], [4, 5], [4, 8], [5, 5], [5, 8]];
const change = (a, b, goal) => ({
  t: 'change', title: `Défi 1 minute : ${a} ↔ ${b}`, min: 3, pair: [a, b], goal,
  text: "Change d'accord le plus de fois possible en 1 minute. Touche le grand bouton à chaque changement réussi.",
  tips: ["La précision d'abord : un accord propre vaut mieux que deux rapides.", 'Gratte une fois à chaque changement pour vérifier que tout sonne.'],
});

export const EX = {
  posture: {
    t: 'info', title: 'Bien tenir la guitare', min: 3,
    text: 'Une bonne position évite la fatigue et rend les accords plus faciles.',
    tips: ['Assis, la guitare sur la cuisse droite, le dos droit.', 'Main gauche : pouce derrière le manche, doigts arrondis comme une pince.', 'Appuie juste derrière la frette (pas dessus) : moins de force, son plus propre.', "Main droite : médiator entre le pouce et l'index, poignet souple.", 'Garde les ongles de la main gauche courts.'],
  },
  accorder: {
    t: 'info', title: 'Accorder ta guitare', min: 2,
    text: "À faire au début de chaque séance : une guitare juste, c'est la moitié du travail.",
    tips: ["Ouvre l'accordeur et active le micro.", "Joue une corde à vide et tourne la mécanique jusqu'à ce que l'aiguille soit au centre (vert).", 'Fais les 6 cordes, puis vérifie une deuxième fois.'],
    action: { label: "Ouvrir l'accordeur", href: '#/accordeur' },
  },
  cordes: {
    t: 'notes', title: 'Les 6 cordes à vide', min: 3, notes: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]],
    text: 'Joue chaque corde à vide, de la plus grave à la plus aiguë. Le micro vérifie la note.',
    tips: ['De la plus grave à la plus aiguë : Mi, La, Ré, Sol, Si, Mi (E A D G B E).'],
  },
  spider1: {
    t: 'tab', title: 'Échauffement 1-2-3-4', min: 4, bpm: 60, tabs: [{ label: 'Sur chaque corde', steps: [[0, 1], [0, 2], [0, 3], [0, 4]] }],
    text: 'Un doigt par case : index case 1, majeur case 2, annulaire case 3, auriculaire case 4. Une note par clic.',
    tips: ["Fais la corde 6, puis 5, 4… jusqu'à la 1, puis redescends.", 'Garde les doigts près des cordes, sans les lever haut.', "Quand c'est propre deux fois de suite, monte le tempo de 5."],
  },
  spider2: {
    t: 'tab', title: 'Échauffement 1-3-2-4', min: 4, bpm: 60, tabs: [{ label: 'Sur chaque corde', steps: [[0, 1], [0, 3], [0, 2], [0, 4]] }],
    text: "Même principe, dans le désordre : les doigts deviennent indépendants. Une note par clic.",
    tips: ['Corde 6 vers corde 1, puis retour.', 'Lentement et régulier : la vitesse viendra toute seule.'],
  },
  em: { t: 'chords', title: 'Premier accord : Mi mineur (Em)', min: 5, chords: ['Em'], text: 'Doigt 2 case 2 de la corde de La, doigt 3 case 2 de la corde de Ré. Gratte les 6 cordes.', tips: ['Joue les cordes une par une : chacune doit sonner clairement.', 'Si une corde est étouffée, arrondis davantage les doigts.', "Pose et retire l'accord 10 fois, sans regarder à la fin."] },
  am: { t: 'chords', title: 'La mineur (Am)', min: 5, chords: ['Am'], text: 'Doigt 1 case 1 (Si), doigt 2 case 2 (Ré), doigt 3 case 2 (Sol). Ne gratte pas la 6e corde.', tips: ['Gratte à partir de la 5e corde (La à vide).', "Pose les trois doigts en même temps, d'un seul geste."] },
  c: { t: 'chords', title: 'Do majeur (C)', min: 5, chords: ['C'], text: 'Doigt 3 case 3 (La), doigt 2 case 2 (Ré), doigt 1 case 1 (Si). Gratte à partir de la 5e corde.', tips: ['De Am à C, seul le doigt 3 bouge : de la corde de Sol case 2 à la corde de La case 3.', 'Le Mi aigu doit sonner : ne le touche pas avec le doigt 1.'] },
  g: { t: 'chords', title: 'Sol majeur (G)', min: 5, chords: ['G'], text: 'Doigt 2 case 3 (Mi grave), doigt 1 case 2 (La), doigt 3 case 3 (Mi aigu). Gratte les 6 cordes.', tips: ['Les trois cordes du milieu sont à vide : garde les doigts bien arrondis.'] },
  d: { t: 'chords', title: 'Ré majeur (D)', min: 5, chords: ['D'], text: 'Un triangle : doigt 1 case 2 (Sol), doigt 3 case 3 (Si), doigt 2 case 2 (Mi aigu). Gratte seulement les 4 cordes aiguës.', tips: ['Commence à gratter sur la corde de Ré (4e) à vide.'] },
  e: { t: 'chords', title: 'Mi majeur (E)', min: 5, chords: ['E'], text: 'Comme Em, plus le doigt 1 case 1 de la corde de Sol. Gratte les 6 cordes.', tips: ['Passe de Em à E en ajoutant seulement le doigt 1.'] },
  a: { t: 'chords', title: 'La majeur (A)', min: 5, chords: ['A'], text: 'Doigts 1, 2, 3 côte à côte, case 2, sur Ré, Sol et Si. Gratte à partir de la 5e corde.', tips: ['Si tes doigts sont trop serrés, mets-les un peu en biais.', 'Le Mi aigu doit sonner à vide.'] },
  dm: { t: 'chords', title: 'Ré mineur (Dm)', min: 5, chords: ['Dm'], text: 'Doigt 2 case 2 (Sol), doigt 3 case 3 (Si), doigt 1 case 1 (Mi aigu). Gratte les 4 cordes aiguës.', tips: ['Compare avec D : seule la note sur le Mi aigu change.'] },
  fmaj7: { t: 'chords', title: 'Un F facile : Fmaj7', min: 4, chords: ['Fmaj7'], text: 'Doigt 3 case 3 (Ré), doigt 2 case 2 (Sol), doigt 1 case 1 (Si), Mi aigu à vide. Gratte les 4 cordes aiguës.', tips: ["C'est presque la forme de C, décalée d'une corde : un bon pas vers le vrai F."] },
  fpetit: { t: 'chords', title: 'Le petit barré : F', min: 5, chords: ['F·'], text: "Comme Fmaj7, mais le doigt 1 se couche sur les cordes de Si et de Mi aigu, case 1.", tips: ["Couche l'index légèrement sur le côté, côté pouce : c'est plus solide.", 'Gratte les 4 cordes aiguës seulement.'] },
  f: { t: 'chords', title: 'Le vrai F (barré)', min: 6, chords: ['F'], text: "La forme de E, décalée d'une case, avec l'index à plat sur les 6 cordes en case 1.", tips: ['Le pouce derrière le manche, à peu près en face du majeur.', "Tire légèrement le bras vers toi plutôt que de serrer fort avec la main.", "Si c'est trop dur, reviens au petit barré : on y revient demain."] },
  bm: { t: 'chords', title: 'Si mineur (Bm)', min: 5, chords: ['Bm'], text: "Barré case 2 à partir de la corde de La, forme de Am au-dessus (cases 3 et 4).", tips: ['Ne gratte pas le Mi grave.', 'Version facile en attendant : seulement les 4 cordes aiguës (x x 4 4 3 2).'] },
  sept: { t: 'chords', title: 'Les accords de 7e', min: 6, chords: ['G7', 'D7', 'A7', 'E7', 'C7'], text: 'Un peu de tension, qui donne envie de revenir à l\'accord principal : G7 appelle C, D7 appelle G…', tips: ['Touche chaque diagramme pour l\'entendre.', 'Enchaîne G7 → C et D7 → G pour sentir la résolution.'] },
  maj7: { t: 'chords', title: 'Les accords maj7', min: 6, chords: ['Cmaj7', 'Fmaj7', 'Amaj7', 'Dmaj7'], text: 'Doux et rêveurs, très présents dans la musique malgache.', tips: ['Cmaj7 = C sans le doigt 1. Facile !'] },
  m7: { t: 'chords', title: 'Les accords m7', min: 5, chords: ['Am7', 'Em7', 'Dm7'], text: 'Des accords mineurs plus doux, idéaux pour les ballades.', tips: ['Am7 = Am sans le doigt 3.'] },
  add9: { t: 'chords', title: 'add9 et sus2 : le son ouvert', min: 5, chords: ['Cadd9', 'Dsus2', 'Asus2'], text: 'On ajoute ou on remplace une note : le son devient plus aérien.', tips: ['Asus2 et Dsus2 : retire un doigt de A ou de D et écoute la différence.'] },
  ch_em_am: change('Em', 'Am', 30),
  ch_am_c: change('Am', 'C', 40),
  ch_c_g: change('C', 'G', 30),
  ch_g_d: change('G', 'D', 30),
  ch_d_em: change('D', 'Em', 30),
  ch_g_em: change('G', 'Em', 35),
  ch_e_am: change('E', 'Am', 40),
  ch_a_d: change('A', 'D', 35),
  ch_dm_am: change('Dm', 'Am', 35),
  ch_a_e: change('A', 'E', 35),
  ch_c_fmaj7: change('C', 'Fmaj7', 35),
  ch_c_f: change('C', 'F', 25),
  ch_f_g: change('F', 'G', 25),
  ch_am_f: change('Am', 'F', 25),
  ch_bm_g: change('Bm', 'G', 25),
  ch_g7_c: change('G7', 'C', 35),
  ch_cmaj7_fmaj7: change('Cmaj7', 'Fmaj7', 40),
  ch_am7_dm7: change('Am7', 'Dm7', 35),
  strum1: { t: 'strum', title: 'Rythme 1 : quatre coups vers le bas', min: 4, pat: 'D-D-D-D-', prog: ['Em', 'Em', 'Am', 'Am'], bpm: 60, text: "Un coup vers le bas sur chaque clic. Change d'accord toutes les deux mesures.", tips: ['Gratte avec le poignet, pas avec tout le bras.', "Prépare l'accord suivant pendant le dernier coup."] },
  strum2: { t: 'strum', title: 'Rythme 2 : bas, bas-haut', min: 4, pat: 'D-DUD-DU', prog: ['G', 'C', 'D', 'G'], bpm: 65, text: 'Le bras descend sur les temps (1 2 3 4) et remonte sur les « et ».', tips: ['Le bras bouge sans arrêt, même quand il ne touche pas les cordes.'] },
  strum3: { t: 'strum', title: 'Rythme 3 : le plus courant', min: 5, pat: 'D-DU-UDU', prog: ['G', 'D', 'Em', 'C'], bpm: 70, text: 'Bas, bas-haut, (vide) haut-bas-haut. Le « · » est un aller-retour dans le vide.', tips: ['Dis-le à voix haute : « 1, 2 et, et 4 et ».', 'La régularité compte plus que la vitesse.'] },
  strum3b: { t: 'strum', title: 'Rythme 3, un peu plus vite', min: 4, pat: 'D-DU-UDU', prog: ['C', 'G', 'Am', 'Em'], bpm: 80, text: 'Même rythme, autre enchaînement, tempo un peu plus rapide.', tips: ['Si ça accroche, redescends de 10 et remonte petit à petit.'] },
  strum4: { t: 'strum', title: 'Rythme 3 avec A, D, E', min: 4, pat: 'D-DU-UDU', prog: ['A', 'D', 'E', 'A'], bpm: 75, text: 'Le même rythme sur tes nouveaux accords.', tips: ["Anticipe : le doigt qui ne bouge pas sert d'appui."] },
  strum5: { t: 'strum', title: 'Am – F – C – G', min: 5, pat: 'D-DU-UDU', prog: ['Am', 'F', 'C', 'G'], bpm: 70, text: "L'enchaînement de milliers de chansons, avec le barré.", tips: ['Le petit barré (F des 4 cordes aiguës) est accepté !'] },
  strum7: { t: 'strum', title: 'Couleurs en rythme', min: 4, pat: 'D-DU-UDU', prog: ['Cmaj7', 'Fmaj7', 'Cmaj7', 'G7'], bpm: 75, text: 'Le rythme 3 sur des accords maj7 et 7e.', tips: ['Écoute comme G7 donne envie de revenir à C.'] },
  s68: { t: 'strum', title: 'Le ternaire (6/8)', min: 5, meter: 68, pat: 'D-UD-U', prog: ['Am', 'Dm', 'E', 'Am'], bpm: 120, text: 'On compte 1-2-3-4-5-6, avec un accent sur 1 et 4. Ce balancement est très présent dans la musique malgache.', tips: ['Bas sur 1, haut sur 3, bas sur 4, haut sur 6.', "Accentue le 1 et le 4 : c'est ce qui fait balancer."] },
  chuck: { t: 'strum', title: 'Le coup étouffé (« tchak »)', min: 5, pat: 'D-XUD-XU', prog: ['G', 'Em', 'C', 'D'], bpm: 75, text: 'Sur les temps 2 et 4 (X), pose la paume de la main droite sur les cordes en frappant : ça fait « tchak ».', tips: ['La main gauche garde l\'accord : seul le son est coupé.', "Exagère au début, puis rends-le plus léger."] },
  gamme_do: {
    t: 'notes', title: 'La gamme de Do (C majeur)', min: 4, notes: [[1, 3], [2, 0], [2, 2], [2, 3], [3, 0], [3, 2], [4, 0], [4, 1]],
    text: 'Do Ré Mi Fa Sol La Si Do en position ouverte. Le micro valide chaque note.',
    tips: ['Doigt 3 pour la case 3, doigt 2 pour la case 2, doigt 1 pour la case 1.', "Une fois à l'aise, joue-la avec le métronome à 60."],
  },
  capo: {
    t: 'info', title: 'Le capo', min: 3,
    text: 'Le capo raccourcit toutes les cordes : avec le capo en case 2, la forme de G sonne comme un A. Tu gardes des formes faciles, dans la bonne tonalité.',
    tips: ['Dans une chanson, touche « Capo » : l\'app propose les positions les plus faciles et recalcule les accords.', 'Place le capo juste derrière la frette, bien droit.'],
  },
  barre_ex: {
    t: 'info', title: 'Exercice du barré', min: 3,
    text: "Pose l'index à plat sur les 6 cordes en case 5. Gratte une corde à la fois et ajuste jusqu'à ce que chacune sonne. Puis case 3, puis case 1.",
    tips: ["Roule légèrement l'index sur le côté (côté pouce) : il est plus dur.", "Le pouce derrière le manche, en face de l'index.", 'Relâche entre chaque essai : on ne force pas en continu.'],
  },
  pima: {
    t: 'info', title: 'Les doigts de la main droite', min: 2,
    text: 'p = pouce (cordes 6, 5, 4 : les basses), i = index (corde 3), m = majeur (corde 2), a = annulaire (corde 1).',
    tips: ['Le pouce joue vers le bas, les doigts tirent vers la paume.', 'Le poignet reste souple, la main ne bouge presque pas.'],
  },
  arp1: { t: 'tab', title: 'Arpège p-i-m-a sur C', min: 5, bpm: 60, tabs: [{ label: 'C', steps: [[1, 3], [3, 0], [4, 1], [5, 0]] }], text: 'Pouce sur la basse (corde 5), puis index (Sol), majeur (Si), annulaire (Mi aigu). Une note par clic.', tips: ["Garde l'accord de C posé pendant tout l'arpège.", 'Puis même chose sur Am (basse corde 5), G et Em (basse corde 6).'] },
  arp2: { t: 'tab', title: 'Arpège aller-retour sur Am', min: 5, bpm: 65, tabs: [{ label: 'Am', steps: [[1, 0], [3, 2], [4, 1], [5, 0], [4, 1], [3, 2]] }], text: 'p-i-m-a-m-i : on monte puis on redescend, sans s\'arrêter.', tips: ["Enchaîne sur C, puis reviens sur Am."] },
  travis: { t: 'tab', title: 'Basse alternée (picking)', min: 5, bpm: 60, tabs: [{ label: 'C', steps: [[1, 3], [4, 1], [2, 2], [3, 0], [1, 3], [4, 1], [2, 2], [3, 0]] }], text: "Le pouce alterne entre la corde 5 et la corde 4 ; l'index et le majeur jouent entre les basses.", tips: ['Travaille d\'abord le pouce seul : 5-4-5-4, bien régulier.', 'Puis ajoute les doigts.'] },
  arp_prog: { t: 'tab', title: 'Arpèges : Am – C – G – Em', min: 5, bpm: 70, tabs: [{ label: 'Am · C', steps: [[1, 0], [3, 2], [4, 1], [5, 0], [1, 3], [3, 0], [4, 1], [5, 0]] }, { label: 'G · Em', steps: [[0, 3], [3, 0], [4, 0], [5, 3], [0, 0], [3, 0], [4, 0], [5, 0]] }], text: 'p-i-m-a sur chaque accord, un accord par mesure.', tips: ["Change d'accord pendant la dernière note (a)."] },
  penta: { t: 'tab', title: 'Gamme pentatonique de La mineur', min: 5, bpm: 60, tabs: [{ label: 'Cordes 6 à 4', steps: PENTA.slice(0, 6) }, { label: 'Cordes 3 à 1', steps: PENTA.slice(6) }], text: 'Index case 5, annulaire case 7, auriculaire case 8. Monte puis redescends, une note par clic.', tips: ['La gamme de tous les solos : à connaître par cœur.'] },
  penta_notes: { t: 'notes', title: 'La pentatonique au micro', min: 4, notes: PENTA, text: "Joue les notes de la gamme une par une : le micro te dit si c'est la bonne.", tips: ['Note de départ : La, case 5 de la corde 6.'] },
  impro: { t: 'tab', title: 'Improviser avec la pentatonique', min: 5, bpm: 70, tabs: [{ label: 'Cordes 6 à 4', steps: PENTA.slice(0, 6) }, { label: 'Cordes 3 à 1', steps: PENTA.slice(6) }], text: "Lance le métronome et joue les notes de la gamme dans l'ordre que tu veux. Termine tes phrases sur La (case 5).", tips: ['Joue peu de notes, avec des silences : ça sonne plus musical.', 'Répète une petite phrase en la changeant un peu.'] },
  song_easy: { t: 'song', title: 'Une chanson avec tes accords', min: 6, text: 'Des chansons de la liste que tu peux déjà jouer, avec le capo si besoin. Joue-en une lentement, du début à la fin.', tips: ["Ne t'arrête pas aux erreurs : garde le rythme, c'est le plus important."] },
  song_capo: { t: 'song', title: 'Une chanson avec le capo', min: 6, text: "Le capo indiqué te permet de jouer la chanson avec les formes que tu connais.", tips: ['Le capo est déjà réglé quand tu ouvres la chanson depuis ici.'] },
  song_arp: { t: 'song', title: 'Une chanson en arpèges', min: 6, text: "Choisis une chanson lente et joue-la avec l'arpège p-i-m-a au lieu de gratter.", tips: ['Un arpège par accord, puis deux quand tu es à l\'aise.'] },
};

export const WEEKS = [
  { title: 'Premiers pas', goal: 'Tenir la guitare, accorder, jouer Em et Am.', days: [['posture', 'accorder', 'cordes'], ['accorder', 'spider1', 'em'], ['spider1', 'em', 'am'], ['spider1', 'ch_em_am', 'strum1'], ['cordes', 'ch_em_am', 'strum1'], ['spider1', 'ch_em_am', 'strum1'], ['ch_em_am', 'strum1']] },
  { title: 'C, G et D', goal: 'Trois accords majeurs et le rythme bas / haut.', days: [['spider1', 'c', 'ch_am_c'], ['spider1', 'g', 'ch_c_g'], ['spider2', 'd', 'ch_g_d'], ['spider2', 'strum2', 'ch_c_g'], ['ch_g_d', 'ch_d_em', 'strum2'], ['spider2', 'ch_c_g', 'strum2'], ['song_easy']] },
  { title: 'Rythme et premières chansons', goal: 'Le rythme le plus courant et tes premières chansons.', days: [['spider2', 'strum3', 'ch_g_d'], ['strum3', 'ch_g_em', 'song_easy'], ['gamme_do', 'strum3b'], ['ch_d_em', 'strum3', 'song_easy'], ['gamme_do', 'strum3b', 'song_easy'], ['ch_c_g', 'ch_g_d', 'strum3'], ['song_easy']] },
  { title: 'E, A, Dm et le capo', goal: 'Trois nouveaux accords et le capo.', days: [['e', 'ch_e_am', 'strum3'], ['a', 'ch_a_d', 'strum4'], ['dm', 'ch_dm_am', 'ch_a_e'], ['capo', 'song_capo'], ['strum4', 'ch_a_e', 'song_capo'], ['ch_a_d', 'ch_dm_am', 'song_capo'], ['song_capo']] },
  { title: 'Le barré : F et Bm', goal: 'Passer du F facile au vrai barré.', days: [['fmaj7', 'ch_c_fmaj7'], ['fpetit', 'barre_ex', 'ch_c_fmaj7'], ['barre_ex', 'f', 'ch_c_f'], ['bm', 'ch_bm_g', 'ch_f_g'], ['ch_am_f', 'strum5', 'song_easy'], ['barre_ex', 'ch_c_f', 'ch_bm_g'], ['strum5', 'song_easy']] },
  { title: 'Arpèges', goal: 'Jouer avec les doigts : arpèges et basse alternée.', days: [['pima', 'arp1'], ['arp1', 'arp2'], ['arp2', 'travis'], ['travis', 'arp_prog'], ['arp_prog', 'song_arp'], ['arp2', 'travis', 'ch_c_f'], ['song_arp']] },
  { title: 'Couleurs : 7e, maj7, add9', goal: 'Les accords « colorés » de la musique malgache.', days: [['sept', 'ch_g7_c'], ['maj7', 'ch_cmaj7_fmaj7'], ['m7', 'ch_am7_dm7'], ['add9', 'strum7'], ['strum7', 'song_easy'], ['ch_cmaj7_fmaj7', 'ch_g7_c', 'strum7'], ['song_easy']] },
  { title: 'Groove et mélodie', goal: 'Rythme ternaire, coup étouffé et pentatonique.', days: [['s68'], ['s68', 'chuck'], ['chuck', 'penta'], ['penta', 'penta_notes'], ['penta_notes', 'impro'], ['s68', 'chuck', 'penta'], ['song_easy']] },
];

// ---------------------------------------------------------------------------
// Progression (enregistrée sur le téléphone, incluse dans la sauvegarde)
// ---------------------------------------------------------------------------
const blank = () => ({ w: 0, d: 0, mastered: {}, reps: {}, best: {}, bpm: {}, log: {}, days: {} });
let P = Object.assign(blank(), store.get('practice', {}) || {});
const save = () => store.set('practice', P);
export const practiceData = () => store.get('practice', null);
export function importPractice(data) {
  if (!data || typeof data !== 'object') return;
  const cur = P;
  const merged = Object.assign(blank(), data);
  for (const k of ['mastered', 'reps', 'best', 'bpm', 'days']) merged[k] = Object.assign({}, data[k] || {}, cur[k] || {});
  merged.log = Object.assign({}, data.log || {});
  for (const [d, m] of Object.entries(cur.log || {})) merged.log[d] = Math.max(m, merged.log[d] || 0);
  if (cur.w * 7 + cur.d > merged.w * 7 + merged.d) { merged.w = cur.w; merged.d = cur.d; }
  P = merged; save();
}

const dayItems = (w, d) => (WEEKS[w] && WEEKS[w].days[d] ? WEEKS[w].days[d] : []).filter((id) => !P.mastered[id]);
function nextPointer(w, d) {
  let ww = w, dd = d + 1;
  while (ww < WEEKS.length) {
    if (dd >= 7) { ww++; dd = 0; continue; }
    if (dayItems(ww, dd).length) return [ww, dd];
    dd++;
  }
  return [WEEKS.length, 0];
}
function normalize() {
  let guard = 0;
  while (P.w < WEEKS.length && !dayItems(P.w, P.d).length && guard++ < 80) [P.w, P.d] = nextPointer(P.w, P.d);
}
function streak() {
  let n = 0;
  const d = new Date();
  if (!P.log[today(d)]) d.setDate(d.getDate() - 1);
  while (P.log[today(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weekDays() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d); x.setDate(d.getDate() + i);
    const k = today(x);
    return { k, min: P.log[k] || 0, now: k === today() };
  });
}
function knownChords() {
  const set = new Set();
  for (const [id, e] of Object.entries(EX)) {
    if (!(P.mastered[id] || P.reps[id])) continue;
    for (const n of e.chords || e.pair || e.prog || []) set.add(SYMBOL(n));
  }
  return set;
}
const TYPE_ICON = { info: I.info, chords: I.grid, change: I.clock, strum: I.metro, tab: I.lyrics, notes: I.mic, song: I.music };
const minutesOf = (ids) => ids.reduce((s, id) => s + (EX[id] ? EX[id].min : 0), 0);

// ---------------------------------------------------------------------------
// Chansons jouables avec les accords connus (formes, avec capo si besoin)
// ---------------------------------------------------------------------------
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const triad = (q) => { if (/dim|aug|b5/.test(q)) return null; return /^m(?!aj)/.test(q) ? 'm' : ''; };
const keyOf = (n) => { const c = parseChordName(n); return c ? `${c.r}|${normQ(c.q)}` : null; };
const nameOfKey = (k) => { const [r, q] = k.split('|'); return NAMES[+r] + q; };

export async function playableSongs(known = knownChords()) {
  const keys = new Set([...known].map(keyOf).filter(Boolean));
  if (!keys.size) return { list: [], lib: 0 };
  let recs = [];
  try { recs = await songStore.all(); } catch (e) { recs = []; }
  const list = [];
  for (const r of recs) {
    const song = r && r.song;
    if (!song || !Array.isArray(song.lines)) continue;
    const chords = songChords(song);
    if (!chords.length || chords.length > 10) continue;
    let best = null;
    for (let capo = 0; capo <= 7; capo++) {
      const shift = (song.capo || 0) - capo;
      let simp = 0, ok = true;
      const shapes = new Set();
      for (const ch of chords) {
        const r0 = mod12(ch.r + shift), q = normQ(ch.q);
        if (ch.b != null) simp++;
        if (keys.has(`${r0}|${q}`)) { shapes.add(`${r0}|${q}`); continue; }
        const t = triad(q);
        if (t != null && keys.has(`${r0}|${t}`)) { simp++; shapes.add(`${r0}|${t}`); continue; }
        ok = false; break;
      }
      if (!ok) continue;
      const score = simp * 2 + capo * 0.35 + shapes.size * 0.1;
      if (!best || score < best.score) best = { capo, simp, score, shapes: [...shapes].map(nameOfKey) };
    }
    if (best) list.push({ id: r.id, title: song.title, artist: song.artist, ...best });
  }
  list.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title, 'fr'));
  return { list, lib: recs.length };
}

function songRows(list, max) {
  return list.slice(0, max).map((s) => `<button class="row" data-play="${s.id}" data-capo="${s.capo}"><div class="rx"><div class="rt">${esc(s.title)}</div><div class="ra">${s.capo ? `Capo ${s.capo} · ` : ''}${esc(s.shapes.join(', '))}${s.simp ? ' · version simplifiée' : ''}</div></div><span class="chev">${I.next}</span></button>`).join('');
}
function openPlayable(id, capo) {
  store.set('sp:' + id, { capo: +capo, tr: 0, acc: 'auto' });
  location.hash = '#/hira/' + id;
}

// ---------------------------------------------------------------------------
// Métronome (programmation audio précise)
// ---------------------------------------------------------------------------
class Metro {
  constructor({ bpm = 70, slots = 4, sub = 1, every = 1, accents = [0], onSlot = null } = {}) {
    Object.assign(this, { bpm, slots, sub, every, accents, onSlot, on: false });
  }
  start() {
    const ac = audioCtx();
    if (!ac) return false;
    this.on = true; this.n = 0; this.q = [];
    this.t = ac.currentTime + 0.12;
    this.timer = setInterval(() => this.sched(), 25);
    this.sched();
    const draw = () => {
      if (!this.on) return;
      this.raf = requestAnimationFrame(draw);
      const now = ac.currentTime;
      while (this.q.length && this.q[0].t <= now) { const e = this.q.shift(); if (this.onSlot) this.onSlot(e.s, e.bar); }
    };
    draw();
    return true;
  }
  sched() {
    const ac = audioCtx();
    if (!ac || !this.on) return;
    const dt = 60 / this.bpm / this.sub;
    while (this.t < ac.currentTime + 0.15) {
      const s = this.n % this.slots, bar = Math.floor(this.n / this.slots);
      if (s % this.every === 0) this.click(ac, this.t, s === 0 ? 2 : this.accents.includes(s) ? 1 : 0);
      this.q.push({ t: this.t, s, bar });
      this.t += dt; this.n++;
    }
  }
  click(ac, t, lvl) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square';
    o.frequency.value = lvl === 2 ? 1760 : lvl === 1 ? 1320 : 990;
    const peak = lvl === 2 ? 0.32 : lvl === 1 ? 0.22 : 0.15;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + 0.06);
  }
  stop() { this.on = false; clearInterval(this.timer); cancelAnimationFrame(this.raf); this.q = []; }
}

function metroBar(bpm, unit = '♩') {
  return `<div class="mt"><button class="mt-b" data-mt="-5">−5</button><button class="mt-b" data-mt="-1" aria-label="Moins">${I.minus}</button><div class="mt-v"><b data-bpm>${bpm}</b><small>${unit} / min</small></div><button class="mt-b" data-mt="1" aria-label="Plus">${I.plus}</button><button class="mt-b" data-mt="5">+5</button><button class="mt-go" data-mtgo aria-label="Lancer">${I.play}</button></div>`;
}
function wireMetro(box, metro, id, onStop) {
  const bpmEl = box.querySelector('[data-bpm]'), go = box.querySelector('[data-mtgo]');
  const set = (b) => { metro.bpm = Math.max(30, Math.min(240, b)); bpmEl.textContent = metro.bpm; if (id) { P.bpm[id] = metro.bpm; save(); } };
  box.querySelector('.mt').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mt]');
    if (b) { set(metro.bpm + +b.dataset.mt); return; }
    if (e.target.closest('[data-mtgo]')) {
      if (metro.on) { metro.stop(); go.innerHTML = I.play; go.classList.remove('on'); if (onStop) onStop(); } else if (metro.start()) { go.innerHTML = I.stop; go.classList.add('on'); }
    }
  });
  return () => metro.stop();
}

// ---------------------------------------------------------------------------
// Rendu des exercices (chaque fonction renvoie un nettoyage)
// ---------------------------------------------------------------------------
function tipsHTML(e) {
  return e.tips && e.tips.length ? `<ul class="pr-tips">${e.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
}

const MOUNT = {
  info(box, e) {
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p>${tipsHTML(e)}${e.action ? `<a class="btn ghost" href="${e.action.href}">${esc(e.action.label)}</a>` : ''}`;
  },
  chords(box, e) {
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p><div class="pc-grid ${e.chords.length === 1 ? 'one' : ''}">${e.chords.map((n) => chordCard(n)).join('')}</div><p class="pr-hint">Touche un diagramme pour l'entendre.</p>${tipsHTML(e)}`;
  },
  change(box, e, id) {
    const [a, b] = e.pair;
    const best = P.best[id] || 0;
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p>
      <div class="pc-pair">${chordCard(a)}<span class="pc-arrow">⇄</span>${chordCard(b)}</div>
      <div class="pc-clock"><b id="chT">1:00</b><span id="chN">0 changement</span></div>
      <button class="pc-tap" id="chTap">Commencer</button>
      <p class="pr-hint" id="chInfo">Record : ${best || '–'} · Objectif : ${e.goal} par minute</p>${tipsHTML(e)}`;
    let n = 0, end = 0, timer = 0;
    const tap = box.querySelector('#chTap');
    const upd = () => {
      const left = Math.max(0, end - Date.now());
      box.querySelector('#chT').textContent = `0:${String(Math.ceil(left / 1000)).padStart(2, '0')}`.replace('0:60', '1:00');
      box.querySelector('#chN').textContent = `${n} changement${n > 1 ? 's' : ''}`;
      if (end && left <= 0) {
        clearInterval(timer); end = 0;
        const rec = n > (P.best[id] || 0);
        if (rec) { P.best[id] = n; save(); }
        tap.textContent = 'Recommencer';
        tap.classList.remove('run');
        box.querySelector('#chInfo').textContent = `${rec ? 'Nouveau record ! ' : ''}${n} en 1 minute · record ${P.best[id] || n} · objectif ${e.goal}`;
        toast(n >= e.goal ? 'Objectif atteint 🎉' : `${n} changements : continue, ça vient !`);
      }
    };
    tap.addEventListener('click', () => {
      if (!end) { n = 0; end = Date.now() + 60000; tap.textContent = '+1'; tap.classList.add('run'); clearInterval(timer); timer = setInterval(upd, 200); upd(); return; }
      n++; upd();
    });
    return () => clearInterval(timer);
  },
  strum(box, e, id) {
    const six = e.meter === 68;
    const pat = [...e.pat];
    const counts = six ? ['1', '2', '3', '4', '5', '6'] : ['1', '&', '2', '&', '3', '&', '4', '&'];
    const sym = { D: '↓', U: '↑', X: '✕', '-': '·' };
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p>
      <div class="ps-prog">${e.prog.map((c, i) => `<span data-bar="${i}">${esc(c)}</span>`).join('')}</div>
      <div class="ps-pat ${six ? 'six' : ''}">${pat.map((p, i) => `<div class="ps-s ${p === '-' ? 'rest' : ''}" data-slot="${i}"><b>${sym[p] || '·'}</b><small>${counts[i]}</small></div>`).join('')}</div>
      ${metroBar(P.bpm[id] || e.bpm, six ? '♪' : '♩')}
      <div class="pc-grid small">${[...new Set(e.prog)].map((n) => chordCard(n)).join('')}</div>${tipsHTML(e)}`;
    const slots = box.querySelectorAll('.ps-s'), bars = box.querySelectorAll('[data-bar]');
    const clear = () => { slots.forEach((s) => s.classList.remove('on')); bars.forEach((b) => b.classList.remove('on')); };
    const metro = new Metro({
      bpm: P.bpm[id] || e.bpm, slots: pat.length, sub: six ? 1 : 2, every: six ? 1 : 2, accents: six ? [3] : [],
      onSlot: (s, bar) => {
        slots.forEach((x, i) => x.classList.toggle('on', i === s));
        const bi = bar % e.prog.length;
        bars.forEach((x, i) => x.classList.toggle('on', i === bi));
      },
    });
    return wireMetro(box, metro, id, clear);
  },
  tab(box, e, id) {
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p>${e.tabs.map((t) => `<div class="pt-lab">${esc(t.label)}</div><pre class="pt-tab">${esc(tabOf(t.steps))}</pre>`).join('')}
      ${metroBar(P.bpm[id] || e.bpm)}${tipsHTML(e)}`;
    const metro = new Metro({ bpm: P.bpm[id] || e.bpm, slots: 4 });
    return wireMetro(box, metro, id);
  },
  notes(box, e) {
    const targets = e.notes.map(([s, f]) => ({ s, f, m: TUNING[s] + f }));
    let i = 0, hold = 0;
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p>
      <div class="pn"><div class="pn-dots">${targets.map((_, k) => `<i data-k="${k}"></i>`).join('')}</div>
      <div class="pn-big" id="pnBig"></div><div class="pn-where" id="pnWhere"></div>
      <div class="pn-live" id="pnLive">Active le micro, puis joue la note</div></div>
      <div class="pn-act"><button class="btn" id="pnMic">${I.mic} Activer le micro</button><button class="btn ghost" id="pnNext">Note suivante</button></div>${tipsHTML(e)}`;
    const show = () => {
      box.querySelectorAll('.pn-dots i').forEach((d, k) => { d.className = k < i ? 'ok' : k === i ? 'cur' : ''; });
      if (i >= targets.length) {
        box.querySelector('#pnBig').textContent = '✓';
        box.querySelector('#pnWhere').textContent = 'Toutes les notes sont justes, bravo !';
        box.querySelector('#pnLive').textContent = 'Touche « Fait » pour continuer, ou recommence.';
        box.querySelector('#pnNext').textContent = 'Recommencer';
        return;
      }
      const t = targets[i], n = noteOf(t.m);
      box.querySelector('#pnBig').innerHTML = `${n.en}<small>${n.fr}</small>`;
      box.querySelector('#pnWhere').textContent = `${STRING_NAME[t.s]}, ${t.f ? `case ${t.f}` : 'à vide'}`;
    };
    const listener = new PitchListener((p) => {
      const live = box.querySelector('#pnLive');
      if (!p || i >= targets.length) { hold = 0; return; }
      const m = freqToMidi(p.freq);
      const t = targets[i].m;
      const n = noteOf(Math.round(m));
      const d = Math.min(Math.abs(m - t), Math.abs(m - t - 12), Math.abs(m - t + 12));
      live.textContent = `Entendu : ${n.en} (${n.fr})`;
      if (d < 0.45) {
        if (++hold >= 3) { hold = 0; i++; live.textContent = 'Bien ✓'; show(); }
      } else hold = 0;
    });
    const mic = box.querySelector('#pnMic');
    mic.addEventListener('click', async () => {
      if (listener.on) { listener.stop(); mic.innerHTML = `${I.mic} Activer le micro`; return; }
      try { await listener.start(); mic.innerHTML = `${I.stop} Arrêter le micro`; box.querySelector('#pnLive').textContent = "J'écoute…"; } catch (err) { box.querySelector('#pnLive').textContent = micError(err); }
    });
    box.querySelector('#pnNext').addEventListener('click', () => { i = i >= targets.length ? 0 : i + 1; hold = 0; show(); });
    show();
    return () => listener.stop();
  },
  song(box, e, id, ctx) {
    box.innerHTML = `<p class="pr-text">${esc(e.text)}</p><div class="pr-songs" id="prSongs"><div class="loading"><div class="spin"></div>Recherche des chansons…</div></div>${tipsHTML(e)}`;
    playableSongs().then(({ list, lib }) => {
      const out = box.querySelector('#prSongs');
      if (!out) return;
      if (list.length) { out.innerHTML = songRows(list, 12); return; }
      out.innerHTML = lib < 50
        ? `<p class="pr-hint">Pour trouver les chansons que tu peux jouer, télécharge d'abord les chansons sur ton téléphone.</p><button class="btn ghost" data-off>${I.offline} Télécharger les chansons</button>`
        : '<p class="pr-hint">Aucune chanson trouvée avec tes accords pour l\'instant : elles arrivent vite avec les semaines suivantes !</p>';
      const b = out.querySelector('[data-off]');
      if (b) b.addEventListener('click', () => ctx.openOffline());
    });
  },
};

// ---------------------------------------------------------------------------
// Écran principal « Pratique »
// ---------------------------------------------------------------------------
export function showPractice(app, ctx, parts = []) {
  if (parts[0] === 'seance') return showSession(app, ctx, parts);
  normalize(); save();
  const done = P.w >= WEEKS.length;
  const items = done ? [] : dayItems(P.w, P.d);
  const wk = WEEKS[Math.min(P.w, WEEKS.length - 1)];
  const days = weekDays(), weekMin = days.reduce((s, x) => s + x.min, 0), maxMin = Math.max(15, ...days.map((x) => x.min));
  const st = streak();
  const hero = done
    ? `<div class="pr-kicker">Programme terminé 🎉</div><h2>Bravo !</h2><p class="pr-goal">Tu as fait les ${WEEKS.length} semaines. Continue avec des séances libres : un mélange d'exercices chaque jour.</p><a class="btn wide" href="#/pratique/seance/libre">${I.play} Séance libre</a>`
    : `<div class="pr-kicker">Semaine ${P.w + 1} · Jour ${P.d + 1}</div><h2>${esc(wk.title)}</h2><p class="pr-goal">${esc(wk.goal)}</p>
       <ul class="pr-today">${items.map((id) => `<li>${TYPE_ICON[EX[id].t] || ''}<span>${esc(EX[id].title)}</span><small>${EX[id].min} min</small></li>`).join('')}</ul>
       <a class="btn wide" href="#/pratique/seance">${I.play} Commencer · ${minutesOf(items)} min</a>
       <button class="pr-link" data-pr="skipweek" data-w="${P.w}">Trop facile ? Passer à la semaine ${P.w + 2 > WEEKS.length ? 'suivante' : P.w + 2}</button>`;
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row"><span style="width:40px"></span><div class="top-title">Pratique</div><button class="ib" data-pr="metro" aria-label="Métronome">${I.metro}</button></div></header>
  <main class="prac">
    <section class="pr-hero">${hero}</section>
    <section class="pr-stats">
      <div class="pr-streak ${st ? 'on' : ''}">${I.flame}<div><b>${st} jour${st > 1 ? 's' : ''}</b><span>d'affilée</span></div></div>
      <div class="pr-week">${days.map((x, i) => `<div class="pr-day ${x.min ? 'on' : ''} ${x.now ? 'now' : ''}"><div class="bar"><i style="height:${x.min ? Math.max(14, Math.round((x.min / maxMin) * 100)) : 0}%"></i></div><span>${'LMMJVSD'[i]}</span></div>`).join('')}</div>
      <div class="pr-min"><b>${weekMin}</b> min cette semaine</div>
    </section>
    <section class="pr-tools">
      <a class="pr-tool" href="#/accordeur">${I.fork}<span>Accordeur</span></a>
      <button class="pr-tool" data-pr="metro">${I.metro}<span>Métronome</span></button>
      <button class="pr-tool" data-pr="songs">${I.music}<span>Chansons jouables</span></button>
    </section>
    <section class="pr-prog"><h3>Le programme · ${WEEKS.length} semaines</h3>
      ${WEEKS.map((w, wi) => {
        const nDone = w.days.filter((_, di) => P.days[`${wi}-${di}`] || !dayItems(wi, di).length).length;
        const cur = wi === P.w;
        return `<details class="pr-w ${cur ? 'cur' : ''}" ${cur ? 'open' : ''}><summary><span class="n">${wi + 1}</span><span class="t">${esc(w.title)}<small>${nDone}/7 jours</small></span><span class="chev">${I.next}</span></summary>
          <div class="pr-days">${w.days.map((d, di) => {
            const left = dayItems(wi, di), ok = P.days[`${wi}-${di}`] || !left.length;
            const here = cur && di === P.d;
            return `<a class="pr-dr ${ok ? 'ok' : ''} ${here ? 'here' : ''}" href="#/pratique/seance/${wi}/${di}"><span class="dn">${ok ? I.check : di + 1}</span><span class="dt">${esc(d.map((id) => EX[id].title.replace(/^Défi 1 minute : /, '1 min : ')).join(' · '))}</span></a>`;
          }).join('')}
          <button class="pr-link" data-pr="skipweek" data-w="${wi}">Je sais déjà : passer cette semaine</button></div></details>`;
      }).join('')}
      <button class="pr-link danger" data-pr="reset">Recommencer le programme depuis le début</button>
    </section>
  </main>
  ${ctx.tabbar('practice')}`;
  $('main.prac').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pr]');
    if (!b) return;
    const act = b.dataset.pr;
    if (act === 'metro') openMetronome();
    else if (act === 'songs') openSongs(ctx);
    else if (act === 'skipweek') {
      const w = +b.dataset.w;
      for (const d of WEEKS[w].days) for (const id of d) P.mastered[id] = 1;
      if (P.w <= w) { P.w = w + 1; P.d = 0; }
      normalize(); save();
      toast(w + 1 < WEEKS.length ? `Semaine ${w + 1} passée : place à la semaine ${w + 2}` : 'Programme passé');
      showPractice(app, ctx);
      window.scrollTo(0, 0);
    } else if (act === 'reset') {
      if (!confirm('Recommencer le programme ? Tes minutes et records sont gardés.')) return;
      P.w = 0; P.d = 0; P.mastered = {}; P.days = {}; save();
      showPractice(app, ctx);
      window.scrollTo(0, 0);
    }
  });
  $('#top [data-pr="metro"]').addEventListener('click', () => openMetronome());
}

function openSongs(ctx) {
  const sh = openSheet('Chansons jouables', '<div class="loading"><div class="spin"></div>Recherche…</div>');
  const known = knownChords();
  playableSongs(known).then(({ list, lib }) => {
    const sc = sh.querySelector('.sc');
    if (!sc) return;
    const head = `<p class="t2">Avec les accords que tu connais : <b>${esc([...known].join(', ') || 'aucun pour l\'instant')}</b>. Le capo indiqué est réglé automatiquement.</p>`;
    if (!known.size) { sc.innerHTML = head + '<p class="t2">Fais les premières séances de la semaine 1 : les chansons apparaîtront ici.</p>'; return; }
    if (lib < 50) { sc.innerHTML = head + `<p class="t2">Télécharge d'abord les chansons sur ton téléphone pour que je cherche dedans.</p><button class="btn ghost" data-off>${I.offline} Télécharger les chansons</button>`; sc.querySelector('[data-off]').addEventListener('click', () => ctx.openOffline()); return; }
    sc.innerHTML = head + (list.length ? `<div class="pr-songs">${songRows(list, 40)}</div>` : '<p class="t2">Aucune pour l\'instant : continue le programme !</p>');
  });
  sh.addEventListener('click', (e) => { const r = e.target.closest('[data-play]'); if (r) openPlayable(r.dataset.play, r.dataset.capo); });
}

function openMetronome() {
  const cfg = Object.assign({ bpm: 80, beats: 4 }, store.get('metro', {}));
  const sh = openSheet('Métronome', `
    <div class="ms">
      <div class="ms-dots" id="msDots"></div>
      <div class="ms-bpm"><button data-m="-1" aria-label="Moins">${I.minus}</button><div><b id="msB">${cfg.bpm}</b><small>battements / min</small></div><button data-m="1" aria-label="Plus">${I.plus}</button></div>
      <input type="range" id="msR" min="30" max="220" value="${cfg.bpm}" aria-label="Tempo">
      <div class="lbl">Temps par mesure</div>
      <div class="segm" id="msBeats">${[2, 3, 4, 6].map((b) => `<button data-b="${b}" class="${b === cfg.beats ? 'on' : ''}">${b}</button>`).join('')}</div>
      <div class="ms-row"><button class="btn ghost" id="msTap">Taper le tempo</button><button class="btn" id="msGo">${I.play} Lancer</button></div>
    </div>`, { onClose: () => metro.stop() });
  const dots = () => { sh.querySelector('#msDots').innerHTML = Array.from({ length: cfg.beats }, (_, i) => `<i data-d="${i}"></i>`).join(''); };
  dots();
  const metro = new Metro({
    bpm: cfg.bpm, slots: cfg.beats, accents: cfg.beats === 6 ? [3] : [],
    onSlot: (s) => sh.querySelectorAll('#msDots i').forEach((d, i) => d.classList.toggle('on', i === s)),
  });
  const set = (b) => { cfg.bpm = Math.max(30, Math.min(220, Math.round(b))); metro.bpm = cfg.bpm; sh.querySelector('#msB').textContent = cfg.bpm; sh.querySelector('#msR').value = cfg.bpm; store.set('metro', cfg); };
  sh.querySelector('#msR').addEventListener('input', (e) => set(+e.target.value));
  let taps = [];
  sh.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]');
    if (m) { set(cfg.bpm + +m.dataset.m); return; }
    const bb = e.target.closest('[data-b]');
    if (bb) {
      cfg.beats = +bb.dataset.b; store.set('metro', cfg);
      sh.querySelectorAll('[data-b]').forEach((x) => x.classList.toggle('on', x === bb));
      const was = metro.on; metro.stop();
      Object.assign(metro, { slots: cfg.beats, accents: cfg.beats === 6 ? [3] : [] });
      dots(); if (was) metro.start();
      return;
    }
    if (e.target.closest('#msTap')) {
      const now = performance.now();
      taps = taps.filter((t) => now - t < 2500); taps.push(now);
      if (taps.length >= 2) { const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); set(60000 / iv); }
      return;
    }
    const go = e.target.closest('#msGo');
    if (go) {
      if (metro.on) { metro.stop(); go.innerHTML = `${I.play} Lancer`; sh.querySelectorAll('#msDots i').forEach((d) => d.classList.remove('on')); } else if (metro.start()) go.innerHTML = `${I.stop} Arrêter`;
    }
  });
}

// ---------------------------------------------------------------------------
// Séance : les exercices du jour, un par un
// ---------------------------------------------------------------------------
function showSession(app, ctx, parts) {
  let w = null, d = null, items;
  const free = parts[1] === 'libre';
  if (free) {
    const pool = Object.keys(EX).filter((id) => EX[id].t !== 'info' && EX[id].t !== 'song');
    items = [];
    while (items.length < 3 && pool.length) items.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  } else if (parts.length >= 3 && WEEKS[+parts[1]] && WEEKS[+parts[1]].days[+parts[2]]) {
    w = +parts[1]; d = +parts[2];
    items = dayItems(w, d);
    if (!items.length) items = [...WEEKS[w].days[d]];
  } else {
    normalize();
    if (P.w >= WEEKS.length) { location.replace('#/pratique'); return; }
    w = P.w; d = P.d; items = dayItems(w, d);
  }
  const t0 = Date.now();
  let i = 0, finished = false, cleanup = null;
  const title = free ? 'Séance libre' : `Semaine ${w + 1} · Jour ${d + 1}`;

  const logTime = () => {
    const min = Math.min(90, Math.round((Date.now() - t0) / 60000));
    if (min >= 1) { const k = today(); P.log[k] = (P.log[k] || 0) + min; save(); }
    return min;
  };
  onLeave(() => { if (cleanup) cleanup(); if (!finished) logTime(); });

  const render = () => {
    if (cleanup) { cleanup(); cleanup = null; }
    const id = items[i], e = EX[id];
    app.innerHTML = `
    <header class="top sub" id="top"><div class="top-row">
      <a class="back" href="#/pratique">${I.back}<span>Pratique</span></a>
      <div class="top-title">${esc(title)}</div><span class="pr-count">${i + 1}/${items.length}</span>
    </div><div class="pr-progress"><i style="width:${Math.round((i / items.length) * 100)}%"></i></div></header>
    <main class="prac sess">
      <div class="pr-ex">
        <div class="pr-type">${TYPE_ICON[e.t] || ''}<span>${{ info: 'À savoir', chords: 'Accords', change: 'Changements', strum: 'Rythme', tab: 'Doigts', notes: 'Notes au micro', song: 'Chanson' }[e.t]} · ${e.min} min</span></div>
        <h2>${esc(e.title)}</h2>
        <div id="exBody"></div>
      </div>
    </main>
    <nav class="pr-bar">
      <button data-x="easy">Trop facile</button>
      <button data-x="skip">Plus tard</button>
      <button data-x="done" class="primary">${I.check} Fait</button>
    </nav>`;
    const box = $('#exBody');
    cleanup = MOUNT[e.t](box, e, id, ctx) || null;
    box.addEventListener('click', (ev) => {
      const c = ev.target.closest('[data-strum]');
      if (c) { const v = voicing(c.dataset.strum); if (v) strum(v.frets); }
      const r = ev.target.closest('[data-play]');
      if (r) openPlayable(r.dataset.play, r.dataset.capo);
    });
    document.querySelector('.pr-bar').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-x]');
      if (!b) return;
      if (b.dataset.x === 'done') P.reps[id] = (P.reps[id] || 0) + 1;
      if (b.dataset.x === 'easy') { P.mastered[id] = 1; toast('Noté : il ne reviendra plus'); }
      save();
      i++;
      if (i >= items.length) finish(); else { render(); window.scrollTo(0, 0); }
    });
  };

  const finish = () => {
    if (cleanup) { cleanup(); cleanup = null; }
    finished = true;
    const min = Math.max(1, logTime());
    if (min === 1 && !P.log[today()]) { P.log[today()] = 1; save(); }
    if (!free) {
      P.days[`${w}-${d}`] = today();
      if (w > P.w || (w === P.w && d >= P.d)) [P.w, P.d] = nextPointer(w, d);
      normalize(); save();
    }
    const st = streak();
    const nx = P.w < WEEKS.length ? dayItems(P.w, P.d) : [];
    app.innerHTML = `
    <header class="top sub" id="top"><div class="top-row"><a class="back" href="#/pratique">${I.back}<span>Pratique</span></a><div class="top-title">${esc(title)}</div><span style="width:72px"></span></div></header>
    <main class="prac">
      <section class="pr-hero pr-done">
        <div class="pr-big">🎉</div>
        <h2>Séance terminée</h2>
        <p class="pr-goal">${min} min de pratique · ${st} jour${st > 1 ? 's' : ''} d'affilée</p>
        ${nx.length ? `<p class="pr-next"><b>Prochaine séance :</b> semaine ${P.w + 1}, jour ${P.d + 1} · ${esc(nx.map((x) => EX[x].title).join(', '))}</p>` : '<p class="pr-next">Tu as terminé le programme : bravo !</p>'}
        <a class="btn wide" href="#/pratique">Retour à la pratique</a>
      </section>
    </main>
    ${ctx.tabbar('practice')}`;
    window.scrollTo(0, 0);
  };

  if (!items.length) { location.replace('#/pratique'); return; }
  render();
}
