import test from 'node:test';
import assert from 'node:assert/strict';
import { componiPalinsesto, finestraGiorno, giornoValido, idFornitori, istanteRoma, leggiGrigliaSport, leggiSchedaNow, normalizzaDazn, normalizzaEvento, inItaliano, piattaforme, programmiSkySport } from '../lib.js';

const iso = (ms) => new Date(ms).toISOString();
const ev = (id, a, b, extra = {}) => ({ eventId: id, starttime: a, endtime: b, eventTitle: 'X', channel: { id: 1 }, content: {}, ...extra });
import { eventiSportivi } from '../eventi.js';
import { disciplina, PRODUZIONI_SKY } from '../sportsky.js';

test('ora italiana, legale e solare', () => {
  assert.equal(iso(istanteRoma('2026-12-26', 6)), '2026-12-26T05:00:00.000Z');
  assert.equal(iso(istanteRoma('2026-07-01', 6)), '2026-07-01T04:00:00.000Z');
});

test('le giornate del cambio d’ora durano 23 e 25 ore', () => {
  const ore = (g) => { const f = finestraGiorno(g); return (f.fine - f.inizio) / 3600_000; };
  assert.equal(ore('2026-03-28'), 23);
  assert.equal(ore('2026-10-24'), 25);
  assert.equal(ore('2026-12-31'), 24);
});

test('date non valide', () => {
  assert.ok(giornoValido('2026-12-26'));
  for (const g of ['2026-02-30', '26-12-2026', '', null]) assert.ok(!giornoValido(g));
});

test('palinsesto: tiene chi è in corso alle 6, scarta fuori finestra e doppioni', () => {
  const p = componiPalinsesto([
    ev('b', '2026-12-26T06:00:00Z', '2026-12-26T07:00:00Z'),
    ev('a', '2026-12-26T04:00:00Z', '2026-12-26T06:00:00Z'),
    ev('a', '2026-12-26T04:00:00Z', '2026-12-26T06:00:00Z'),
    ev('prima', '2026-12-26T03:00:00Z', '2026-12-26T05:00:00Z'),
    ev('rotto', '2026-12-26T08:00:00Z', '2026-12-26T08:00:00Z'),
  ], finestraGiorno('2026-12-26'));
  assert.deepEqual(p[1].map((e) => e.id), ['a', 'b']);
});

test('titolo della serie ed episodio separati', () => {
  const e = normalizzaEvento(ev('1', '2026-12-26T00:00:00Z', '2026-12-26T00:20:00Z', {
    eventTitle: 'Bacio analizzato', epgEventTitle: 'S10 Ep23 - Frasier', content: { seasonNumber: 10, episodeNumber: 23 },
  }));
  assert.equal(e.titolo, 'Frasier');
  assert.equal(e.sottotitolo, 'S10 E23 · Bacio analizzato');
});

test('fornitori: esclude i canali aggiuntivi', () => {
  const l = [[8, 'Netflix'], [1796, 'Netflix Standard with Ads'], [119, 'Amazon Prime Video'], [10, 'Amazon Video'], [99, 'MGM Plus Amazon Channel']]
    .map(([provider_id, provider_name]) => ({ provider_id, provider_name }));
  assert.deepEqual(idFornitori(l, 'netflix'), [8, 1796]);
  assert.deepEqual(idFornitori(l, 'prime'), [119]);
  assert.deepEqual(idFornitori([{ provider_id: 39, provider_name: 'Now TV' }, { provider_id: 29, provider_name: 'Sky Go' }], 'sky'), [39, 29]);
});

