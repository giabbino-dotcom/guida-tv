# Guida TV

Palinsesto dei canali NOW, calendario DAZN e cataloghi NOW, Netflix, Prime Video, Apple TV, HBO Max, Paramount+ e Discovery+ in Italia.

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
npx ares-install --device lgtv tv/com.guidatv.casa_1.2.0_all.ipk
```

`lgtv` è il nome del TV registrato con `npx ares-setup-device`. Per un TV nuovo la chiave si scarica con `npx ares-novacom --device lgtv --getkey`.

- Il pacchetto `.ipk` contiene la chiave TMDB: non condividerlo.
- Quando la sessione sviluppatore scade, il TV rimuove le app installate così. Prolungala dall'app Developer Mode sul TV.
- Dopo modifiche al progetto ripeti pacchetto e installazione.
- Telecomando: frecce per muoversi, OK per aprire, Indietro per chiudere o tornare al menu.

In alternativa, con `npm start` attivo sul Mac, il browser del TV può aprire l'indirizzo "Dalla rete di casa" (file creati da `npm run tv`).

## Versione per iPhone (GitHub Pages)

`npm run web` crea il sito in `web/dist`. Su GitHub, `.github/workflows/pubblica.yml` lo ricrea ogni tre ore con palinsesto e sport NOW aggiornati. La chiave TMDB non è nel sito: si inserisce una volta sul telefono. Dopo 60 giorni senza modifiche al repository GitHub sospende l'aggiornamento automatico: si riattiva dalla scheda "Actions".

## Cataloghi

1. Crea una chiave gratuita per uso personale su https://www.themoviedb.org/settings/api
2. Incollala nel file `.env`, dopo `TMDB_API_KEY=`

## Fonti e limiti

- **NOW**: dati della guida TV di Sky. L'interfaccia non è documentata, quindi può cambiare senza preavviso. Non distingue dirette e repliche.
- **Canali NOW**: NOW non pubblica un elenco per pass. I canali si scelgono nell'app da "Canali"; l'elenco di partenza è in `canali.js`.
- **DAZN**: calendario pubblico dell'app DAZN, anch'esso non documentato. Alcuni eventi richiedono pass specifici.
- **Attori**: per le serie TV si parte dalla filmografia TMDB, esclusi talk show e notiziari.
- **Sport on demand NOW**: letto dalle pagine pubbliche di nowtv.it (documentari, film e programmi). Il sito non elenca repliche e sintesi delle partite.
- **Cataloghi**: TMDB con disponibilità JustWatch, solo titoli inclusi nell'abbonamento. TMDB mostra al massimo 10.000 titoli per ricerca: per andare oltre usa genere e periodo.

## Test

```bash
npm test
```
