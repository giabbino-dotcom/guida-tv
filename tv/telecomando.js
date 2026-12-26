// Navigazione con le frecce del telecomando LG.
const FRECCE = { 37: 'sinistra', 38: 'su', 39: 'destra', 40: 'giu' };
const OK = 13;
const INDIETRO = 461;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const ambito = () => $$('dialog').filter((d) => d.open).pop() || document.body;
const visibile = (n) => !n.disabled && n.getClientRects().length > 0;
const raggiungibili = () => $$('a[href], button, input, select', ambito()).filter((n) => !n.closest('.griglia') && visibile(n));

let ultimo = null; // posizione dell'ultimo elemento attivo, per ritrovarla se la pagina viene ridisegnata
let istante = null; // minuto della griglia da mantenere salendo e scendendo tra i canali

function vai(n) {
  if (!n) return false;
  // In sola lettura la tastiera del TV non si apre finché non si preme OK.
  if (n.type === 'search') n.readOnly = true;
  n.focus({ preventScroll: true });
  if (n.closest('.testata')) scrollTo(0, 0);
  n.scrollIntoView({ block: n.closest('.griglia') ? 'nearest' : 'center', inline: 'nearest' });
  ultimo = n.getBoundingClientRect();
  return true;
}

function piuVicino(da, verso, candidati) {
  const cx = (r) => (r.left + r.right) / 2;
  const cy = (r) => (r.top + r.bottom) / 2;
  let scelto = null;
  let minimo = Infinity;
  for (const n of candidati) {
    const r = n.getBoundingClientRect();
    const orizzontale = verso === 'sinistra' || verso === 'destra';
    const avanti = { destra: r.left - da.right, sinistra: da.left - r.right, giu: r.top - da.bottom, su: da.top - r.bottom }[verso];
    if (avanti < -4) continue;
    const scarto = orizzontale
      ? Math.max(0, r.top - da.bottom, da.top - r.bottom) : Math.max(0, r.left - da.right, da.left - r.right);
    if (orizzontale && scarto > 0) continue;
    const centro = orizzontale ? Math.abs(cy(r) - cy(da)) : Math.abs(cx(r) - cx(da));
    const costo = Math.max(0, avanti) + scarto * 3 + centro * 0.2;
    if (costo < minimo) { minimo = costo; scelto = n; }
  }
  return scelto;
}

// --- Griglia oraria: si segue l'orario, non la posizione sullo schermo ---
const da = (p) => Number(p.style.getPropertyValue('--da'));
const per = (p) => Number(p.style.getPropertyValue('--per'));
const programmi = (riga) => $$('.prog', riga);

function vaiProgramma(p) {
  const g = p.closest('.griglia');
  const riga = p.closest('.canale');
  p.focus({ preventScroll: true });
  const colonna = $('.marchio', riga).offsetWidth;
  const largo = g.clientWidth - colonna;
  const sinistra = p.offsetLeft - colonna;
  if (sinistra < g.scrollLeft || sinistra + Math.min(p.offsetWidth, largo * 0.6) > g.scrollLeft + largo) {
    g.scrollLeft = Math.max(0, sinistra - largo * 0.15);
  }
  const intestazione = $('.ore', g).offsetHeight;
  if (riga.offsetTop - intestazione < g.scrollTop) g.scrollTop = riga.offsetTop - intestazione;
  else if (riga.offsetTop + riga.offsetHeight > g.scrollTop + g.clientHeight) g.scrollTop = riga.offsetTop + riga.offsetHeight - g.clientHeight;
  const r = g.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) g.scrollIntoView({ block: 'end' });
  ultimo = p.getBoundingClientRect();
}

function nellaRiga(riga, minuto) {
  const tutti = programmi(riga);
  return tutti.find((p) => da(p) <= minuto && da(p) + per(p) > minuto) || tutti.find((p) => da(p) >= minuto) || tutti[tutti.length - 1];
}

function rigaVicina(riga, verso) {
  let r = riga;
  do r = verso === 'giu' ? r.nextElementSibling : r.previousElementSibling;
  while (r && !(r.classList.contains('canale') && $('.prog', r)));
  return r;
}

function entraGriglia() {
  const g = $('.griglia');
  const riga = g && $$('.canale', g).find((r) => $('.prog', r));
  if (!riga) return false;
  const lancetta = $('.lancetta', g);
  const passo = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--min'));
  istante = lancetta ? da(lancetta) : g.scrollLeft / passo + 5;
  vaiProgramma(nellaRiga(riga, istante));
  return true;
}

function muoviGriglia(p, verso) {
  const riga = p.closest('.canale');
  if (verso === 'destra' || verso === 'sinistra') {
    const tutti = programmi(riga);
    const altro = tutti[tutti.indexOf(p) + (verso === 'destra' ? 1 : -1)];
    if (altro) { istante = da(altro) + 1; vaiProgramma(altro); }
    return;
  }
  if (istante === null) istante = da(p) + 1;
  const altra = rigaVicina(riga, verso);
  if (altra) vaiProgramma(nellaRiga(altra, istante));
  else if (verso === 'su') vai(piuVicino($('.griglia').getBoundingClientRect(), 'su', raggiungibili()));
}

