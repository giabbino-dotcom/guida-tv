const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Crea un elemento; il testo passa sempre da textContent, mai da innerHTML. */
function el(tag, attr = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) n.style.setProperty(k, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...figli.flat().filter((f) => f != null && f !== false));
  return n;
}

const TZ = 'Europe/Rome';
const fOra = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fGiorno = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const fIso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fData = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const ora = (ms) => fOra.format(ms);
const MIN = 60_000;
const ORA = 60 * MIN;
const piu = (giorno, n) => new Date(Date.parse(giorno) + n * 24 * ORA).toISOString().slice(0, 10);
/** Prima delle 6 è ancora la giornata televisiva di ieri. */
const oggi = () => fIso.format(Date.now() - 6 * ORA);

const memoria = {
  leggi(k, base) { try { return JSON.parse(localStorage.getItem(k)) ?? base; } catch { return base; } },
  scrivi(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigazione privata */ } },
};

async function chiedi(url, segnale) {
  let r;
  try { r = await fetch(url, { signal: segnale }); } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw Object.assign(new Error('L’app non risponde. Controlla che il server sia avviato sul Mac.'), { codice: 'rete' });
  }
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.errore), { codice: d.codice });
  return d;
}

function segna(gruppo, valore) {
  for (const b of $$('button', gruppo)) b.setAttribute('aria-pressed', String(b.dataset.v === valore));
}

function messaggio(titolo, testo, riprova) {
  return el('div', { class: 'messaggio' }, el('h2', {}, titolo), el('p', {}, testo),
    riprova && el('button', { class: 'secondario', type: 'button', onclick: riprova }, 'Riprova'));
}

// --- Finestre ---
for (const d of $$('dialog')) {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      const dentro = r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
      if (!dentro) d.close();
    });
  }
}
const chiudi = (d) => el('button', { type: 'button', onclick: () => d.close() }, 'Chiudi');
function apri(d, ...contenuto) {
  $('.corpo', d).replaceChildren(...contenuto.filter(Boolean));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
const esterno = (href, testo, classe) => href && el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: classe }, testo);
const figura = (src, classe) => src && el('img', { src, alt: '', class: classe, onerror: (e) => e.target.remove() });

// --- Palinsesto Sky ---
const epg = {
  giorno: oggi(), modo: memoria.leggi('modo', 'griglia'), pass: '', sport: '', cerca: '', dati: null,
  scelte: memoria.leggi('canali', {}), richiesta: null,
};
const attivo = (c) => epg.scelte[c.id] ?? true;
const visibili = () => epg.dati.canali.filter((c) => attivo(c) && (!epg.pass || c.pass === epg.pass));
const eventiDi = (c) => epg.dati.eventi[c.id] ?? [];
const combacia = (e) => (!epg.sport || e.sport === epg.sport) && (!epg.cerca || `${e.titolo} ${e.sottotitolo ?? ''}`.toLocaleLowerCase('it').includes(epg.cerca));

function disegnaGiorni(dove, primo, scelto, scegli) {
  const nomi = ['Oggi', 'Domani'];
  dove.replaceChildren(...Array.from({ length: 8 }, (_, i) => {
    const g = piu(primo, i);
    return el('button', { type: 'button', 'data-v': g, 'aria-pressed': String(g === scelto), onclick: () => scegli(g, i) },
      nomi[i] ?? fGiorno.format(Date.parse(g)));
  }));
}

async function caricaEpg() {
  epg.richiesta?.abort();
  const controllo = epg.richiesta = new AbortController();
  disegnaGiorni($('#giorni'), oggi(), epg.giorno, (g, i) => {
    epg.giorno = g;
    if (i > 0 && epg.modo === 'adesso') epg.modo = 'griglia';
    caricaEpg();
  });
  segna($('#modi'), epg.modo);
  epg.dati = null;
  $('#epg').replaceChildren(el('p', { class: 'messaggio' }, 'Carico il palinsesto…'));
  try {
    const dati = await chiedi(`/api/palinsesto?giorno=${epg.giorno}`, controllo.signal);
    if (controllo !== epg.richiesta) return;
    epg.dati = dati;
    disegnaEpg(true);
  } catch (e) {
    if (e.name !== 'AbortError') $('#epg').replaceChildren(messaggio('Palinsesto non disponibile', e.message, caricaEpg));
  }
}

function disegnaEpg(posiziona = false) {
  segna($('#modi'), epg.modo);
  segna($('#pass'), epg.pass);
  $('#sport-epg').hidden = epg.pass !== 'Sport';
  if (!epg.dati) return;
  let canali = visibili();
  if (epg.pass === 'Sport') {
    riempiMenu($('#sport-epg'), 'Tutti gli sport', canali.flatMap(eventiDi).map((e) => e.sport));
    epg.sport = $('#sport-epg').value;
    if (epg.sport) canali = canali.filter((c) => eventiDi(c).some((e) => e.sport === epg.sport));
  } else epg.sport = '';
  if (!canali.length) {
    $('#epg').replaceChildren(messaggio('Nessun canale da mostrare', 'Scegli i canali che vuoi vedere dal pulsante Canali.'));
    return;
  }
  const prima = $('.griglia');
  const dove = prima && { x: prima.scrollLeft, y: prima.scrollTop };
  $('#epg').replaceChildren(epg.modo === 'griglia' ? griglia(canali) : lista(canali));
  const g = $('.griglia');
  if (!g) return;
  if (dove && !posiziona) g.scrollTo(dove.x, dove.y);
  else {
    const { inizio, fine } = epg.dati;
    const adesso = Date.now();
    const minuti = adesso > inizio && adesso < fine ? (adesso - inizio) / MIN - 30 : 14 * 60;
    g.scrollLeft = minuti * parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--min'));
  }
}

function classeTempo(e, adesso) {
  return e.fine <= adesso ? ' passato' : e.inizio <= adesso ? ' corso' : '';
}

