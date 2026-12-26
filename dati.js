// Raccolta dei dati dalle fonti: la usano sia il server sia l'app per TV.
import { CANALI } from './canali.js';
import { eventiSportivi, PAROLE_SPORT } from './eventi.js';
import { componiPalinsesto, finestraGiorno, giornoValido, idFornitori, img, inItaliano, istanteRoma, leggiGrigliaSport, leggiSchedaNow, normalizzaDazn, normalizzaTitolo, PERCORSO_NOW, piattaforme, programmiSkySport, scartoFuso, SERVIZI } from './lib.js';
import { disciplina, PRODUZIONI_SKY } from './sportsky.js';

const MIN = 60_000;
const ORA = 60 * MIN;

let leggiChiave = () => '';
/** Il server legge la chiave TMDB da .env, l'app TV la porta nel pacchetto. */
export const impostaChiave = (f) => { leggiChiave = f; };

export class Errore extends Error {
  constructor(stato, codice, messaggio) { super(messaggio); this.stato = stato; this.codice = codice; }
}

// --- Cache in memoria: evita di interrogare le fonti a ogni clic ---
const cache = new Map();
function conCache(chiave, durata, carica) {
  const voce = cache.get(chiave);
  if (voce && voce.scade > Date.now()) return voce.valore;
  const valore = carica();
  cache.delete(chiave);
  cache.set(chiave, { valore, scade: Date.now() + durata });
  valore.catch(() => { if (cache.get(chiave)?.valore === valore) cache.delete(chiave); });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return valore;
}

