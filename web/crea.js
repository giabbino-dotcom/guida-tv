// Crea in web/dist il sito per GitHub Pages: pagina, icone e dati di Sky e Now.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api } from '../dati.js';

const qui = fileURLToPath(new URL('.', import.meta.url));
const dist = join(qui, 'dist');
const chiama = (percorso) => api(new URL(percorso, 'http://locale'));

await rm(dist, { recursive: true, force: true });
await mkdir(join(dist, 'dati'), { recursive: true });
const salva = (nome, dati) => writeFile(join(dist, 'dati', `${nome}.json`), JSON.stringify(dati));

// Nove giorni: gli otto mostrati più uno, per quando scatta la mezzanotte.
const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
for (let i = 0; i < 9; i++) {
  const giorno = new Date(Date.parse(oggi) + i * 86_400_000).toISOString().slice(0, 10);
  try { await salva(`palinsesto-${giorno}`, await chiama(`/api/palinsesto?giorno=${giorno}`)); } catch (e) {
    if (i < 7) throw e; // senza i primi giorni resta online la versione precedente
    console.warn(`${giorno}: ${e.message}`);
  }
}

try {
  const sport = await chiama('/api/now-sport');
  const schede = await Promise.all(sport.titoli.map((t) => chiama(`/api/now-scheda?percorso=${encodeURIComponent(t.percorso)}`).catch(() => null)));
  await salva('sport', sport);
  await salva('sport-schede', Object.fromEntries(schede.filter(Boolean).map((s) => [s.percorso, s])));
} catch (e) { console.warn(`Sport on demand: ${e.message}`); }
await salva('versione', { versione: Date.now() });

await build({
  entryPoints: { app: join(qui, 'main.js'), stile: join(qui, '../public/stile.css') },
  outdir: dist, bundle: true, format: 'iife', target: ['safari16', 'chrome110'], minify: true, charset: 'utf8',
});
const csp = "default-src 'self'; connect-src 'self' https://api.themoviedb.org https://epg.discovery.indazn.com; img-src 'self' https://guidatv.sky.it https://image.tmdb.org https://image.discovery.indazn.com https://pixel.disco.nowtv.it; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const html = await readFile(join(qui, '../public/index.html'), 'utf8');
await writeFile(join(dist, 'index.html'), html
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${csp}">\n  <meta name="robots" content="noindex">\n  <meta name="referrer" content="no-referrer">`)
  .replaceAll('"/icona.svg"', '"icona.svg"').replace('"/now.png"', '"now.png"').replace('href="/stile.css"', 'href="stile.css"')
  .replace('<script type="module" src="/app.js"></script>', `<link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" href="icona180.png">
  <meta name="apple-mobile-web-app-title" content="Guida TV">
  <script defer src="app.js"></script>`));
await writeFile(join(dist, 'manifest.webmanifest'), JSON.stringify({
  name: 'Guida TV', short_name: 'Guida TV', lang: 'it', start_url: './', scope: './', display: 'standalone',
  background_color: '#0e1716', theme_color: '#0e1716',
  icons: [180, 512].map((n) => ({ src: `icona${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
}));
for (const f of ['icona.svg', 'now.png']) await cp(join(qui, '../public', f), join(dist, f));
for (const n of [180, 512]) await cp(join(qui, `icona${n}.png`), join(dist, `icona${n}.png`));