function griglia(canali) {
  const { inizio, fine } = epg.dati;
  const adesso = Date.now();
  const durata = (fine - inizio) / MIN;
  const ore = el('div', { class: 'ore', 'aria-hidden': 'true' });
  for (let m = 0; m < durata; m += 30) ore.append(el('span', { '--da': m }, ora(inizio + m * MIN)));
  const righe = canali.map((c) => {
    const eventi = eventiDi(c);
    return el('div', { class: 'canale', role: 'group', 'aria-label': c.nome },
      el('div', { class: 'marchio' }, figura(c.logo), el('span', {}, c.nome)),
      eventi.length ? eventi.map((e) => {
        const da = Math.max(0, (e.inizio - inizio) / MIN);
        const per = Math.min(durata, (e.fine - inizio) / MIN) - da;
        return el('button', {
          class: `prog${classeTempo(e, adesso)}${combacia(e) ? '' : ' fuori'}`, '--da': da, '--per': per,
          title: `${ora(e.inizio)} ${e.titolo}`, onclick: () => apriProgramma(e, c),
        }, per >= 8 && el('span', {}, el('b', {}, e.titolo),
          el('small', {}, `${ora(e.inizio)}${e.sottotitolo ? ` · ${e.sottotitolo}` : ''}`)));
      }) : el('span', { class: 'vuoto-riga' }, 'Nessun programma comunicato'));
  });
  const tela = el('div', { class: 'tela', '--durata': durata }, ore, righe);
  if (adesso > inizio && adesso < fine) tela.append(el('div', { class: 'lancetta', '--da': (adesso - inizio) / MIN }));
  return el('div', { class: 'griglia', tabindex: '0', role: 'region', 'aria-label': 'Griglia oraria' }, tela);
}

function lista(canali) {
  const adesso = Date.now();
  // Prima serata: alle 21:30, cioè 15 ore e mezza dopo l'inizio della giornata televisiva.
  const quando = epg.modo === 'adesso' ? adesso : epg.dati.inizio + 15.5 * ORA;
  const voci = canali.flatMap((c) => {
    const eventi = eventiDi(c);
    const i = eventi.findIndex((e) => e.inizio <= quando && e.fine > quando);
    if (i < 0) return [];
    const [e, poi] = [eventi[i], eventi[i + 1]];
    if (!combacia(e) && !(poi && combacia(poi))) return [];
    return el('li', { class: 'riga-lista' },
      el('div', { class: 'logo' }, figura(c.logo), el('div', {}, c.nome)),
      el('div', {},
        el('button', { onclick: () => apriProgramma(e, c) }, el('b', {}, e.titolo),
          el('small', {}, [`${ora(e.inizio)}–${ora(e.fine)}`, e.sottotitolo ?? e.genere].filter(Boolean).join(' · '))),
        epg.modo === 'adesso' && el('progress', { max: e.fine - e.inizio, value: adesso - e.inizio, 'aria-label': 'Avanzamento' }),
        poi && el('button', { class: 'poi', onclick: () => apriProgramma(poi, c) }, `${ora(poi.inizio)} ${poi.titolo}`)));
  });
  return voci.length ? el('ul', { class: 'lista' }, voci)
    : messaggio('Nessun programma trovato', 'Prova con un’altra ricerca o un altro pacchetto.');
}

function apriProgramma(e, c) {
  const d = $('#scheda');
  apri(d, figura(e.immagine, 'copertina'), el('div', { class: 'interno' },
    el('h2', { id: 'scheda-titolo' }, e.titolo),
    e.sottotitolo && el('p', {}, e.sottotitolo),
    el('p', { class: 'nota' }, [c.nome, `${ora(e.inizio)}–${ora(e.fine)}`, e.genere].filter(Boolean).join(' · ')),
    e.trama && el('p', {}, e.trama),
    el('div', { class: 'azioni' }, esterno('https://skygo.sky.it/', 'Apri Sky Go', 'principale'), esterno(e.link, 'Scheda Sky'), chiudi(d))));
}

function apriCanali() {
  if (!epg.dati) return;
  const d = $('#canali');
  apri(d, el('div', { class: 'interno' },
    el('h2', { id: 'canali-titolo' }, 'Canali da mostrare'),
    el('p', { class: 'nota' }, 'Togli i canali che non hai nel tuo abbonamento.'),
    ['Entertainment', 'Cinema', 'Sport'].map((p) => el('fieldset', {}, el('legend', {}, p === 'Entertainment' ? 'Intrattenimento' : p),
      epg.dati.canali.filter((c) => c.pass === p).map((c) => el('label', {},
        el('input', { type: 'checkbox', checked: attivo(c), onchange: (ev) => {
          epg.scelte[c.id] = ev.target.checked;
          memoria.scrivi('canali', epg.scelte);
          disegnaEpg();
        } }), c.nome)))),
    el('div', { class: 'azioni' }, chiudi(d))));
}

$('#modi').addEventListener('click', (e) => {
  const v = e.target.dataset.v;
  if (!v) return;
  epg.modo = v;
  memoria.scrivi('modo', v);
  if (v === 'adesso' && epg.giorno !== oggi()) { epg.giorno = oggi(); caricaEpg(); } else disegnaEpg(true);
});
$('#pass').addEventListener('click', (e) => {
  if (e.target.dataset.v == null) return;
  epg.pass = e.target.dataset.v;
  disegnaEpg();
});
$('#sport-epg').addEventListener('change', () => {
  disegnaEpg();
  if (epg.sport) ($('.prog:not(.fuori):not(.passato)') ?? $('.prog:not(.fuori)'))?.scrollIntoView({ block: 'nearest', inline: 'center' });
});
$('#cerca-epg').addEventListener('input', (e) => {
  epg.cerca = e.target.value.trim().toLocaleLowerCase('it');
  disegnaEpg();
  if (epg.cerca) $('.prog:not(.fuori)')?.scrollIntoView({ block: 'nearest', inline: 'center' });
});
$('#apri-canali').addEventListener('click', apriCanali);

// Ogni minuto sposta la lancetta senza ridisegnare, così non si perde il fuoco.
setInterval(() => {
  if (document.hidden || $('#vista-sky').hidden || !epg.dati) return;
  const adesso = Date.now();
  if (epg.giorno < oggi()) { epg.giorno = oggi(); caricaEpg(); return; }
  if (epg.modo === 'adesso') { if (!$('#epg').contains(document.activeElement)) disegnaEpg(); return; }
  $('.lancetta')?.style.setProperty('--da', (adesso - epg.dati.inizio) / MIN);
}, MIN);

