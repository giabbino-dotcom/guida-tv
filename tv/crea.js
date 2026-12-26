// Prepara i file per il browser del TV (npm run tv) e, con --pacchetto, l'app installabile .ipk.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const qui = fileURLToPath(new URL('.', import.meta.url));
const crea = (ingressi, outdir) => build({
  entryPoints: ingressi, outdir, bundle: true, format: 'iife', target: 'chrome68', minify: true, charset: 'utf8',
});
await crea({ app: join(qui, 'main.js'), stile: join(qui, 'tv.css') }, join(qui, 'dist'));

if (process.argv.includes('--pacchetto')) {
  const env = await readFile(join(qui, '../.env'), 'utf8').catch(() => '');
  const chiave = env.match(/^\s*TMDB_API_KEY\s*=[ \t]*(.*)$/m)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2');
  if (!chiave) throw new Error('Manca TMDB_API_KEY nel file .env.');
  const lavoro = await mkdtemp(join(tmpdir(), 'guida-tv-'));
  try {
    await cp(join(qui, 'pacchetto'), lavoro, { recursive: true, filter: (f) => !/\/\._|\.DS_Store$/.test(f) });
    await crea({ app: join(qui, 'main-app.js'), stile: join(qui, 'tv.css') }, lavoro);
    const html = await readFile(join(qui, '../public/index.html'), 'utf8');
    await writeFile(join(lavoro, 'index.html'), html
      .replace(/\s*<link rel="icon"[^>]*>/, '')
      .replace('"/icona.svg"', '"icona.svg"').replace('"/now.png"', '"now.png"')
      .replace('href="/stile.css"', 'href="stile.css"')
      .replace('<script type="module" src="/app.js"></script>', '<script src="chiave.js"></script>\n  <script defer src="app.js"></script>')
      .replace(/(<meta name="viewport" content=")[^"]*/, '$1width=1920'));
    for (const f of ['icona.svg', 'now.png']) await cp(join(qui, '../public', f), join(lavoro, f));
    await writeFile(join(lavoro, 'chiave.js'), `window.CHIAVE_TMDB = ${JSON.stringify(chiave)};\n`);
    execFileSync('npx', ['ares-package', '--no-minify', lavoro, '-o', process.env.USCITA || qui], { stdio: 'inherit' });
    if (process.env.COPIA) await cp(lavoro, process.env.COPIA, { recursive: true });
  } finally {
    await rm(lavoro, { recursive: true, force: true });
  }
}
