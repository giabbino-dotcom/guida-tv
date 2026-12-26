// Funzioni pure: date, normalizzazione del palinsesto e dei titoli TMDB.
const FUSO = 'Europe/Rome';
const SKY = 'https://guidatv.sky.it';

const formati = new Map();
const parti = (fuso) => formati.get(fuso) ?? formati.set(fuso, new Intl.DateTimeFormat('en-CA', {
  timeZone: fuso, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})).get(fuso);

export function scartoFuso(ms, fuso = FUSO) {
  const p = Object.fromEntries(parti(fuso).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Istante (ms) in cui nel fuso indicato sono le `ora` del giorno AAAA-MM-GG. */
export function istanteLocale(fuso, giorno, ora, piuGiorni = 0) {
  const [a, m, g] = giorno.split('-').map(Number);
  const locale = Date.UTC(a, m - 1, g + piuGiorni, ora);
  return locale - scartoFuso(locale - scartoFuso(locale, fuso), fuso);
}
export const istanteRoma = (giorno, ora, piuGiorni) => istanteLocale(FUSO, giorno, ora, piuGiorni);

export function giornoValido(g) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g ?? '')) return false;
  const d = new Date(`${g}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(g);
}

/** La giornata televisiva va dalle 6 alle 6 del giorno dopo. */
export function finestraGiorno(giorno) {
  return { inizio: istanteRoma(giorno, 6), fine: istanteRoma(giorno, 6, 1) };
}

const PREFISSO = /^S\d+\s*Ep?\s*\d+\s*-\s*/i;
const SOLO_EPISODIO = /^Ep\.?\s*\d+$/i;
const immagine = (ev, chiavi) => {
  for (const k of chiavi) {
    const url = ev.content?.imagesMap?.find((i) => i.key === k)?.img?.url;
    if (url) return SKY + url;
  }
  return null;
};
const plausibile = (n, max) => (Number.isInteger(n) && n > 0 && n <= max ? n : null);

const SIGLE = /^(nba|nfl|nhl|atp|wta|uefa|ucl|f1|wec|lba|pga|dp|usa)$/i;
const GENERICI = /^(calcio|motori|basket|tennis|golf|altri|sport)$/;

/** Dal link "/sport/premier-league/..." ricava la competizione: "Premier League". */
function competizione(url) {
  const slug = url?.match(/^\/sport\/([a-z0-9-]+)\//)?.[1];
  if (!slug || GENERICI.test(slug)) return null;
  return slug.split('-').map((p) => (SIGLE.test(p) ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join(' ');
}

function tipoSport({ genre, subgenre }) {
  const tipo = subgenre?.name;
  if (genre?.name === 'Informazione' && tipo === 'Sport') return 'Notizie sportive';
  if (genre?.name !== 'Sport') return null;
  return !tipo || ['-', 'Altri', 'Sport'].includes(tipo) ? 'Altri sport' : tipo;
}

export function normalizzaEvento(ev) {
  const inizio = Date.parse(ev.starttime);
  const fine = Date.parse(ev.endtime);
  if (!(fine > inizio)) return null;
  const c = ev.content ?? {};
  const completo = ev.epgEventTitle || ev.eventTitle || c.contentTitle || 'Senza titolo';
  let titolo = completo.replace(PREFISSO, '').trim();
  let sottotitolo;
  if (PREFISSO.test(completo)) {
    const sigla = `S${plausibile(c.seasonNumber, 99) ?? '?'} E${plausibile(c.episodeNumber, 9999) ?? '?'}`;
    const nome = ev.eventTitle !== titolo && !SOLO_EPISODIO.test(ev.eventTitle ?? '') ? ev.eventTitle : null;
    sottotitolo = [sigla.includes('?') ? null : sigla, nome].filter(Boolean).join(' · ');
  } else {
    // Nello sport i numeri di stagione ed episodio sono interni: vale di più la competizione.
    sottotitolo = competizione(c.url);
    if (sottotitolo && SOLO_EPISODIO.test(titolo)) [titolo, sottotitolo] = [sottotitolo, titolo];
  }
  const generi = [c.genre?.name, c.subgenre?.name].filter((x) => x && x !== '-');
  return {
    id: String(ev.eventId), canale: ev.channel?.id, inizio, fine, titolo,
    sottotitolo: sottotitolo || null,
    trama: ev.eventSynopsis?.replace(/^S\d+\s*Ep?\s*\d+\s*/i, '').replace(/^(\.\.\.|-)\s*/, '') || null,
    sport: tipoSport(c),
    genere: [...new Set(generi)].join(' · ') || null,
    immagine: immagine(ev, ['scene', 'background', 'cover']),
    link: c.url ? SKY + c.url : null,
  };
}

export function componiPalinsesto(eventi, { inizio, fine }) {
  const visti = new Set();
  const perCanale = {};
  for (const grezzo of eventi) {
    const e = normalizzaEvento(grezzo);
    if (!e || e.fine <= inizio || e.inizio >= fine || visti.has(e.id)) continue;
    visti.add(e.id);
    const { canale, ...resto } = e;
    (perCanale[canale] ??= []).push(resto);
  }
  for (const lista of Object.values(perCanale)) lista.sort((a, b) => a.inizio - b.inizio);
  return perCanale;
}

const DAZN_IMG = 'https://image.discovery.indazn.com/eu/v2/eu/image';
const STATI_DAZN = { Live: 'diretta', UpComing: 'programma', CatchUp: 'concluso' };

/** Evento del calendario DAZN; i canali sempre in onda hanno stato "canale". */
export function normalizzaDazn(t) {
  const inizio = Date.parse(t.Start);
  const stato = t.IsLinear ? 'canale' : STATI_DAZN[t.Type];
  if (!stato || Number.isNaN(inizio)) return null;
  const fine = Date.parse(t.End);
  return {
    id: t.Id, stato, inizio, fine: t.IsLinear || Number.isNaN(fine) ? null : fine,
    titolo: t.Title?.trim() || 'Senza titolo',
    sport: t.IsLinear || t.Sport?.Title === 'OTHER' ? 'Altro' : t.Sport?.Title ?? 'Altro',
    competizione: t.IsLinear ? null : t.Competition?.Title?.trim() || null,
    descrizione: t.Description?.trim() || null,
    immagine: t.Image?.Id
      ? `${DAZN_IMG}?${new URLSearchParams({ id: t.Image.Id, quality: '70', width: '960', height: '540', resizeAction: 'fill', format: 'jpeg' })}` : null,
  };
}

export const SERVIZI = {
  // Now e Sky hanno la stessa programmazione: contano come un solo servizio.
  sky: { nome: 'Sky', voci: ['sky go', 'now tv', 'now'], logo: '/1Yvl9eP3pmktqChitnFhHJHcBtX.png' },
  netflix: { nome: 'Netflix', voci: ['netflix'] },
  prime: { nome: 'Prime Video', voci: ['amazon prime video'] },
  // "Apple TV Store" è il noleggio: resta fuori.
  apple: { nome: 'Apple TV', voci: ['apple tv', 'apple tv plus'] },
  hbo: { nome: 'HBO Max', voci: ['hbo max', 'max'] },
  paramount: { nome: 'Paramount+', voci: ['paramount plus'] },
  discovery: { nome: 'Discovery+', voci: ['discovery plus'] },
};

/** "Paramount+ Basic with Ads" -> "paramount plus": i piani dello stesso servizio contano insieme. */
const nomeBase = (n) => n.toLowerCase().replace(/\s*\+/g, ' plus')
  .replace(/\b(with ads|basic|standard|premium|essential)\b/g, '').replace(/\s+/g, ' ').trim();

/** Id dei fornitori in abbonamento, esclusi i canali aggiuntivi ("... Amazon Channel"). */
export function idFornitori(lista, servizio) {
  const { voci } = SERVIZI[servizio];
  return lista.filter((p) => voci.includes(nomeBase(p.provider_name))).map((p) => p.provider_id);
}

/** Dove si vede un titolo in Italia: abbonamenti e servizi gratuiti, altrimenti noleggio o acquisto. */
export function piattaforme(it = {}) {
  const trovate = new Map();
  const canali = new Map();
  for (const p of [...(it.flatrate ?? []), ...(it.free ?? []), ...(it.ads ?? [])]) {
    const base = nomeBase(p.provider_name);
    const nota = Object.values(SERVIZI).find((s) => s.voci.includes(base));
    const nome = nota?.nome ?? p.provider_name;
    const dove = /\bchannel\b/i.test(p.provider_name) ? canali : trovate;
    if (!dove.has(nome)) dove.set(nome, { nome, logo: img(nota?.logo ?? p.logo_path, 'w92'), nota: Boolean(nota) });
  }
  // I canali aggiuntivi ("... Amazon Channel") contano solo se il titolo non è altrove.
  const elenco = [...(trovate.size ? trovate : canali).values()].sort((a, b) => b.nota - a.nota);
  return { servizi: elenco.map(({ nome, logo }) => ({ nome, logo })), noleggio: Boolean(it.rent?.length || it.buy?.length) };
}

const TMDB_IMG = 'https://image.tmdb.org/t/p/';
export const img = (path, taglia) => (path ? `${TMDB_IMG}${taglia}${path}` : null);

/** Vero per le produzioni italiane e per i titoli che TMDB ha in versione italiana (trama o titolo tradotto). */
export function inItaliano(t) {
  const titolo = t.title ?? t.name ?? '';
  if (/\p{L}/u.test(titolo) && !/\p{Script=Latin}/u.test(titolo)) return false;
  return t.original_language === 'it' || Boolean(t.overview) || titolo !== (t.original_title ?? t.original_name);
}

export function normalizzaTitolo(t, tipo) {
  return {
    id: t.id, tipo,
    titolo: t.title ?? t.name,
    data: t.release_date || t.first_air_date || null,
    anno: (t.release_date ?? t.first_air_date ?? '').slice(0, 4) || null,
    voto: t.vote_count > 0 ? Math.round(t.vote_average * 10) / 10 : null,
    locandina: img(t.poster_path, 'w342'),
  };
}

// --- Pagine pubbliche di nowtv.it (sport on demand di Sky) ---
export const PERCORSO_NOW = /^\/streaming\/[a-z0-9.%'_-]+\/[A-Za-z0-9_]+$/;

const ENTITA = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const testoHtml = (t) => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (tutto, hex, dec, nome) => {
  if (nome) return ENTITA[nome.toLowerCase()] ?? tutto;
  return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec));
}).trim();
const attributo = (tag, nome) => {
  const v = tag.match(new RegExp(`\\s${nome}="([^"]*)"`))?.[1];
  return v ? testoHtml(v) : null;
};
const immagineNow = (u) => (u?.startsWith('https://pixel.disco.nowtv.it/') ? u : null);