// --- Calendario DAZN ---
const dz = { giorno: null, eventi: null, richiesta: null, caricato: 0 };
const filtriDazn = $('#filtri-dazn');
/** Per lo sport vale il giorno di calendario, da mezzanotte a mezzanotte. */
const oggiDazn = () => fIso.format(Date.now());

async function caricaDazn(silenzioso = false) {
  dz.richiesta?.abort();
  const controllo = dz.richiesta = new AbortController();
  if (!dz.giorno || dz.giorno < oggiDazn()) dz.giorno = oggiDazn();
  disegnaGiorni($('#giorni-dazn'), oggiDazn(), dz.giorno, (g) => { dz.giorno = g; caricaDazn(); });
  if (!silenzioso) {
    dz.eventi = null;
    $('#dazn').replaceChildren(el('p', { class: 'messaggio' }, 'Carico gli eventi…'));
  }
  try {
    const { eventi } = await chiedi(`/api/dazn?giorno=${dz.giorno}`, controllo.signal);
    if (controllo !== dz.richiesta) return;
    dz.eventi = eventi;
    dz.caricato = Date.now();
    disegnaDazn();
  } catch (e) {
    if (e.name !== 'AbortError' && !silenzioso) $('#dazn').replaceChildren(messaggio('Calendario DAZN non disponibile', e.message, () => caricaDazn()));
  }
}

/** Riempie un menu con i valori presenti e il loro numero, conservando la scelta se esiste ancora. */
function riempiMenu(menu, tutti, valori) {
  const scelto = menu.value;
  const conta = new Map();
  for (const v of valori) if (v) conta.set(v, (conta.get(v) ?? 0) + 1);
  const voci = [...conta].sort((a, b) => a[0].localeCompare(b[0], 'it'));
  menu.replaceChildren(el('option', { value: '' }, tutti), ...voci.map(([v, n]) => el('option', { value: v }, `${v} (${n})`)));
  menu.value = conta.has(scelto) ? scelto : '';
}

function disegnaDazn() {
  if (!dz.eventi) return;
  const partite = dz.eventi.filter((e) => e.stato !== 'canale');
  riempiMenu(filtriDazn.sport, 'Tutti gli sport', partite.map((e) => e.sport));
  const sport = filtriDazn.sport.value;
  riempiMenu(filtriDazn.competizione, 'Tutte le competizioni', partite.filter((e) => !sport || e.sport === sport).map((e) => e.competizione));
  const competizione = filtriDazn.competizione.value;
  const cerca = filtriDazn.cerca.value.trim().toLocaleLowerCase('it');
  const scelti = dz.eventi.filter((e) => (!sport || e.sport === sport) && (!competizione || e.competizione === competizione)
    && (!cerca || `${e.titolo} ${e.competizione ?? ''}`.toLocaleLowerCase('it').includes(cerca)));
  const gruppi = [['diretta', 'In diretta ora'], ['programma', 'In programma'], ['concluso', 'Già trasmessi'], ['canale', 'Canali sempre in onda']]
    .map(([stato, nome]) => [nome, scelti.filter((e) => e.stato === stato)]).filter(([, l]) => l.length);
  $('#dazn').replaceChildren(...(gruppi.length ? gruppi.flatMap(([nome, eventi]) => [
    el('h2', { class: 'gruppo' }, nome),
    el('ul', { class: 'lista' }, eventi.map((e) => el('li', { class: 'evento' },
      e.stato !== 'canale' && el('time', { datetime: new Date(e.inizio).toISOString() }, ora(e.inizio)),
      el('button', { type: 'button', onclick: () => apriEvento(e) }, el('b', {}, e.titolo),
        el('small', {}, e.stato === 'canale' ? 'Canale' : [e.competizione, e.sport].filter(Boolean).join(' · ')))))),
  ]) : [messaggio('Nessun evento trovato', 'Prova con un altro giorno o allarga i filtri.')]));
}

function apriEvento(e) {
  const d = $('#scheda');
  const quando = { diretta: 'In diretta ora', programma: null, concluso: 'Già trasmesso', canale: 'Sempre in onda' }[e.stato];
  const orario = e.stato !== 'canale' && `${fGiorno.format(Date.parse(fIso.format(e.inizio)))}, ore ${ora(e.inizio)}`;
  d.dataset.titolo = '';
  apri(d, figura(e.immagine, 'copertina'), el('div', { class: 'interno' },
    el('h2', { id: 'scheda-titolo' }, e.titolo),
    el('p', { class: 'nota' }, [quando, orario, e.competizione, e.stato !== 'canale' && e.sport].filter(Boolean).join(' · ')),
    e.descrizione && el('p', {}, e.descrizione),
    el('p', { class: 'nota' }, 'Alcuni eventi richiedono un abbonamento o un pass specifico.'),
    el('div', { class: 'azioni' }, esterno('https://www.dazn.com/it-IT/home', 'Apri DAZN', 'principale'), chiudi(d))));
}

filtriDazn.addEventListener('input', disegnaDazn);
filtriDazn.addEventListener('submit', (e) => e.preventDefault());
setInterval(() => {
  if (!document.hidden && !$('#vista-dazn').hidden && !$('#dazn').contains(document.activeElement)) caricaDazn(true);
}, 5 * MIN);

// --- Cataloghi ---
const cat = { servizio: null, tipo: 'movie', pagina: 0, altre: false, occupato: false, richiesta: null, generi: {}, attore: null };
const filtri = $('#filtri');
const CON_SPORT = ['sky', 'netflix', 'prime', 'discovery'];
const nomeDi = (servizio) => $(`.testata [href="#${servizio}"] img`).alt;
const nomeServizio = () => nomeDi(cat.servizio);

for (const [da, fino] of [[2025, 2026], [2020, 2024]]) {
  filtri.periodo.append(el('option', { value: `${da}-${fino}` }, `${da}–${fino}`));
}
for (let a = 2010; a >= 1950; a -= 10) {
  filtri.periodo.append(el('option', { value: `${a}-${a + 9}` }, a >= 2000 ? `${a}–${a + 9}` : `Anni ${a % 100}`));
}

