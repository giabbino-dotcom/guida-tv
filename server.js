import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { api, Errore, impostaChiave } from './dati.js';

const PORTA = Number(process.env.PORT) || 4321;
const RADICE = new URL('.', import.meta.url);
async function chiaveTmdb() {
  const testo = await readFile(new URL('.env', RADICE), 'utf8').catch(() => '');
  const riga = testo.match(/^\s*TMDB_API_KEY\s*=[ \t]*(.*)$/m)?.[1].trim() || process.env.TMDB_API_KEY || '';
  return riga.trim().replace(/^(['"])(.*)\1$/, '$2');
}
impostaChiave(chiaveTmdb);

// --- HTTP ---
const STATICI = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/stile.css': ['stile.css', 'text/css; charset=utf-8'],
  '/icona.svg': ['icona.svg', 'image/svg+xml'],
  '/now.png': ['now.png', 'image/png'],
  '/tv': ['index.html', 'text/html; charset=utf-8'],
  '/tv/app.js': ['../tv/dist/app.js', 'text/javascript; charset=utf-8'],
  '/tv/stile.css': ['../tv/dist/stile.css', 'text/css; charset=utf-8'],
};

/** Stessa pagina, con grafica e comandi per il televisore. */
async function paginaTv() {
  const html = await readFile(new URL('public/index.html', RADICE), 'utf8');
  return html.replace('href="/stile.css"', 'href="/tv/stile.css"')
    .replace('<script type="module" src="/app.js"></script>', '<script defer src="/tv/app.js"></script>')
    .replace('content="width=device-width, initial-scale=1, viewport-fit=cover"', 'content="width=1920"');
}

async function versione() {
  const date = await Promise.all(Object.values(STATICI).map(async ([f]) => stat(new URL(`public/${f}`, RADICE)).then((s) => s.mtimeMs, () => 0)));
  return { versione: Math.max(...date) };
}

const server = createServer(async (req, res) => {
  const json = (stato, dati) => {
    res.writeHead(stato, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(dati));
  };
  try {
    if (req.method !== 'GET') throw new Errore(405, 'metodo', 'Metodo non ammesso.');
    const url = new URL(req.url, 'http://locale');
    if (url.pathname === '/api/versione') return json(200, await versione());
    if (url.pathname.startsWith('/api/')) return json(200, await api(url));
    // I browser dei TV LG si riconoscono dal nome "Web0S".
    if (url.pathname === '/' && /Web0S/i.test(req.headers['user-agent'] ?? '')) {
      res.writeHead(302, { Location: '/tv', 'Cache-Control': 'no-store' });
      return res.end();
    }
    const file = STATICI[url.pathname];
    if (!file) throw new Errore(404, 'assente', 'Pagina inesistente.');
    const corpo = url.pathname === '/tv' ? await paginaTv() : await readFile(new URL(`public/${file[0]}`, RADICE));
    res.writeHead(200, {
      'Content-Type': file[1], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https://guidatv.sky.it https://image.tmdb.org https://image.discovery.indazn.com https://pixel.disco.nowtv.it; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    });
    res.end(corpo);
  } catch (e) {
    if (!(e instanceof Errore)) console.error(e);
    json(e.stato ?? 500, { codice: e.codice ?? 'interno', errore: e instanceof Errore ? e.message : 'Errore interno.' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `La porta ${PORTA} è occupata: usa PORT=4322 npm start` : e);
    process.exit(1);
  });
  server.listen(PORTA, () => {
    console.log(`Guida TV: http://localhost:${PORTA}`);
    for (const i of Object.values(networkInterfaces()).flat()) {
      if (i.family === 'IPv4' && !i.internal) console.log(`Dalla rete di casa: http://${i.address}:${PORTA}`);
    }
  });
}
