// Versione per GitHub Pages: palinsesto e sport on demand arrivano da file preparati ogni tre ore,
// DAZN e TMDB sono interrogati dal telefono. La chiave TMDB resta solo nel telefono.
import { api, Errore, impostaChiave } from '../dati.js';

window.GUIDA_WEB = {
  leggiChiave() { try { return localStorage.getItem('chiave-tmdb') || ''; } catch { return ''; } },
  salvaChiave(v) { try { localStorage.setItem('chiave-tmdb', v.trim()); } catch { /* navigazione privata */ } },
};
impostaChiave(window.GUIDA_WEB.leggiChiave);

const rete = window.fetch.bind(window);
const risposta = (stato, dati) => new Response(JSON.stringify(dati), { status: stato, headers: { 'Content-Type': 'application/json' } });

async function file(nome, signal) {
  let r;
  try { r = await rete(`dati/${nome}.json`, { signal, cache: 'no-cache' }); } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Errore(502, 'rete', 'Controlla la connessione a internet e riprova.');
  }
  if (!r.ok) throw new Errore(404, 'assente', 'I dati di questa giornata non sono ancora disponibili.');
  return r.json();
}

async function risolvi(url, signal) {
  const { pathname: p, searchParams: q } = url;
  if (p === '/api/versione') return file('versione', signal);
  if (p === '/api/palinsesto') return file(`palinsesto-${q.get('giorno')}`, signal);
  if (p === '/api/sport' && q.get('servizio') === 'sky') return file('sport', signal);
  if (p === '/api/sport-scheda') return (await file('sport-schede', signal))[q.get('percorso')] ?? {};
  return api(url);
}

window.fetch = async (url, opzioni = {}) => {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return rete(url, opzioni);
  try {
    const dati = await risolvi(new URL(url, 'http://locale'), opzioni.signal);
    if (opzioni.signal?.aborted) throw new DOMException('Annullata', 'AbortError');
    return risposta(200, dati);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    if (!(e instanceof Errore)) console.error(e);
    return risposta(e.stato ?? 500, { codice: e.codice ?? 'interno', errore: e instanceof Errore ? e.message : 'Errore interno.' });
  }
};