async function caricaGeneri() {
  if (cat.tipo === 'sport') return;
  const tipo = cat.tipo;
  try {
    const generi = cat.generi[tipo] ??= await chiedi(`/api/generi?tipo=${tipo}`);
    if (tipo !== cat.tipo) return;
    const scelto = filtri.genere.value;
    filtri.genere.replaceChildren(el('option', { value: '' }, 'Tutti i generi'), ...generi.map((g) => el('option', { value: g.id }, g.name)));
    if (generi.some((g) => String(g.id) === scelto)) filtri.genere.value = scelto;
  } catch { /* l'errore compare già nell'elenco dei titoli */ }
}

function nuovoCatalogo() {
  cat.richiesta?.abort();
  Object.assign(cat, { pagina: 0, altre: true, occupato: false });
  segna($('#tipi'), cat.tipo);
  const cerca = Boolean(filtri.cerca.value.trim());
  if (!cerca) mostraAttore();
  const sport = cat.tipo === 'sport';
  for (const s of $$('select', filtri)) s.hidden = s === filtri.disciplina ? !sport : cerca || sport;
  $('#persone').hidden = sport;
  filtri.cerca.setAttribute('aria-label', `Cerca in ${nomeServizio()}: ${sport ? 'titolo o sport' : 'titolo o attore'}`);
  filtri.cerca.placeholder = `Cerca in ${nomeServizio()}`;
  $('#titoli').classList.toggle('larghe', sport && cat.servizio === 'sky');
  $('#dirette').replaceChildren();
  $('#titoli').replaceChildren();
  $('#conteggio').textContent = '';
  altriTitoli();
}

/** Una diretta di Netflix o Prime Video, con giorno e ora italiani. */
const quando = (e) => `${fGiorno.format(Date.parse(fIso.format(e.inizio)))}, ore ${ora(e.inizio)}`;
function apriDiretta(e) {
  const d = $('#scheda');
  d.dataset.titolo = '';
  apri(d, el('div', { class: 'interno' }, el('h2', { id: 'scheda-titolo' }, e.titolo),
    el('p', { class: 'nota' }, [e.inizio <= Date.now() && 'In diretta ora', quando(e), e.sport].filter(Boolean).join(' · ')),
    e.nota && el('p', {}, e.nota),
    el('div', { class: 'azioni' }, apriServizio(e.servizio), esterno(e.fonte, 'Fonte'), chiudi(d))));
}

/** Sport di un servizio: dirette e titoli. La ricerca filtra per titolo e per sport. */
async function titoliSport() {
  const controllo = cat.richiesta = new AbortController();
  $('#altri').hidden = true;
  $('#stato-catalogo').replaceChildren(el('p', { class: 'messaggio' }, 'Carico lo sport…'));
  try {
    const { titoli, eventi } = await chiedi(`/api/sport?servizio=${cat.servizio}`, controllo.signal);
    if (controllo !== cat.richiesta) return;
    const cerca = filtri.cerca.value.trim().toLocaleLowerCase('it');
    riempiMenu(filtri.disciplina, 'Tutti gli sport', [...eventi, ...titoli].map((t) => t.sport));
    const disciplina = filtri.disciplina.value;
    const adatto = (t) => (!disciplina || t.sport === disciplina) && `${t.titolo} ${t.sport}`.toLocaleLowerCase('it').includes(cerca);
    const scelti = titoli.filter(adatto);
    const dirette = eventi.filter((e) => e.fine > Date.now() && adatto(e));
    const sky = cat.servizio === 'sky';
    $('#dirette').replaceChildren(...(dirette.length ? [el('h2', { class: 'gruppo' }, 'Prossime dirette'),
      el('ul', { class: 'lista' }, dirette.map((e) => el('li', { class: 'evento' }, el('button', { type: 'button', onclick: () => apriDiretta(e) },
        el('b', {}, e.titolo), el('small', {}, `${e.inizio <= Date.now() ? 'In diretta ora' : quando(e)} · ${e.sport}`))))),
      scelti.length > 0 && el('h2', { class: 'gruppo' }, 'Documentari e serie')].filter(Boolean) : []));
    $('#titoli').replaceChildren(...scelti.map((t) => (!sky ? locandina(t) : el('li', {}, el('button', { type: 'button', onclick: () => apriSport(t) },
      t.immagine ? el('img', { class: 'locandina', src: t.immagine, alt: '', loading: 'lazy' }) : el('span', { class: 'locandina' }, 'Senza immagine'),
      el('b', {}, t.titolo), el('small', {}, t.sport))))));
    $('#conteggio').textContent = `${scelti.length} ${scelti.length === 1 ? 'titolo sportivo' : 'titoli sportivi'} su ${nomeServizio()}.${sky ? ' Sky non pubblica l’elenco completo: mancano repliche e sintesi delle partite.' : ''}`;
    $('#stato-catalogo').replaceChildren(...(scelti.length || dirette.length ? [] : [messaggio('Nessun titolo trovato', 'Prova con un’altra ricerca.')]));
  } catch (e) {
    if (e.name === 'AbortError' || controllo !== cat.richiesta) return;
    $('#stato-catalogo').replaceChildren(messaggio('Sport non disponibile', e.message, nuovoCatalogo));
  }
}

async function apriSport(t) {
  const d = $('#scheda');
  const chiave = d.dataset.titolo = t.percorso ?? t.titolo;
  const mostra = (s, nota) => apri(d, figura(s.immagine ?? t.immagine, 'copertina'), el('div', { class: 'interno' },
    el('h2', { id: 'scheda-titolo' }, t.titolo), nota && el('p', { class: 'nota' }, nota), s.trama && el('p', {}, s.trama),
    el('div', { class: 'azioni' }, esterno('https://skygo.sky.it/', 'Apri Sky Go', 'principale'), esterno(t.articolo, 'Articolo Sky Sport'), chiudi(d))));
  if (!t.percorso) { mostra(t, t.sport); return; }
  mostra({}, 'Carico la scheda…');
  let s = {};
  try { s = await chiedi(`/api/sport-scheda?${new URLSearchParams({ percorso: t.percorso })}`); } catch { /* resta la scheda essenziale */ }
  if (!d.open || d.dataset.titolo !== chiave) return;
  mostra(s, [t.sport, t.canale, s.puntate && `${s.puntate} ${s.puntate === 1 ? 'puntata' : 'puntate'}`].filter(Boolean).join(' · '));
}

