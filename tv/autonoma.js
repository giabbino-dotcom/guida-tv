// App installata sul TV: le richieste "/api/..." sono risolte qui, senza server.
import { api, Errore, impostaChiave } from '../dati.js';

impostaChiave(() => window.CHIAVE_TMDB || '');
const rete = window.fetch.bind(window);
const risposta = (stato, dati) => new Response(JSON.stringify(dati), { status: stato, headers: { 'Content-Type': 'application/json' } });

window.fetch = async (url, opzioni) => {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return rete(url, opzioni);
  if (url === '/api/versione') return risposta(200, { versione: 1 });
  try {
    const dati = await api(new URL(url, 'http://locale'));
    if (opzioni && opzioni.signal && opzioni.signal.aborted) throw new DOMException('Annullata', 'AbortError');
    return risposta(200, dati);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    if (!(e instanceof Errore)) console.error(e);
    return risposta(e.stato || 500, { codice: e.codice || 'interno', errore: e instanceof Errore ? e.message : 'Errore interno.' });
  }
};