test('sport: mostra la competizione, non i numeri interni', () => {
  const sport = (eventTitle, url) => normalizzaEvento(ev('1', '2026-12-26T00:00:00Z', '2026-12-26T01:00:00Z', {
    eventTitle, epgEventTitle: eventTitle, content: { url, seasonNumber: 2026, episodeNumber: 163 },
  }));
  const partita = sport('Aston Villa - Leeds United', '/sport/premier-league/aston-villa/x');
  assert.deepEqual([partita.titolo, partita.sottotitolo], ['Aston Villa - Leeds United', 'Premier League']);
  const anonimo = sport('Ep.10', '/sport/nba-action/ep10/x');
  assert.deepEqual([anonimo.titolo, anonimo.sottotitolo], ['NBA Action', 'Ep.10']);
  const tipo = (genere, sotto) => normalizzaEvento(ev('1', '2026-12-26T00:00:00Z', '2026-12-26T01:00:00Z', { content: { genre: { name: genere }, subgenre: { name: sotto } } })).sport;
  assert.deepEqual([tipo('Sport', 'Tennis'), tipo('Sport', 'Altri'), tipo('Informazione', 'Sport'), tipo('Film', 'Azione')], ['Tennis', 'Altri sport', 'Notizie sportive', null]);
  assert.equal(sport('GP: Gara', '/sport/motori/gp/x').sottotitolo, null);
});

test('fornitori: HBO Max, Paramount+ e Discovery+ con i loro piani', () => {
  const nomi = ['HBO Max', 'HBO Max Amazon Channel', 'Paramount Plus', 'Paramount+ Basic with Ads', 'Paramount+ Amazon Channel', 'Discovery+', 'Discovery Plus', 'Discovery+ Amazon Channel'];
  const l = nomi.map((provider_name, provider_id) => ({ provider_id, provider_name }));
  assert.deepEqual(idFornitori(l, 'hbo'), [0]);
  assert.deepEqual(idFornitori(l, 'paramount'), [2, 3]);
  assert.deepEqual(idFornitori(l, 'discovery'), [5, 6]);
});

test('DAZN: stati, canali sempre in onda ed eventi senza fine', () => {
  const t = { Id: '1', Title: 'A - B', Start: '2026-12-27T14:00:00Z', End: null, IsLinear: false, Sport: { Title: 'Calcio' }, Competition: { Title: 'Serie BKT' } };
  const futuro = normalizzaDazn({ ...t, Type: 'UpComing' });
  assert.deepEqual([futuro.stato, futuro.fine, futuro.competizione, futuro.immagine], ['programma', null, 'Serie BKT', null]);
  assert.equal(normalizzaDazn({ ...t, Type: 'CatchUp' }).stato, 'concluso');
  const canale = normalizzaDazn({ ...t, Type: 'Live', IsLinear: true, End: '3000-01-01T00:00:00Z' });
  assert.deepEqual([canale.stato, canale.fine], ['canale', null]);
  assert.equal(normalizzaDazn({ ...t, Type: 'Ignoto' }), null);
});

test('Sport on demand: legge solo la griglia sportiva, la mappa del sito e la scheda', () => {
  const casella = (href, nome, id = 'grid-tile') => `<a class="x" aria-label="${nome}" href="${href}" data-testid="${id}"><img class="ib-channel-logo-image" src="x" alt="Sky Arte"/><img hidden="" src="https://pixel.disco.nowtv.it/a?b=1&amp;c=2" data-testid="tile-image"/></a>`;
  const html = `${casella('/streaming/prima/R_0', 'Prima')}<div data-tracking-context="Storie di Sport">${casella('/streaming/ago/R_1_HD', 'L&#x27;Ago')}${casella('/streaming/altro/R_2', 'Altro', 'tile')}${casella('https://male.example/x', 'Male')}</div>`;
  assert.deepEqual(leggiGrigliaSport(html), [{ percorso: '/streaming/ago/R_1_HD', titolo: "L'Ago", canale: 'Sky Arte', immagine: 'https://pixel.disco.nowtv.it/a?b=1&c=2' }]);
  assert.deepEqual(leggiGrigliaSport('<html></html>'), []);
  const loc = 'https://www.nowtv.it/streaming/radici/skysport_7';
  assert.deepEqual(programmiSkySport(`<loc>${loc}</loc><loc>${loc}/seasons/1</loc><loc>https://www.nowtv.it/streaming/x/skyuno_1</loc>`), ['/streaming/radici/skysport_7']);
  const s = leggiSchedaNow('<script type="application/ld+json">{"@graph":[{"name":"Radici","description":"Storia","numberOfEpisodes":7},{}]}</script>');
  assert.deepEqual([s.titolo, s.trama, s.puntate], ['Radici', 'Storia', 7]);
});

