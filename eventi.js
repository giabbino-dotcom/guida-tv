// Dirette sportive di Netflix e Prime Video. Non hanno un calendario pubblico leggibile:
// la WWE ha giorni e orari fissi, gli altri eventi si aggiungono a mano con la fonte.
import { istanteLocale } from './lib.js';

const ORA = 3_600_000;
const NEW_YORK = 'America/New_York';
const AIUTO_NETFLIX = 'https://help.netflix.com/it/node/129840';
const variabile = 'Appuntamento settimanale: in qualche settimana giorno e orario possono cambiare.';

// giorno: 0 = domenica, ora di New York.
const SETTIMANALI = [
  { servizio: 'netflix', titolo: 'WWE Raw', sport: 'Wrestling', giorno: 1, ora: 20, durata: 3, nota: variabile, fonte: AIUTO_NETFLIX },
  { servizio: 'netflix', titolo: 'WWE NXT', sport: 'Wrestling', giorno: 2, ora: 20, durata: 2, nota: variabile, fonte: AIUTO_NETFLIX },
  { servizio: 'netflix', titolo: 'WWE SmackDown', sport: 'Wrestling', giorno: 5, ora: 20, durata: 3, nota: variabile, fonte: AIUTO_NETFLIX },
];

const SINGOLI = [
  { servizio: 'netflix', titolo: 'NFL: partita della settimana 18', sport: 'Football americano', inizio: '2027-01-09T13:00:00-05:00', durata: 4, nota: 'Le squadre non erano ancora state annunciate al 26 dicembre 2026.', fonte: AIUTO_NETFLIX },
  { servizio: 'netflix', titolo: 'WWE Royal Rumble 2027', sport: 'Wrestling', inizio: '2027-02-06T18:00:00-05:00', durata: 4, nota: null, fonte: 'https://www.wwe.com/shows/royalrumble/2027' },
  { servizio: 'prime', titolo: 'Champions League: Como - Paris Saint-Germain', sport: 'Calcio', inizio: '2027-01-20T21:00:00+01:00', durata: 2.5, nota: 'Collegamento dalle 19:30.', fonte: 'https://www.digital-news.it/news/sport/55275/como-psg-la-scelta-amazon-prime-video-per-la-7-giornata-di-champions-il-20-gennaio-2027' },
];

/** Dirette in corso o future di un servizio, o di tutti; degli appuntamenti settimanali mostra solo il prossimo. */
export function eventiSportivi(servizio, adesso = Date.now()) {
  const settimanali = SETTIMANALI.map(({ giorno, ora, ...e }) => {
    const oggi = new Date(adesso - 24 * ORA).toISOString().slice(0, 10);
    for (let i = 0; ; i++) {
      const data = new Date(Date.parse(oggi) + i * 24 * ORA);
      const inizio = istanteLocale(NEW_YORK, data.toISOString().slice(0, 10), ora);
      if (data.getUTCDay() === giorno && inizio + e.durata * ORA > adesso) return { ...e, inizio };
    }
  });
  return [...settimanali, ...SINGOLI.map((e) => ({ ...e, inizio: Date.parse(e.inizio) }))]
    .filter((e) => (!servizio || e.servizio === servizio) && e.inizio + e.durata * ORA > adesso)
    .sort((a, b) => a.inizio - b.inizio)
    .map(({ durata, ...e }) => ({ ...e, fine: e.inizio + durata * ORA }));
}

/** Parole chiave TMDB per disciplina; un titolo prende la prima che trova, quindi le generiche sono in fondo. */
export const PAROLE_SPORT = {
  Calcio: '13042|244382|2278', Basket: '6496|370659|176752|176746|280190', Tennis: '1488|2848', Motori: '242128|830|233981|336863|9571|10039|238380|268011|210098|200575', Ciclismo: '180491', Nuoto: '15058',
  'Football americano': '579|201189|5621|11671|231401', Baseball: '1480', Pugilato: '209476', Wrestling: '5970|206441|379494', 'Arti marziali': '779|9917',
  Atletica: '206206|187901|319785|7248|235344|239162', Ginnastica: '650', Pallavolo: '5605', Rugby: '7912', Hockey: '6483', Golf: '2702',
  Sci: '248915', Pattinaggio: '10671', Alpinismo: '8624|160177', Surf: '5349', Vela: '3180', Cricket: '5719', Ippica: '155759', Scacchi: '316', Cheerleading: '11672',
  'Altri sport': '6075|333328|159290|2070|390',
};
