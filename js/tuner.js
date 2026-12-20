// tuner.js — accordeur guitare (micro)
import { $, esc, store, I, onLeave } from './ui.js';
import { PitchListener, Smoother, freqToMidi, noteOf, micError } from './pitch.js';
import { pluckNote } from './diagram.js';

export const TUNINGS = [
  { id: 'std', name: 'Standard', notes: [40, 45, 50, 55, 59, 64] },
  { id: 'dropd', name: 'Drop D', notes: [38, 45, 50, 55, 59, 64] },
  { id: 'half', name: '½ ton plus bas', notes: [39, 44, 49, 54, 58, 63] },
  { id: 'dadgad', name: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  { id: 'openg', name: 'Open G', notes: [38, 43, 50, 55, 59, 62] },
  { id: 'opend', name: 'Open D', notes: [38, 45, 50, 54, 57, 62] },
];

function gaugeSVG() {
  const cx = 150, cy = 152, r = 122;
  let ticks = '';
  for (let c = -50; c <= 50; c += 5) {
    const a = (c * 1.2 - 90) * Math.PI / 180;
    const big = c % 25 === 0;
    const r1 = r - (big ? 16 : 9);
    ticks += `<line x1="${(cx + r1 * Math.cos(a)).toFixed(1)}" y1="${(cy + r1 * Math.sin(a)).toFixed(1)}" x2="${(cx + r * Math.cos(a)).toFixed(1)}" y2="${(cy + r * Math.sin(a)).toFixed(1)}" class="${big ? 'tk big' : 'tk'}"/>`;
  }
  const arc = (c1, c2, rad) => {
    const a1 = (c1 * 1.2 - 90) * Math.PI / 180, a2 = (c2 * 1.2 - 90) * Math.PI / 180;
    return `M${(cx + rad * Math.cos(a1)).toFixed(1)} ${(cy + rad * Math.sin(a1)).toFixed(1)} A${rad} ${rad} 0 0 1 ${(cx + rad * Math.cos(a2)).toFixed(1)} ${(cy + rad * Math.sin(a2)).toFixed(1)}`;
  };
  return `<svg class="tn-gauge" viewBox="0 0 300 172" aria-hidden="true">
    <path d="${arc(-50, 50, r + 6)}" class="tn-arc"/>
    <path d="${arc(-5, 5, r + 6)}" class="tn-ok"/>
    ${ticks}
    <text x="${cx - 112}" y="${cy + 18}" class="tn-lab">−50</text><text x="${cx + 112}" y="${cy + 18}" class="tn-lab" text-anchor="end">+50</text>
    <g id="tnNeedle" class="tn-needle"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r + 4}"/><circle cx="${cx}" cy="${cy}" r="7"/></g>
  </svg>`;
}

export function showTuner(app, { tabbar }) {
  const st = {
    tuning: TUNINGS.find((t) => t.id === store.get('tuning', 'std')) || TUNINGS[0],
    a4: store.get('a4', 440),
    target: null,
    last: 0,
    okSince: 0,
  };
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row"><span style="width:40px"></span><div class="top-title">Accordeur</div><span style="width:40px"></span></div></header>
  <main class="tuner">
    <div class="tn-card" id="tnCard">
      <div class="tn-name"><span id="tnName">–</span><small id="tnOct"></small></div>
      <div class="tn-sol" id="tnSol">&nbsp;</div>
      ${gaugeSVG()}
      <div class="tn-cents" id="tnCents">&nbsp;</div>
      <div class="tn-hint" id="tnHint">Active le micro puis joue une corde à vide</div>
    </div>
    <div class="tn-strings" id="tnStr"></div>
    <div class="tn-mode"><button class="chip" id="tnAuto">Auto</button><span>Touche une corde pour l'entendre et la choisir</span></div>
    <div class="tn-act"><button class="btn wide" id="tnMic">${I.mic} Activer le micro</button></div>
    <div class="tn-set">
      <div class="lbl">Accordage</div>
      <div class="chips" id="tnTun">${TUNINGS.map((t) => `<button class="chip" data-tun="${t.id}">${esc(t.name)}</button>`).join('')}</div>
      <div class="lbl">Diapason</div>
      <div class="stepper"><button data-a4="-1" aria-label="Moins">${I.minus}</button><span id="tnA4"></span><button data-a4="1" aria-label="Plus">${I.plus}</button></div>
      <p class="note">Astuce : accorde toujours en montant vers la note (desserre un peu, puis resserre jusqu'au centre) : la corde tient mieux l'accord.</p>
    </div>
  </main>
  ${tabbar('tuner')}`;

  const smooth = new Smoother(5);
  let wake = null;
  const keepAwake = async () => { try { if ('wakeLock' in navigator && !wake) wake = await navigator.wakeLock.request('screen'); } catch (e) { wake = null; } };
  const sleep = () => { if (wake) { wake.release().catch(() => {}); wake = null; } };

  const renderStrings = () => {
    $('#tnStr').innerHTML = st.tuning.notes.map((m, i) => {
      const n = noteOf(m);
      return `<button class="tn-s ${st.target === i ? 'sel' : ''}" data-str="${i}"><b>${n.en}</b><small>${6 - i}</small></button>`;
    }).join('');
    $('#tnAuto').classList.toggle('on', st.target == null);
    document.querySelectorAll('[data-tun]').forEach((b) => b.classList.toggle('on', b.dataset.tun === st.tuning.id));
    $('#tnA4').textContent = `La = ${st.a4} Hz`;
  };
  renderStrings();

  const card = $('#tnCard');
  const show = (p) => {
    const now = performance.now();
    if (!p) {
      if (now - st.last > 1500) { card.classList.add('idle'); card.classList.remove('good'); smooth.reset(); }
      return;
    }
    st.last = now;
    card.classList.remove('idle');
    const m = smooth.push(freqToMidi(p.freq, st.a4));
    let tgt = st.target;
    if (tgt == null) {
      let best = 99;
      st.tuning.notes.forEach((n, i) => { const d = Math.abs(m - n); if (d < best) { best = d; tgt = i; } });
      if (best > 4.5) tgt = null;
    }
    const ref = tgt != null ? st.tuning.notes[tgt] : Math.round(m);
    const cents = (m - ref) * 100;
    const n = noteOf(ref);
    $('#tnName').textContent = n.en;
    $('#tnOct').textContent = n.oct;
    $('#tnSol').textContent = tgt != null ? `${n.fr} · corde ${6 - tgt}` : n.fr;
    const shown = Math.max(-50, Math.min(50, cents));
    $('#tnNeedle').style.transform = `rotate(${(shown * 1.2).toFixed(1)}deg)`;
    $('#tnCents').textContent = `${cents >= 0 ? '+' : '−'}${Math.abs(cents).toFixed(0)} cents · ${p.freq.toFixed(1)} Hz`;
    const hint = $('#tnHint');
    const good = Math.abs(cents) <= 4;
    if (good) { if (!st.okSince) st.okSince = now; } else st.okSince = 0;
    card.classList.toggle('good', good && now - st.okSince > 250);
    card.classList.toggle('far', Math.abs(cents) > 50);
    if (good) hint.textContent = 'Juste ✓';
    else if (Math.abs(cents) > 50) {
      const semi = Math.round(Math.abs(cents) / 100);
      hint.textContent = cents < 0 ? `Trop bas de ${semi} demi-ton${semi > 1 ? 's' : ''} : serre la corde` : `Trop haut de ${semi} demi-ton${semi > 1 ? 's' : ''} : desserre la corde`;
    } else hint.textContent = cents < 0 ? 'Un peu bas : serre la corde ↑' : 'Un peu haut : desserre la corde ↓';
    document.querySelectorAll('.tn-s').forEach((b, i) => b.classList.toggle('hit', i === tgt));
  };

  const listener = new PitchListener(show);
  const micBtn = $('#tnMic');
  const stop = () => { listener.stop(); sleep(); micBtn.classList.remove('ghost'); micBtn.innerHTML = `${I.mic} Activer le micro`; };
  micBtn.addEventListener('click', async () => {
    if (listener.on) { stop(); $('#tnHint').textContent = 'Micro arrêté'; return; }
    micBtn.disabled = true;
    try {
      await listener.start();
      keepAwake();
      micBtn.classList.add('ghost');
      micBtn.innerHTML = `${I.stop} Arrêter le micro`;
      $('#tnHint').textContent = 'Joue une corde à vide…';
    } catch (e) {
      $('#tnHint').textContent = micError(e);
    }
    micBtn.disabled = false;
  });

  $('main.tuner').addEventListener('click', (e) => {
    const s = e.target.closest('[data-str]');
    if (s) {
      const i = +s.dataset.str;
      st.target = i;
      pluckNote(st.tuning.notes[i]);
      renderStrings();
      return;
    }
    if (e.target.closest('#tnAuto')) { st.target = null; renderStrings(); return; }
    const t = e.target.closest('[data-tun]');
    if (t) { st.tuning = TUNINGS.find((x) => x.id === t.dataset.tun) || TUNINGS[0]; store.set('tuning', st.tuning.id); st.target = null; renderStrings(); return; }
    const a = e.target.closest('[data-a4]');
    if (a) { st.a4 = Math.max(430, Math.min(450, st.a4 + +a.dataset.a4)); store.set('a4', st.a4); renderStrings(); }
  });

  const vis = () => { if (document.visibilityState === 'hidden' && listener.on) { stop(); $('#tnHint').textContent = 'Micro arrêté : touche « Activer le micro » pour reprendre'; } };
  document.addEventListener('visibilitychange', vis);
  onLeave(() => { stop(); document.removeEventListener('visibilitychange', vis); });
}