/** Titoli della griglia "Storie di Sport"; il resto della pagina sono consigli non sportivi. */
export function leggiGrigliaSport(html) {
  const inizio = html.search(/data-tracking-context="Storie di Sport"/i);
  if (inizio < 0) return [];
  return html.slice(inizio).split(/(?=<a\s)/).slice(1)
    .map((pezzo) => ({ tag: pezzo.slice(0, pezzo.indexOf('>') + 1), pezzo }))
    .filter(({ tag }) => attributo(tag, 'data-testid') === 'grid-tile' && PERCORSO_NOW.test(attributo(tag, 'href') ?? ''))
    .map(({ tag, pezzo }) => {
      const figura = pezzo.match(/<img[^>]*data-testid="tile-image"[^>]*>/)?.[0] ?? '';
      return {
        percorso: attributo(tag, 'href'), titolo: attributo(tag, 'aria-label'),
        canale: attributo(pezzo.match(/<img[^>]*ib-channel-logo-image[^>]*>/)?.[0] ?? '', 'alt'),
        immagine: immagineNow(attributo(figura, 'src')),
      };
    }).filter((t) => t.titolo);
}

/** Programmi di Sky Sport presenti nella mappa del sito Now, senza le singole puntate. */
export function programmiSkySport(xml) {
  const trovati = xml.matchAll(/<loc>https:\/\/www\.nowtv\.it(\/streaming\/[^/<]+\/skysport_[^/<]+)/g);
  return [...new Set([...trovati].map((m) => m[1]))].filter((p) => PERCORSO_NOW.test(p));
}

export function leggiSchedaNow(html) {
  let dati = {};
  for (const [, json] of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(json);
      dati = [d, ...(d['@graph'] ?? [])].find((x) => x.name && x.description) ?? dati;
    } catch { /* blocco non valido: si prova il successivo */ }
  }
  const og = html.match(/<meta[^>]*property="og:image"[^>]*>/)?.[0] ?? '';
  return {
    titolo: dati.name ? testoHtml(dati.name) : null, trama: dati.description ? testoHtml(dati.description) : null,
    stagioni: dati.numberOfSeasons ?? null, puntate: dati.numberOfEpisodes ?? null,
    immagine: immagineNow(attributo(og, 'content')),
  };
}