async function altriTitoli() {
  if (cat.tipo === 'sport') { titoliSport(); return; }
  if (cat.occupato || !cat.altre) return;
  cat.occupato = true;
  const controllo = cat.richiesta = new AbortController();
  $('#altri').hidden = true;
  $('#stato-catalogo').replaceChildren(el('p', { class: 'messaggio' }, 'Carico i titoli…'));
  const cerca = filtri.cerca.value.trim();
  const q = new URLSearchParams({ servizio: cat.servizio, tipo: cat.tipo, pagina: cat.pagina + 1 });
  if (cerca) q.set('cerca', cerca);
  else {
    for (const k of ['genere', 'periodo', 'ordine']) if (filtri[k].value) q.set(k, filtri[k].value);
    if (cat.attore) q.set('attore', cat.attore.id);
  }
  try {
    const d = await chiedi(`/api/catalogo?${q}`, controllo.signal);
    if (controllo !== cat.richiesta) return;
    Object.assign(cat, { pagina: d.pagina, altre: d.altre, occupato: false });
    const presenti = new Set($$('#titoli li').map((n) => n.dataset.id));
    $('#titoli').append(...d.titoli.filter((t) => !presenti.has(String(t.id))).map(locandina));
    const totale = d.totale ?? (!cerca && !d.altre ? $('#titoli').children.length : null);
    if (totale != null) $('#conteggio').textContent = `${totale.toLocaleString('it-IT')} ${cat.tipo === 'movie' ? 'film' : 'serie TV'}`;
    else if (cerca && $('#titoli').children.length) $('#conteggio').textContent = `Risultati per “${cerca}” in ${nomeServizio()}`;
    $('#stato-catalogo').replaceChildren();
    $('#altri').hidden = !d.altre;
    if (!d.altre && !$('#titoli').children.length) {
      $('#stato-catalogo').replaceChildren(messaggio('Nessun titolo trovato', cerca
        ? `Nessun titolo con questo nome in ${nomeServizio()}. Prova anche tra film e serie TV; se cerchi un attore, sceglilo qui sopra. Per cercare in tutti i servizi usa Cerca, dopo DAZN.`
        : cat.attore ? `Nessun titolo con ${cat.attore.nome} con questi filtri. Prova tra film e serie TV o su un altro servizio.` : 'Prova ad allargare i filtri.'));
    }
  } catch (e) {
    if (e.name === 'AbortError' || controllo !== cat.richiesta) return;
    cat.occupato = false;
    $('#stato-catalogo').replaceChildren(e.codice === 'chiave' ? istruzioniChiave(e.message)
      : messaggio('Catalogo non disponibile', e.message, e.codice !== 'servizio' && altriTitoli));
  }
}

/** Sul sito pubblico la chiave si inserisce una volta e resta nel telefono. */
function moduloChiave(motivo, riprova) {
  const campo = el('input', { type: 'password', name: 'chiave', 'aria-label': 'Chiave TMDB', placeholder: 'Incolla la chiave', autocomplete: 'off', required: '' });
  return el('form', { class: 'messaggio', onsubmit: (e) => {
    e.preventDefault();
    window.GUIDA_WEB.salvaChiave(campo.value);
    riprova();
  } }, el('h2', {}, 'Inserisci la chiave TMDB'), el('p', {}, motivo),
  el('p', {}, 'Serve una sola volta per vedere i cataloghi. Resta salvata solo in questo dispositivo.'),
  campo, el('button', { class: 'secondario', type: 'submit' }, 'Salva'));
}

function istruzioniChiave(motivo, riprova = () => { caricaGeneri(); nuovoCatalogo(); }) {
  if (window.GUIDA_WEB) return moduloChiave(motivo, riprova);
  return el('div', { class: 'messaggio' }, el('h2', {}, 'Collega TMDB per vedere il catalogo'), el('p', {}, motivo),
    el('ol', {},
      el('li', {}, 'Crea un account gratuito e richiedi una chiave per uso personale su ', esterno('https://www.themoviedb.org/settings/api', 'themoviedb.org'), '.'),
      el('li', {}, 'Apri il file ', el('code', {}, '.env'), ' nella cartella dell’app e incolla la chiave dopo ', el('code', {}, 'TMDB_API_KEY='), '.'),
      el('li', {}, 'Salva il file e premi Riprova.')),
    el('button', { class: 'secondario', type: 'button', onclick: () => riprova() }, 'Riprova'));
}

// Ricerca per attore: si sceglie la persona, che resta attiva anche cambiando servizio.
function mostraAttore() {
  $('#persone').replaceChildren(...(cat.attore ? [el('p', { class: 'attivo' }, 'Con ', el('b', {}, cat.attore.nome), ` su ${nomeServizio()}`,
    el('button', { type: 'button', class: 'secondario', onclick: () => { cat.attore = null; nuovoCatalogo(); filtri.cerca.focus(); } }, 'Togli attore'))] : []));
}
function scegliAttore(p) {
  if (!$('#vista-cerca').hidden) { cercaTutto({ id: p.id, nome: p.nome }); return; }
  cat.attore = { id: p.id, nome: p.nome };
  filtri.cerca.value = '';
  nuovoCatalogo();
}
let ricercaAttore;
/** Mentre si cerca un titolo, propone anche gli attori con quel nome. */
async function cercaAttore() {
  ricercaAttore?.abort();
  const controllo = ricercaAttore = new AbortController();
  const nome = filtri.cerca.value.trim();
  if (cat.tipo === 'sport' || nome.length < 2) { mostraAttore(); return; }
  let trovati = [];
  try { trovati = await chiedi(`/api/persone?${new URLSearchParams({ nome })}`, controllo.signal); } catch { /* l'errore compare già nell'elenco dei titoli */ }
  if (controllo !== ricercaAttore || filtri.cerca.value.trim() !== nome) return;
  $('#persone').replaceChildren(...trovati.map(persona));
}
const persona = (p) => el('button', { type: 'button', class: 'persona', onclick: () => scegliAttore(p) },
  figura(p.foto), el('span', {}, el('b', {}, p.nome), el('small', {}, p.noti.length ? p.noti.join(', ') : 'Attore')));

