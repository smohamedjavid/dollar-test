// Local dev server. Node built-ins only. Serves public/ and mounts api/*.js
// the same way Vercel does, so `npm run dev` needs no account.
import http from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, 'public');
const apiDir = path.join(root, 'api');
const PORT = Number(process.env.PORT) || 8802;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob: https://coin-images.coingecko.com https://assets.coingecko.com; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const handlers = new Map();
async function loadHandlers() {
  const files = await readdir(apiDir);
  for (const f of files) {
    if (!f.endsWith('.js') || f.startsWith('_')) continue;
    const mod = await import(pathToFileURL(path.join(apiDir, f)).href);
    handlers.set(f.slice(0, -3), mod.default);
  }
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  if (rel === '/methods') rel = '/methods.html';
  const file = path.normalize(path.join(publicDir, rel));
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) {
    res.writeHead(403, SECURITY).end('Not allowed');
    return;
  }
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      ...SECURITY,
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { ...SECURITY, 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>Not found</title><p>That page does not exist. <a href="/">Go to the Dollar Test</a>.</p>');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const m = /^\/api\/([a-z0-9-]+)\/?$/.exec(url.pathname);
    if (m) {
      const h = handlers.get(m[1]);
      if (!h) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'not_found', message: 'No such endpoint.' } }));
        return;
      }
      await h(req, res);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (err) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

await loadHandlers();
server.listen(PORT, () => {
  const mode = process.env.COINGECKO_API_KEY ? 'with a CoinGecko key' : 'without a key (public host, slower)';
  console.log(`Dollar Test running at http://localhost:${PORT}  ${mode}`);
});