async function leggi(url, opzioni, fonte) {
  let r;
  try {
    r = await fetch(url, { ...opzioni, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Errore(502, 'fonte', `${fonte} non risponde. Controlla la connessione e riprova.`);
  }
  if (r.status === 401) throw new Errore(401, 'chiave', `${fonte} ha rifiutato la chiave API.`);
  if (r.status === 404) throw new Errore(404, 'assente', 'Titolo non trovato.');
  if (!r.ok) throw new Errore(502, 'fonte', `${fonte} ha risposto con un errore (${r.status}).`);
  return r;
}

async function leggiJson(url, opzioni = {}, fonte) {
  const r = await leggi(url, opzioni, fonte);
  try { return await r.json(); } catch { throw new Errore(502, 'fonte', `${fonte} ha inviato dati non leggibili.`); }
}

// --- Palinsesto (guida TV di Sky) ---
const SKY_API = 'https://apid.sky.it/gtv/v1';

const canali = () => conCache('canali', 12 * ORA, async () => {
  const { channels = [] } = await leggiJson(`${SKY_API}/channels?env=DTH`, {}, 'La guida TV di Sky');
  const perId = new Map(channels.map((c) => [c.id, c]));
  return CANALI.filter((c) => perId.has(c.id)).map((c) => {
    const s = perId.get(c.id);
    const nome = s.name.replace(/\s*HD$/, '').trim();
    return {
      ...c, numero: s.number,
      nome: nome === 'Sky Sport' ? `Sky Sport ${s.number}` : nome,
      logo: s.logoDark ? `https://guidatv.sky.it${s.logoDark}` : null,
    };
  });
});

// La guida di Sky accetta al massimo un giorno UTC per richiesta.
const eventiUtc = (giorno) => conCache(`sky:${giorno}`, 30 * MIN, async () => {
  const domani = new Date(Date.parse(giorno) + 24 * ORA).toISOString().slice(0, 10);
  const base = new URLSearchParams({
    from: `${giorno}T00:00:00Z`, to: `${domani}T00:00:00Z`, pageSize: '999', env: 'DTH',
    channels: (await canali()).map((c) => c.id).join(','),
  });
  const eventi = [];
  for (let pagina = 0; pagina < 10; pagina++) {
    const d = await leggiJson(`${SKY_API}/events?${base}&pageNum=${pagina}`, {}, 'La guida TV di Sky').catch((e) => {
      // I giorni passati non sono più disponibili: tra mezzanotte e le 6 basta il giorno corrente.
      if (Date.parse(domani) <= Date.now()) return { events: [] };
      throw e;
    });
    eventi.push(...(d.events ?? []));
    if (!d.events?.length || eventi.length >= (d.total ?? 0)) break;
  }
  return eventi;
});

async function palinsesto(giorno) {
  const finestra = finestraGiorno(giorno);
  const domani = new Date(Date.parse(giorno) + 24 * ORA).toISOString().slice(0, 10);
  const eventi = (await Promise.all([eventiUtc(giorno), eventiUtc(domani)])).flat();
  return { ...finestra, canali: await canali(), eventi: componiPalinsesto(eventi, finestra) };
}

// --- Calendario DAZN ---
const dazn = (giorno) => conCache(`dazn:${giorno}`, 5 * MIN, async () => {
  const q = new URLSearchParams({
    country: 'it', languageCode: 'it', openBrowse: 'true', date: giorno,
    timeZoneOffset: String(scartoFuso(istanteRoma(giorno, 12)) / MIN),
  });
  const { Tiles = [] } = await leggiJson(`https://epg.discovery.indazn.com/eu/v5/Epg?${q}`, {}, 'Il calendario DAZN');
  return { eventi: Tiles.map(normalizzaDazn).filter(Boolean).sort((a, b) => a.inizio - b.inizio) };
});

// --- Sport on demand di Sky: produzioni Sky Sport e pagine pubbliche di nowtv.it, che ha lo stesso catalogo ---
const NOW = 'https://www.nowtv.it';
const paginaNow = async (percorso) => (await leggi(NOW + percorso, {}, 'Il sito di Now')).text();
const schedaNow = (percorso) => conCache(`now:${percorso}`, 24 * ORA, async () => ({
  percorso, ...leggiSchedaNow(await paginaNow(percorso)),
}));

const catalogoNow = () => conCache('now:sport', 12 * ORA, async () => {
  const griglia = leggiGrigliaSport(await paginaNow('/in-streaming/entertainment/sport-storie-di-sport'));
  if (!griglia.length) throw new Errore(502, 'fonte', 'La pagina sportiva di Now è cambiata e non è più leggibile.');
  // La mappa del sito aggiunge i programmi di Sky Sport assenti dalla griglia; se manca, basta la griglia.
  const altri = await (async () => {
    const mappe = [...(await paginaNow('/sitemap.xml')).matchAll(/(\/sitemap-content_page_entertainment_it-\d+\.xml)/g)].map((m) => m[1]);
    const presenti = new Set(griglia.map((t) => t.percorso));
    const percorsi = (await Promise.all(mappe.map(paginaNow))).flatMap(programmiSkySport).filter((p) => !presenti.has(p));
    const schede = await Promise.all([...new Set(percorsi)].slice(0, 30).map((p) => schedaNow(p).catch(() => null)));
    return schede.filter((s) => s?.titolo).map(({ percorso, titolo, immagine }) => ({ percorso, titolo, immagine, canale: 'Sky Sport' }));
  })().catch(() => []);
  return [...griglia, ...altri];
});

/** Se il sito cambia, restano comunque le produzioni Sky Sport. */
async function sportSky() {
  const altri = await catalogoNow().catch((e) => { console.warn(e.message); return []; });
  return { titoli: [...PRODUZIONI_SKY, ...altri.map((t) => ({ ...t, sport: disciplina(t.titolo) }))] };
}

// --- Cataloghi (TMDB, disponibilità JustWatch) ---
async function tmdb(percorso, parametri = {}, durata = 6 * ORA) {
  const chiave = await leggiChiave();
  if (!chiave) throw new Errore(401, 'chiave', 'Manca la chiave TMDB.');
  const q = new URLSearchParams({ language: 'it-IT', ...parametri });
  return conCache(`tmdb:${chiave}:${percorso}?${q}`, durata, () => {
    const token = chiave.startsWith('eyJ');
    if (!token) q.set('api_key', chiave);
    return leggiJson(`https://api.themoviedb.org/3${percorso}?${q}`,
      token ? { headers: { Authorization: `Bearer ${chiave}` } } : {}, 'TMDB');
  });
}

async function fornitori(tipo, servizio) {
  const { results } = await tmdb(`/watch/providers/${tipo}`, { watch_region: 'IT' }, 24 * ORA);
  const ids = idFornitori(results, servizio);
  if (!ids.length) throw new Errore(404, 'servizio', `TMDB non elenca ${tipo === 'movie' ? 'film' : 'serie TV'} di ${SERVIZI[servizio].nome} in Italia. Prova con ${tipo === 'movie' ? 'le serie TV' : 'i film'}.`);
  return ids;
}

const ORDINI = {
  popolari: () => 'popularity.desc',
  recenti: (tipo) => (tipo === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc'),
  voto: () => 'vote_average.desc',
  titolo: (tipo) => (tipo === 'movie' ? 'title.asc' : 'name.asc'),
};

function scelta(valore, ammessi, nome) {
  if (!ammessi.includes(valore)) throw new Errore(400, 'parametro', `Parametro non valido: ${nome}.`);
  return valore;
}

async function offerte(tipo, id) {
  const w = await tmdb(`/${tipo}/${id}/watch/providers`).catch((e) => {
    if (e.stato === 404) return {};
    throw e;
  });
  return w.results?.IT ?? {};
}

async function disponibile(tipo, id, ids) {
  const it = await offerte(tipo, id);
  return [...(it.flatrate ?? []), ...(it.ads ?? [])].some((p) => ids.includes(p.provider_id));
}

/** Filtra con poche richieste alla volta, per rispettare i limiti di TMDB. */
async function soloDisponibili(titoli, tipo, ids) {
  const esiti = [];
  for (let i = 0; i < titoli.length; i += 20) {
    esiti.push(...await Promise.all(titoli.slice(i, i + 20).map((t) => disponibile(tipo, t.id, ids))));
  }
  return titoli.filter((_, i) => esiti[i]);
}

async function persone(nome) {
  if (nome.length < 2) return [];
  const { results } = await tmdb('/search/person', { query: nome }, ORA);
  return results.filter((p) => p.known_for_department === 'Acting' && p.profile_path).slice(0, 6).map((p) => ({
    id: p.id, nome: p.name, foto: img(p.profile_path, 'w185'),
    noti: (p.known_for ?? []).map((t) => t.title ?? t.name).filter(Boolean).slice(0, 2),
  }));
}

/** TMDB non filtra le serie per attore: si parte dalla sua filmografia, senza talk show e notiziari. */
async function serieConAttore(attore, ids, { genere, da, a, ordine }) {
  const { cast } = await tmdb(`/person/${attore}/tv_credits`);
  const uniche = [...new Map(cast.map((t) => [t.id, t])).values()].filter((t) => {
    const data = t.first_air_date || '';
    return inItaliano(t) && !t.genre_ids.some((g) => g === 10767 || g === 10763)
      && (!genere || t.genre_ids.includes(Number(genere)))
      && (!da || data >= da) && (!a || (data && data <= a));
  });
  const confronti = {
    recenti: (x, y) => (y.first_air_date || '').localeCompare(x.first_air_date || ''),
    popolari: (x, y) => y.popularity - x.popularity,
    voto: (x, y) => y.vote_average - x.vote_average,
    titolo: (x, y) => x.name.localeCompare(y.name, 'it'),
  };
  return (await soloDisponibili(uniche, 'tv', ids)).sort(confronti[ordine]);
}

async function catalogo(q) {
  const servizio = scelta(q.get('servizio'), Object.keys(SERVIZI), 'servizio');
  const tipo = scelta(q.get('tipo'), ['movie', 'tv'], 'tipo');
  const pagina = Math.min(500, Math.max(1, Number.parseInt(q.get('pagina') ?? '1', 10) || 1));
  const cerca = (q.get('cerca') ?? '').trim().slice(0, 100);

  if (cerca) {
    // Solo i titoli del servizio: TMDB non filtra la ricerca, quindi si leggono più pagine se ne restano pochi.
    const titoli = [];
    for (let p = pagina; ; p++) {
      const d = await tmdb(`/search/${tipo}`, { query: cerca, page: String(p) }, ORA);
      const trovati = await Promise.all(d.results.filter(inItaliano).map(async (t) => ({
        ...normalizzaTitolo(t, tipo), dove: piattaforme(await offerte(tipo, t.id)),
      })));
      titoli.push(...trovati.filter((t) => t.dove.some((s) => s.id === servizio)));
      const altre = p < Math.min(d.total_pages, 500);
      if (!altre || titoli.length >= 10 || p - pagina >= 4) {
        // Dopo cento risultati senza nemmeno un titolo del servizio non ha senso continuare.
        return { titoli, totale: null, pagina: p, altre: altre && titoli.length > 0 };
      }
    }
  }

  const ids = await fornitori(tipo, servizio);
  const ordine = scelta(q.get('ordine') || 'popolari', Object.keys(ORDINI), 'ordine');
  const filtri = {
    watch_region: 'IT', with_watch_providers: ids.join('|'),
    sort_by: ORDINI[ordine](tipo),
  };
  const attore = /^\d+$/.test(q.get('attore') ?? '') ? q.get('attore') : null;
  const genere = /^\d+$/.test(q.get('genere') ?? '') ? q.get('genere') : null;
  const periodo = (q.get('periodo') ?? '').match(/^(\d{4})-(\d{4})$/);
  const da = periodo && `${periodo[1]}-01-01`;
  let a = periodo && `${periodo[2]}-12-31`;
  // L'ordine per data non deve aprirsi con titoli annunciati ma non ancora usciti.
  const oggi = new Date().toISOString().slice(0, 10);
  if (ordine === 'recenti' && (!a || a > oggi)) a = oggi;

  if (attore && tipo === 'tv') {
    const serie = await serieConAttore(attore, ids, { genere, da, a, ordine });
    return { titoli: serie.map((t) => normalizzaTitolo(t, tipo)), totale: serie.length, pagina: 1, altre: false };
  }
  if (attore) filtri.with_cast = attore;
  if (genere) filtri.with_genres = genere;
  if (ordine === 'voto') filtri['vote_count.gte'] = attore ? '10' : '200';
  const campo = tipo === 'movie' ? 'primary_release_date' : 'first_air_date';
  if (da) filtri[`${campo}.gte`] = da;
  if (a) filtri[`${campo}.lte`] = a;
  // TMDB non filtra per versione italiana: si leggono più pagine finché i titoli rimasti bastano.
  // Per questo il totale non si conosce in anticipo.
  const titoli = [];
  let ultima = pagina;
  let altre = true;
  for (; ; ultima++) {
    const d = await tmdb(`/discover/${tipo}`, { ...filtri, page: String(ultima) });
    titoli.push(...d.results.filter(inItaliano));
    altre = ultima < Math.min(d.total_pages, 500);
    if (!altre || titoli.length >= 20 || ultima - pagina >= 4) break;
  }
  return { titoli: titoli.map((t) => normalizzaTitolo(t, tipo)), totale: null, pagina: ultima, altre };
}

/** Film e serie con un titolo o un attore, su tutti i servizi dell'app insieme. */
async function cercaOvunque(q) {
  const attore = /^\d+$/.test(q.get('attore') ?? '') ? q.get('attore') : null;
  const testo = (q.get('testo') ?? '').trim().slice(0, 100);
  const prima = Math.min(500, Math.max(1, Number.parseInt(q.get('pagina') ?? '1', 10) || 1));
  if (!attore && !testo) return { titoli: [], esclusi: 0, pagina: 1, altre: false };
  const titoli = [];
  let esclusi = 0;
  const aggiungi = async (trovati) => {
    // Poche richieste alla volta, per rispettare i limiti di TMDB.
    for (let i = 0; i < trovati.length; i += 20) {
      for (const t of await Promise.all(trovati.slice(i, i + 20).map(async (x) => ({ ...x, dove: piattaforme(await offerte(x.tipo, x.id)) })))) {
        if (t.dove.length) titoli.push(t); else esclusi++;
      }
    }
  };
  if (attore) {
    const ids = async (tipo) => (await Promise.all(Object.keys(SERVIZI).map((s) => fornitori(tipo, s).catch((e) => {
      if (e.codice === 'servizio') return [];
      throw e;
    })))).flat();
    const film = [];
    for (let pagina = 1; pagina <= 5; pagina++) {
      const d = await tmdb('/discover/movie', { watch_region: 'IT', with_watch_providers: (await ids('movie')).join('|'), with_cast: attore, sort_by: 'popularity.desc', page: String(pagina) });
      film.push(...d.results.filter(inItaliano).map((t) => ({ ...normalizzaTitolo(t, 'movie'), peso: t.popularity })));
      if (pagina >= d.total_pages) break;
    }
    const serie = (await serieConAttore(attore, await ids('tv'), { ordine: 'popolari' })).map((t) => ({ ...normalizzaTitolo(t, 'tv'), peso: t.popularity }));
    await aggiungi([...film, ...serie].sort((a, b) => b.peso - a.peso).map(({ peso, ...t }) => t));
    return { titoli, esclusi: 0, pagina: 1, altre: false };
  }
  for (let pagina = prima; ; pagina++) {
    const [film, serie] = await Promise.all(['movie', 'tv'].map(async (tipo) => {
      const d = await tmdb(`/search/${tipo}`, { query: testo, page: String(pagina) }, ORA);
      return { pagine: d.total_pages, titoli: d.results.filter(inItaliano).map((t) => normalizzaTitolo(t, tipo)) };
    }));
    // Film e serie alternati: così i più pertinenti di entrambi restano in alto.
    const misti = [];
    for (let i = 0; i < Math.max(film.titoli.length, serie.titoli.length); i++) misti.push(film.titoli[i], serie.titoli[i]);
    await aggiungi(misti.filter(Boolean));
    const altre = pagina < Math.min(500, Math.max(film.pagine, serie.pagine));
    if (!altre || titoli.length >= 10 || pagina - prima >= 2) return { titoli, esclusi, pagina, altre };
  }
}

/** Documentari, serie e programmi sportivi di un servizio, dal più recente. */
async function titoliSportivi(servizio) {
  const ricerche = ['movie', 'tv'].flatMap((tipo) => Object.entries(PAROLE_SPORT).map(([sport, parole]) => ({ tipo, sport, parole })));
  const ids = {};
  for (const tipo of ['movie', 'tv']) ids[tipo] = (await fornitori(tipo, servizio).catch((e) => { if (e.codice === 'servizio') return []; throw e; })).join('|');
  const trovati = new Map();
  const cerca = async ({ tipo, sport, parole }) => {
    if (!ids[tipo]) return [];
    const esiti = [];
    for (let pagina = 1; pagina <= 5; pagina++) {
      // 99 = documentari, 10764 = reality (solo serie).
      const d = await tmdb(`/discover/${tipo}`, {
        watch_region: 'IT', with_watch_providers: ids[tipo], with_keywords: parole, with_genres: '99|10764', page: String(pagina),
      });
      esiti.push(...d.results);
      if (pagina >= d.total_pages) break;
    }
    return esiti.filter(inItaliano).map((t) => ({ ...normalizzaTitolo(t, tipo), sport }));
  };
  // Poche richieste alla volta, per rispettare i limiti di TMDB.
  for (let i = 0; i < ricerche.length; i += 16) {
    for (const t of (await Promise.all(ricerche.slice(i, i + 16).map(cerca))).flat()) {
      if (!trovati.has(`${t.tipo}${t.id}`)) trovati.set(`${t.tipo}${t.id}`, t);
    }
  }
  return [...trovati.values()].sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''));
}

async function sport(servizio) {
  if (servizio === 'sky') return { eventi: [], ...await sportSky() };
  return { eventi: eventiSportivi(servizio), titoli: await titoliSportivi(servizio) };
}

async function scheda(tipo, id) {
  const d = await tmdb(`/${tipo}/${id}`, {
    append_to_response: 'credits,videos,watch/providers', include_video_language: 'it,en',
  });
  const it = d['watch/providers']?.results?.IT ?? {};
  const video = (d.videos?.results ?? []).filter((v) => v.site === 'YouTube' && v.type === 'Trailer');
  const trailer = video.find((v) => v.iso_639_1 === 'it') ?? video[0];
  return {
    ...normalizzaTitolo(d, tipo),
    trama: d.overview || null,
    sfondo: img(d.backdrop_path, 'w1280'),
    generi: d.genres.map((g) => g.name),
    durata: d.runtime || null,
    stagioni: d.number_of_seasons ?? null,
    cast: (d.credits?.cast ?? []).slice(0, 6).map((c) => ({ id: c.id, nome: c.name })),
    servizi: piattaforme(it),
    trailer: trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}` : null,
  };
}

export async function api(url) {
  const { pathname: p, searchParams: q } = url;
  if (p === '/api/palinsesto') {
    if (!giornoValido(q.get('giorno'))) throw new Errore(400, 'parametro', 'Data non valida.');
    return palinsesto(q.get('giorno'));
  }
  if (p === '/api/dazn') {
    if (!giornoValido(q.get('giorno'))) throw new Errore(400, 'parametro', 'Data non valida.');
    return dazn(q.get('giorno'));
  }
  if (p === '/api/sport') return sport(scelta(q.get('servizio'), ['sky', 'netflix', 'prime', 'discovery'], 'servizio'));
  if (p === '/api/sport-scheda') {
    if (!PERCORSO_NOW.test(q.get('percorso') ?? '')) throw new Errore(400, 'parametro', 'Titolo non valido.');
    return schedaNow(q.get('percorso'));
  }
  if (p === '/api/dirette') return { eventi: eventiSportivi() };
  if (p === '/api/cerca') return cercaOvunque(q);
  if (p === '/api/persone') return persone((q.get('nome') ?? '').trim().slice(0, 100));
  if (p === '/api/catalogo') return catalogo(q);
  if (p === '/api/generi') {
    const tipo = scelta(q.get('tipo'), ['movie', 'tv'], 'tipo');
    return (await tmdb(`/genre/${tipo}/list`, {}, 24 * ORA)).genres;
  }
  const m = p.match(/^\/api\/titolo\/(movie|tv)\/(\d+)$/);
  if (m) return scheda(m[1], m[2]);
  throw new Errore(404, 'assente', 'Risorsa inesistente.');
}