/** Miniatura con sopra i simboli di chi trasmette. */
const LOGHI = {
  sky: '1Yvl9eP3pmktqChitnFhHJHcBtX', netflix: 'rK1KljqmbvO9HQa1PBFLILWah72', prime: 'gMZdpavHmxFNnLpMHwVxfqeux2g',
  apple: 'v9SnyvYt0U3KGgBH3Sbh3z4yODe', hbo: 'skypuy7SXuugIQeYg0IglmzoKaS', paramount: 'pkx3klJlwW5JdtaulvDx6hDNtch',
  discovery: '52htht83nlt2aAobIug88TeiWvO', dazn: 'uVtnYQgOoNZePh5Jm4f7mXNG1uH',
};
function miniatura(immagine, servizi, vuota) {
  return el('span', { class: 'miniatura' },
    immagine ? el('img', { class: 'locandina', src: immagine, alt: '', loading: 'lazy' }) : el('span', { class: 'locandina' }, vuota),
    servizi.length > 0 && el('span', { class: 'chi' }, servizi.map((s) => el('img', { src: `https://image.tmdb.org/t/p/w92/${LOGHI[s]}.png`, alt: '', class: s, width: 92, height: 92 }))));
}
const APRI = {
  sky: 'https://skygo.sky.it/', netflix: 'https://www.netflix.com/', prime: 'https://www.primevideo.com/', apple: 'https://tv.apple.com/it',
  hbo: 'https://www.hbomax.com/it/it', paramount: 'https://www.paramountplus.com/it/', discovery: 'https://www.discoveryplus.com/it/',
};
const apriServizio = (servizio, i = 0) => esterno(APRI[servizio], `Apri ${servizio === 'sky' ? 'Sky Go' : nomeDi(servizio)}`, i === 0 && 'principale');

function dove(servizi) {
  return el('span', { class: servizi.length ? 'dove' : 'dove assente' }, servizi.map((s) => s.nome).join(', ') || 'Non è sui servizi dell’app');
}

function locandina(t) {
  return el('li', { 'data-id': t.id }, el('button', { type: 'button', onclick: () => apriTitolo(t) },
    miniatura(t.locandina, (t.dove ?? []).map((s) => s.id), 'Senza locandina'),
    t.dove && dove(t.dove),
    el('b', {}, t.titolo),
    el('small', {}, [t.etichetta, t.data && fData.format(Date.parse(t.data)), t.voto && `★ ${t.voto.toLocaleString('it-IT')}`].filter(Boolean).join(' · '))));
}

async function apriTitolo(t) {
  const d = $('#scheda');
  const richiesta = d.dataset.titolo = `${t.tipo}/${t.id}`;
  const testa = (extra) => [el('h2', { id: 'scheda-titolo' }, t.titolo), el('p', { class: 'nota' }, extra)];
  apri(d, el('div', { class: 'interno' }, testa('Carico la scheda…'), el('div', { class: 'azioni' }, chiudi(d))));
  try {
    const s = await chiedi(`/api/titolo/${t.tipo}/${t.id}`);
    if (!d.open || d.dataset.titolo !== richiesta) return;
    const durata = s.durata && `${Math.floor(s.durata / 60)}h ${s.durata % 60}min`;
    const stagioni = s.stagioni && `${s.stagioni} ${s.stagioni === 1 ? 'stagione' : 'stagioni'}`;
    apri(d, figura(s.sfondo, 'copertina'), el('div', { class: 'interno' },
      testa([s.anno, durata || stagioni, s.voto && `★ ${s.voto.toLocaleString('it-IT')}`, s.generi.join(', ')].filter(Boolean).join(' · ')),
      el('p', {}, s.trama ?? 'Trama non disponibile in italiano.'),
      s.cast.length > 0 && el('div', { class: 'cast', role: 'group', 'aria-label': 'Cast: scegli un attore per vedere i suoi titoli' },
        s.cast.map((p) => el('button', { type: 'button', onclick: () => { d.close(); scegliAttore(p); } }, p.nome))),
      s.servizi.length > 0 && el('p', { class: 'nota' }, `In abbonamento su: ${s.servizi.map((x) => x.nome).join(', ')}`),
      el('div', { class: 'azioni' }, s.servizi.map((x, i) => apriServizio(x.id, i)), esterno(s.trailer, 'Trailer'), chiudi(d))));
  } catch (e) {
    if (d.open && d.dataset.titolo === richiesta) apri(d, el('div', { class: 'interno' }, testa(e.message), el('div', { class: 'azioni' }, chiudi(d))));
  }
}

$('#tipi').addEventListener('click', (e) => {
  if (!e.target.dataset.v || e.target.dataset.v === cat.tipo) return;
  cat.tipo = e.target.dataset.v;
  filtri.genere.value = '';
  caricaGeneri();
  nuovoCatalogo();
});
let attesa;
filtri.cerca.addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(() => { if (filtri.cerca.value.trim()) cat.attore = null; nuovoCatalogo(); cercaAttore(); }, 350); });
filtri.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') nuovoCatalogo(); });
filtri.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(attesa);
  if (filtri.cerca.value.trim()) cat.attore = null;
  nuovoCatalogo();
});
$('#altri').addEventListener('click', altriTitoli);
new IntersectionObserver(([v]) => { if (v.isIntersecting && !$('#altri').hidden) altriTitoli(); }, { rootMargin: '600px' }).observe($('#altri'));

// --- Cerca ovunque: film, serie, palinsesto Sky, dirette e sport on demand ---
const gl = { attore: null, richiesta: null, giorni: new Map() };
const campoCerca = $('#filtri-cerca').testo;
const semplice = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Ogni parola cercata deve essere l'inizio di una parola del testo. */
const contiene = (testo, cercate) => { const parole = semplice(testo); return cercate.every((c) => parole.some((p) => p.startsWith(c))); };
const MASSIMO = 60;

/** Palinsesto e DAZN di otto giorni; si rileggono dopo mezz'ora. Un giorno mancante non blocca gli altri. */
async function ottoGiorni(percorso, inizio) {
  const esiti = await Promise.all(Array.from({ length: 8 }, async (_, i) => {
    const url = `${percorso}?giorno=${piu(inizio, i)}`;
    let voce = gl.giorni.get(url);
    if (!voce || Date.now() - voce.preso > 30 * MIN) {
      voce = { preso: Date.now(), dati: chiedi(url) };
      gl.giorni.set(url, voce);
      voce.dati.catch(() => gl.giorni.delete(url));
    }
    return voce.dati.catch((errore) => ({ errore }));
  }));
  if (esiti.every((e) => e.errore)) throw esiti[0].errore;
  return esiti.filter((e) => !e.errore);
}