function muovi(verso) {
  const attivo = document.activeElement;
  if (!attivo || attivo === document.body || !ambito().contains(attivo)) { ritrova(); return; }
  if (attivo.classList.contains('prog')) { muoviGriglia(attivo, verso); return; }
  const prossimo = piuVicino(attivo.getBoundingClientRect(), verso, raggiungibili().filter((n) => n !== attivo));
  const g = ambito() === document.body && $('.griglia');
  if (verso === 'giu' && g && visibile(g)) {
    const limite = g.getBoundingClientRect().top;
    if ((!prossimo || prossimo.getBoundingClientRect().top >= limite) && entraGriglia()) return;
  }
  if (prossimo) vai(prossimo);
}

// --- Menu a tendina: quelli nativi non sono comodi col telecomando ---
const elenco = document.createElement('dialog');
elenco.id = 'elenco-tv';
function apriMenu(menu) {
  const titolo = document.createElement('h2');
  titolo.textContent = menu.getAttribute('aria-label');
  const voci = Array.from(menu.options).map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o.text;
    b.setAttribute('aria-pressed', String(o.selected));
    b.addEventListener('click', () => {
      menu.value = o.value;
      elenco.close();
      vai(menu);
      menu.dispatchEvent(new Event('input', { bubbles: true }));
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return b;
  });
  elenco.replaceChildren(titolo, ...voci);
  elenco.showModal();
  vai(voci[Math.max(0, menu.selectedIndex)]);
}

/** Dopo un ridisegno il fuoco si perde: torna nel punto più vicino a dove era. */
function ritrova() {
  const zona = ambito();
  if (zona !== document.body) { vai(raggiungibili()[0]); return; }
  if (!ultimo) { vai($('.testata a[aria-current]')); return; }
  const g = $('.griglia');
  if (g && visibile(g) && ultimo.top >= g.getBoundingClientRect().top) { entraGriglia(); return; }
  let scelto = null;
  let minimo = Infinity;
  for (const n of raggiungibili()) {
    const r = n.getBoundingClientRect();
    const d = Math.abs(r.left - ultimo.left) + Math.abs(r.top - ultimo.top) * 2;
    if (d < minimo) { minimo = d; scelto = n; }
  }
  vai(scelto);
}

function indietro() {
  const zona = ambito();
  if (zona !== document.body) { zona.close(); return; }
  const voce = $('.testata a[aria-current]');
  const attivo = document.activeElement;
  if (attivo && attivo.type === 'search' && !attivo.readOnly) { vai(attivo); return; }
  if (attivo !== voce) vai(voce); else window.close();
}

addEventListener('keydown', (e) => {
  const attivo = document.activeElement;
  const scrive = attivo && attivo.type === 'search' && !attivo.readOnly;
  const verso = FRECCE[e.keyCode];
  if (e.keyCode === INDIETRO || (e.key === 'Escape' && ambito() === document.body)) {
    e.preventDefault();
    indietro();
  } else if (verso) {
    if (scrive && (verso === 'sinistra' || verso === 'destra')) return;
    e.preventDefault();
    e.stopPropagation();
    muovi(verso);
  } else if (e.keyCode === OK && attivo) {
    if (attivo.tagName === 'SELECT') {
      e.preventDefault();
      apriMenu(attivo);
    } else if (attivo.type === 'search' && attivo.readOnly) {
      e.preventDefault();
      e.stopPropagation();
      attivo.readOnly = false;
      attivo.blur();
      attivo.focus();
    }
  }
}, true);

// Puntatore del Magic Remote.
addEventListener('mousedown', (e) => {
  if (e.target.tagName === 'SELECT') { e.preventDefault(); apriMenu(e.target); }
  if (e.target.type === 'search') e.target.readOnly = false;
}, true);

// Rotella: webOS invia l'evento ma non fa scorrere la pagina.
function scorrevole(n, giu) {
  const pagina = document.scrollingElement;
  const finestra = $$('dialog').filter((d) => d.open).pop();
  for (; n && n !== document.body && n !== pagina; n = n.parentElement) {
    const spazio = giu ? n.scrollHeight - n.clientHeight - n.scrollTop : n.scrollTop;
    if (spazio > 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    if (n === finestra) return null;
  }
  return finestra ? null : pagina;
}
addEventListener('wheel', (e) => {
  if (!e.deltaY || e.ctrlKey) return;
  if (e.cancelable) e.preventDefault();
  const zona = scorrevole(e.target, e.deltaY > 0);
  if (zona) zona.scrollTop += Math.sign(e.deltaY) * Math.max(160, Math.abs(e.deltaY));
}, { passive: false });

document.body.append(elenco);
$('.griglia')?.removeAttribute('tabindex');
setInterval(() => {
  const attivo = document.activeElement;
  if (!document.hidden && (!attivo || attivo === document.body || attivo.classList.contains('griglia'))) ritrova();
}, 400);
