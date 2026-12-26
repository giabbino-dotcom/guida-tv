# Guida TV

Palinsesto dei canali Sky, calendario DAZN e cataloghi Sky, Netflix, Prime Video, Apple TV, HBO Max, Paramount+ e Discovery+ in Italia.

## Avvio

```bash
npm start
```

Poi apri http://localhost:4321. Da telefono o tablet sulla stessa rete Wi-Fi usa l'indirizzo "Dalla rete di casa" mostrato all'avvio. Serve Node 20 o superiore, senza altre dipendenze (servono solo per creare l'app TV).

## App per TV LG (webOS 5 o successivo, dal 2020)

L'app installata sul TV interroga da sola le fonti: il Mac può restare spento. Serve la modalità sviluppatore attiva sul TV ("Developer Mode", con "Key Server" acceso per il primo collegamento).

```bash
npm install
npm run tv:pacchetto
npx ares-install --device lgtv tv/com.guidatv.casa_1.5.0_all.ipk
```

`lgtv` è il nome del TV registrato con `npx ares-setup-device`. Per un TV nuovo la chiave si scarica con `npx ares-novacom --device lgtv --getkey`.

- Il pacchetto `.ipk` contiene la chiave TMDB: non condividerlo.
- Quando la sessione sviluppatore scade, il TV rimuove le app installate così. Prolungala dall'app Developer Mode sul TV.
- Dopo modifiche al progetto ripeti pacchetto e installazione.
- Telecomando: frecce per muoversi, OK per aprire, Indietro per chiudere o tornare al menu.

In alternativa, con `npm start` attivo sul Mac, il browser del TV può aprire l'indirizzo "Dalla rete di casa" (file creati da `npm run tv`).

## Versione per iPhone (GitHub Pages)

`npm run web` crea il sito in `web/dist`. Su GitHub, `.github/workflows/pubblica.yml` lo ricrea ogni tre ore con palinsesto e sport on demand aggiornati. La chiave TMDB non è nel sito: si inserisce una volta sul telefono. Dopo 60 giorni senza modifiche al repository GitHub sospende l'aggiornamento automatico: si riattiva dalla scheda "Actions".

## Cataloghi

1. Crea una chiave gratuita per uso personale su https://www.themoviedb.org/settings/api
2. Incollala nel file `.env`, dopo `TMDB_API_KEY=`

## Fonti e limiti

- **Palinsesto Sky**: dati della guida TV di Sky. L'interfaccia non è documentata, quindi può cambiare senza preavviso. Non distingue dirette e repliche.
- **Canali**: l'elenco è in `canali.js`; quelli da nascondere si scelgono nell'app da "Canali".
- **Catalogo Sky**: unisce i titoli che JustWatch attribuisce a Sky Go e a Now, che hanno la stessa programmazione.
- **DAZN**: calendario pubblico dell'app DAZN, anch'esso non documentato. Alcuni eventi richiedono pass specifici.
- **Attori**: per le serie TV si parte dalla filmografia TMDB, esclusi talk show e notiziari.
- **Sport on demand Sky**: Sky non pubblica un elenco completo. L'app unisce le produzioni che sport.sky.it indica come disponibili on demand (`sportsky.js`, da aggiornare a mano) e i titoli delle pagine pubbliche di nowtv.it. Mancano repliche e sintesi delle partite.
- **Cerca** (dopo DAZN): film, serie, attori, palinsesto Sky e DAZN dei prossimi otto giorni, dirette e sport on demand. Sulla miniatura ci sono i simboli dei servizi; quelli che non sono nell'app non compaiono.
- **Sport su Netflix, Prime Video e Discovery+**: documentari e serie da TMDB, scelti per parola chiave. Le dirette sono in `eventi.js`: la WWE ha orari fissi, gli altri eventi si aggiungono a mano. Mancano l'NBA su Prime Video ed Eurosport, che non hanno un calendario leggibile.
- **Solo titoli in italiano**: restano le produzioni italiane e i titoli con trama o titolo italiano su TMDB. TMDB non dice se c'è l'audio italiano.
- **Cataloghi**: TMDB con disponibilità JustWatch, solo titoli inclusi nell'abbonamento. TMDB mostra al massimo 10.000 titoli per ricerca: per andare oltre usa genere e periodo.

## Test

```bash
npm test
```