const scheda16 = (immagine, servizio, titolo, note, apriScheda) => el('li', {}, el('button', { type: 'button', onclick: apriScheda },
  miniatura(immagine, [servizio], ''), el('span', { class: 'dove' }, note[0]), el('b', {}, titolo), el('small', {}, note.slice(1).filter(Boolean).join(' · '))));

async function cercaSky(cercate) {
  const giorni = await ottoGiorni('/api/palinsesto', oggi());
  const visti = new Set();
  const gruppi = new Map();
  for (const { canali, eventi } of giorni) {
    for (const c of canali.filter(attivo)) {
      for (const e of eventi[c.id] ?? []) {
        if (e.fine <= Date.now() || visti.has(`${c.id}/${e.id}`)) continue;
        const nelTitolo = contiene(e.titolo, cercate);
        if (!nelTitolo && !contiene(`${e.titolo} ${e.sottotitolo ?? ''} ${e.sport ?? ''}`, cercate)) continue;
        visti.add(`${c.id}/${e.id}`);
        const chiave = nelTitolo ? e.titolo : `${e.titolo}/${e.sottotitolo}`;
        if (!gruppi.has(chiave)) gruppi.set(chiave, { titolo: e.titolo, sottotitolo: nelTitolo ? null : e.sottotitolo, orari: [] });
        gruppi.get(chiave).orari.push({ e, c });
      }
    }
  }
  for (const g of gruppi.values()) g.orari.sort((a, b) => a.e.inizio - b.e.inizio);
  return [...gruppi.values()].sort((a, b) => a.orari[0].e.inizio - b.orari[0].e.inizio).map((g) => {
    const { e, c } = g.orari[0];
    const altri = g.orari.length - 1;
    return () => scheda16(e.immagine, 'sky', g.titolo, [c.nome, g.sottotitolo, e.inizio <= Date.now() ? 'In onda ora' : quando(e), altri > 0 && (altri === 1 ? 'un altro orario' : `altri ${altri} orari`)],
      () => (altri ? apriOrari(g) : apriProgramma(e, c)));
  });
}

function apriOrari(g) {
  const d = $('#scheda');
  const { e } = g.orari[0];
  d.dataset.titolo = '';
  apri(d, figura(e.immagine, 'copertina'), el('div', { class: 'interno' },
    el('h2', { id: 'scheda-titolo' }, g.titolo), g.sottotitolo && el('p', {}, g.sottotitolo), e.trama && el('p', {}, e.trama),
    el('ul', { class: 'orari' }, g.orari.slice(0, 40).map((o) => el('li', {}, el('b', {}, o.e.inizio <= Date.now() ? 'In onda ora' : quando(o.e)),
      ` · ${[o.c.nome, !g.sottotitolo && o.e.sottotitolo].filter(Boolean).join(' · ')}`))),
    el('div', { class: 'azioni' }, apriServizio('sky'), chiudi(d))));
}

async function cercaDirette(cercate) {
  const [{ eventi }, giorni] = await Promise.all([chiedi('/api/dirette'), ottoGiorni('/api/dazn', oggiDazn()).catch((errore) => ({ errore }))]);
  const voci = eventi.filter((e) => contiene(`${e.titolo} ${e.sport}`, cercate)).map((e) => [e.inizio,
    () => scheda16(null, e.servizio, e.titolo, [nomeDi(e.servizio), e.inizio <= Date.now() ? 'In diretta ora' : quando(e), e.sport], () => apriDiretta(e))]);
  const visti = new Set();
  for (const e of giorni.errore ? [] : giorni.flatMap((g) => g.eventi)) {
    if (e.stato === 'concluso' || (e.fine && e.fine <= Date.now()) || visti.has(e.id) || !contiene(`${e.titolo} ${e.competizione ?? ''} ${e.sport}`, cercate)) continue;
    visti.add(e.id);
    if (e.stato === 'canale') { if (visti.has(e.titolo)) continue; visti.add(e.titolo); }
    voci.push([e.inizio, () => scheda16(e.immagine, 'dazn', e.titolo,
      ['DAZN', e.stato === 'canale' ? 'Canale sempre in onda' : e.stato === 'diretta' ? 'In diretta ora' : quando(e), e.competizione], () => apriEvento(e))]);
  }
  const esito = voci.sort((a, b) => a[0] - b[0]).map((v) => v[1]);
  if (giorni.errore) esito.avviso = 'Il calendario DAZN non è disponibile.';
  return esito;
}

async function cercaSport(cercate) {
  const { titoli } = await chiedi('/api/sport?servizio=sky');
  return titoli.filter((t) => contiene(`${t.titolo} ${t.sport}`, cercate))
    .map((t) => () => scheda16(t.immagine, 'sky', t.titolo, ['Sky on demand', t.sport], () => apriSport(t)));
}