test('Apple TV: solo abbonamento, senza noleggio e canali', () => {
  const lista = [[350, 'Apple TV'], [2, 'Apple TV Store'], [2243, 'Apple TV Amazon Channel'], [1853, 'Paramount Plus Apple TV channel']]
    .map(([provider_id, provider_name]) => ({ provider_id, provider_name }));
  assert.deepEqual(idFornitori(lista, 'apple'), [350]);
});

test('Piattaforme di un titolo: piani uniti, servizi noti per primi, noleggio a parte', () => {
  const p = (...nomi) => nomi.map((provider_name) => ({ provider_name, logo_path: '/a.png' }));
  const r = piattaforme({ flatrate: p('Disney Plus', 'Netflix', 'Netflix Standard with Ads', 'HBO Max Amazon Channel'), rent: p('Apple TV Store') });
  assert.deepEqual(r.servizi.map((s) => s.nome), ['Netflix', 'Disney Plus']);
  assert.equal(r.noleggio, true);
  assert.deepEqual(piattaforme({ flatrate: p('MGM Plus Amazon Channel') }).servizi.map((s) => s.nome), ['MGM Plus Amazon Channel']);
  assert.deepEqual(piattaforme(), { servizi: [], noleggio: false });
});

test('Now e Sky Go compaiono una volta sola, come Sky', () => {
  const r = piattaforme({ flatrate: [{ provider_name: 'Now TV', logo_path: '/n.png' }, { provider_name: 'Sky Go', logo_path: '/s.png' }] });
  assert.deepEqual(r.servizi.map((s) => s.nome), ['Sky']);
  assert.ok(!r.servizi[0].logo.endsWith('/n.png'));
});

test('Solo titoli in italiano: tradotti o prodotti in Italia', () => {
  const t = (title, original_title, original_language, overview = '') => ({ title, original_title, original_language, overview });
  assert.equal(inItaliano(t('The Batman', 'The Batman', 'en', 'Trama')), true);
  assert.equal(inItaliano(t('Radici', 'Radici', 'it')), true);
  assert.equal(inItaliano({ name: 'Celtics City - Il regno del basket', original_name: 'Celtics City', original_language: 'en', overview: '' }), true);
  assert.equal(inItaliano(t('The Buffalo Miracle', 'The Buffalo Miracle', 'en')), false);
  assert.equal(inItaliano(t('크로스 2', '크로스 2', 'ko', 'Trama')), false);
  assert.equal(inItaliano(t('1917', '1917', 'en', 'Trama')), true);
});

test('Sport on demand: ogni titolo ha la sua disciplina', () => {
  assert.equal(disciplina("L'Italia a due ruote"), 'Ciclismo');
  assert.equal(disciplina('Titolo mai visto'), 'Altri sport');
  assert.ok(PRODUZIONI_SKY.every((t) => t.titolo && t.sport && t.trama && t.articolo && t.immagine));
});

test('Dirette: orari italiani anche con l’ora legale, eventi finiti esclusi', () => {
  const raw = (adesso) => new Date(eventiSportivi('netflix', Date.parse(adesso)).find((e) => e.titolo === 'WWE Raw').inizio).toISOString();
  assert.equal(raw('2026-12-26T12:00:00Z'), '2026-12-29T01:00:00.000Z');
  assert.equal(raw('2026-12-29T03:00:00Z'), '2026-12-29T01:00:00.000Z', 'in corso');
  assert.equal(raw('2026-12-29T05:00:00Z'), '2027-01-05T01:00:00.000Z');
  assert.equal(raw('2027-07-01T12:00:00Z'), '2027-07-06T00:00:00.000Z');
  assert.equal(eventiSportivi('prime', Date.parse('2027-01-20T12:00:00Z')).length, 1);
  assert.equal(eventiSportivi('prime', Date.parse('2027-01-21T12:00:00Z')).length, 0);
});