/** Cerca il testo scritto oppure, se indicato, i titoli di un attore. */
async function cercaTutto(attore = null) {
  gl.richiesta?.abort();
  const controllo = gl.richiesta = new AbortController();
  const attuale = () => controllo === gl.richiesta;
  gl.attore = attore;
  if (attore) campoCerca.value = '';
  const testo = campoCerca.value.trim();
  const cercate = semplice(testo);
  const stato = $('#stato-cerca');
  $('#risultati').replaceChildren();
  $('#persone-cerca').replaceChildren(...(attore ? [el('p', { class: 'attivo' }, 'Con ', el('b', {}, attore.nome), ' su tutti i servizi',
    el('button', { type: 'button', class: 'secondario', onclick: () => { cercaTutto(); campoCerca.focus(); } }, 'Togli attore'))] : []));
  if (!attore && testo.length < 2) {
    stato.textContent = 'Cerca su tutti i servizi: film, serie, attori, palinsesto Sky dei prossimi otto giorni, DAZN e altre dirette sportive.';
    return;
  }
  stato.textContent = 'Cerco…';
  let totale = 0;
  const avvisi = [];
  const sezione = (titolo, classe) => {
    const nodo = el('section', { hidden: true }, el('h2', { class: 'gruppo' }, titolo), el('ul', { class: `locandine ${classe}` }));
    $('#risultati').append(nodo);
    return nodo;
  };
  const semplici = (titolo, carica) => {
    const nodo = sezione(titolo, 'larghe');
    return carica(cercate).then((voci) => {
      if (!attuale()) return;
      if (voci.avviso) avvisi.push(voci.avviso);
      totale += voci.length;
      nodo.hidden = !voci.length;
      $('ul', nodo).append(...voci.slice(0, MASSIMO).map((v) => v()));
      if (voci.length > MASSIMO) nodo.append(el('p', { class: 'nota resto' }, `Mostro i primi ${MASSIMO} di ${voci.length}: aggiungi una parola per restringere.`));
    }).catch((e) => { if (attuale()) avvisi.push(`${titolo}: ${e.message}`); });
  };
  const film = sezione('Film e serie TV', '');
  let esclusi = 0;
  const caricaFilm = async (pagina) => {
    const q = new URLSearchParams(attore ? { attore: attore.id } : { testo, pagina });
    try {
      const d = await chiedi(`/api/cerca?${q}`, controllo.signal);
      if (!attuale()) return;
      const presenti = new Set($$('li', film).map((n) => n.dataset.id));
      const nuovi = d.titoli.map((t) => ({ ...t, etichetta: t.tipo === 'movie' ? 'Film' : 'Serie TV' })).filter((t) => !presenti.has(`${t.tipo}${t.id}`));
      totale += nuovi.length;
      esclusi += d.esclusi;
      $('ul', film).append(...nuovi.map((t) => { const n = locandina(t); n.dataset.id = `${t.tipo}${t.id}`; return n; }));
      $('.altri', film)?.remove();
      if (d.altre) {
        film.append(el('button', { type: 'button', class: 'secondario altri', onclick: async (ev) => {
          ev.target.disabled = true;
          ev.target.textContent = 'Carico…';
          await caricaFilm(d.pagina + 1);
          if (attuale()) riepilogo();
        } }, 'Cerca altri film e serie'));
      }
      film.hidden = !$('li', film) && !d.altre;
    } catch (e) {
      if (e.name === 'AbortError' || !attuale()) return;
      $('.altri', film)?.remove();
      if (e.codice === 'chiave') {
        film.hidden = false;
        film.append(istruzioniChiave(e.message, () => cercaTutto(attore)));
      } else avvisi.push(`Film e serie TV: ${e.message}`);
    }
  };
  const riepilogo = () => {
    stato.textContent = [totale ? `${totale} ${totale === 1 ? 'risultato' : 'risultati'} per “${attore?.nome ?? testo}”.` : `Nessun risultato per “${attore?.nome ?? testo}” sui servizi dell’app.`,
      esclusi > 0 && (esclusi === 1 ? 'Un altro titolo non è sui servizi dell’app.' : `Altri ${esclusi} titoli non sono sui servizi dell’app.`), ...avvisi].filter(Boolean).join(' ');
  };
  const persone = async () => {
    const trovati = await chiedi(`/api/persone?${new URLSearchParams({ nome: testo })}`, controllo.signal).catch(() => []);
    if (attuale()) $('#persone-cerca').replaceChildren(...trovati.map(persona));
  };
  await Promise.all(attore ? [caricaFilm(1)] : [caricaFilm(1), persone(),
    ...(cercate.length ? [semplici('In TV su Sky', cercaSky), semplici('Dirette sportive', cercaDirette), semplici('Sport on demand', cercaSport)] : [])]);
  if (attuale()) riepilogo();
}
let attesaCerca;
$('#filtri-cerca').addEventListener('input', () => { clearTimeout(attesaCerca); attesaCerca = setTimeout(() => cercaTutto(), 500); });
$('#filtri-cerca').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(attesaCerca); cercaTutto(); });

// --- Navigazione ---
function vai() {
  const voci = $$('.testata nav a');
  const ondemand = location.hash === '#sky-ondemand';
  const scelta = voci.find((a) => a.hash === location.hash) ?? voci[0];
  const vista = ondemand ? 'sky-ondemand' : scelta.hash.slice(1);
  $('#parti-sky').hidden = scelta !== voci[0];
  for (const a of $$('#parti-sky a')) {
    if (a.hash === `#${vista}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const a of voci) {
    if (a === scelta) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  scelta.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('#vista-sky').hidden = vista !== 'sky';
  $('#vista-dazn').hidden = vista !== 'dazn';
  $('#vista-cerca').hidden = vista !== 'cerca';
  $('#vista-catalogo').hidden = ['sky', 'dazn', 'cerca'].includes(vista);
  document.title = `${$('img', scelta)?.alt ?? 'Cerca'}${ondemand ? ' on demand' : ''} · Guida TV`;
  scrollTo(0, 0);
  if (vista === 'sky') { if (epg.dati) disegnaEpg(true); else caricaEpg(); } else if (vista === 'dazn') {
    if (dz.eventi && Date.now() - dz.caricato < 5 * MIN) disegnaDazn(); else caricaDazn();
  } else if (vista === 'cerca') {
    if (!gl.richiesta) cercaTutto();
    // Sul TV il campo si apre con OK, altrimenti comparirebbe subito la tastiera.
    if (!$('#elenco-tv')) campoCerca.focus();
  } else {
    const servizio = ondemand ? 'sky' : vista;
    if (cat.servizio !== servizio) filtri.reset();
    // TMDB elenca Discovery+ in Italia solo per le serie TV.
    if (cat.servizio !== servizio && servizio === 'discovery') cat.tipo = 'tv';
    cat.servizio = servizio;
    $('#tipi [data-v=sport]').hidden = !CON_SPORT.includes(servizio);
    if (!CON_SPORT.includes(servizio) && cat.tipo === 'sport') cat.tipo = 'movie';
    caricaGeneri();
    nuovoCatalogo();
  }
}
addEventListener('hashchange', vai);
vai();

// Se l'app è stata aggiornata, una pagina rimasta aperta si ricarica da sola quando ci si torna.
let versione;
async function controllaVersione() {
  if (document.hidden) return;
  try {
    const d = await chiedi('/api/versione');
    if (versione && d.versione !== versione) location.reload();
    versione = d.versione;
  } catch { /* server spento: si riprova al prossimo ritorno */ }
}
addEventListener('visibilitychange', controllaVersione);
addEventListener('focus', controllaVersione);
controllaVersione();
