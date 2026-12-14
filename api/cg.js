// Server-side proxy to CoinGecko. The key stays here, in the environment.
// GET only, strict allowlist (see _allow.js), cached in memory, rate guarded.
import { resolveRequest } from './_allow.js';
import { createGuard, clientIp, sendJson, sendError, takeUpstream, BUSY_MESSAGE, CLIENT_BUSY_MESSAGE } from './_guard.js';

const PRO = 'https://pro-api.coingecko.com/api/v3';
const PUBLIC = 'https://api.coingecko.com/api/v3';
const TERMINAL = 'https://api.geckoterminal.com/api/v2';

const guard = createGuard({ limit: 150 });
const cache = new Map(); // upstream url -> { at, ttl, status, body }
const inflight = new Map();
const MAX_ENTRIES = 250;

function upstreamFor(resolved, key) {
  const q = new URLSearchParams(resolved.query);
  let path = resolved.path;
  if (resolved.kind === 'onchain') {
    if (key) return { url: `${PRO}${path}${qs(q)}`, headers: { 'x-cg-pro-api-key': key } };
    path = path.replace('/onchain/networks/', '/networks/');
    return {
      url: `${TERMINAL}${path}${qs(q)}`,
      headers: { accept: 'application/json;version=20230302' },
    };
  }
  if (key) return { url: `${PRO}${path}${qs(q)}`, headers: { 'x-cg-pro-api-key': key } };
  // The public host only serves one year of history.
  if (q.get('days') === 'max') q.set('days', '365');
  return { url: `${PUBLIC}${path}${qs(q)}`, headers: {} };
}

function qs(q) {
  const s = q.toString();
  return s ? `?${s}` : '';
}

function remember(url, entry) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.delete(url);
  cache.set(url, entry);
}

async function fetchUpstream(url, headers) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(url, { headers: { accept: 'application/json', ...headers }, signal: ctl.signal });
    const body = await r.text();
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function cacheHeaders(ttl, extra = {}) {
  return { 'Cache-Control': `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${ttl}`, ...extra };
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendError(res, 405, 'method', 'Only GET is allowed here.', { Allow: 'GET, HEAD' });
    }
    const g = guard(clientIp(req));
    if (!g.ok) {
      return sendError(res, 429, 'slow_down', 'Too many requests from your connection. Wait a minute and try again.', {
        'Retry-After': String(g.retryAfter),
      });
    }
    const url = new URL(req.url, 'http://localhost');
    const resolved = resolveRequest(url.searchParams.get('p'), url.searchParams);
    if (!resolved.ok) return sendError(res, resolved.status, resolved.code, resolved.message);

    const key = process.env.COINGECKO_API_KEY || '';
    const up = upstreamFor(resolved, key);
    const now = Date.now();
    // Without a key the public host only serves a year of history; say so.
    const limited = !key && resolved.query.get('days') === 'max' ? { 'X-History-Limited': '1' } : {};
    const hit = cache.get(up.url);
    if (hit && now - hit.at < hit.ttl * 1000) {
      return sendJson(res, hit.status, hit.body, { ...cacheHeaders(hit.ttl, limited), 'X-Cache': 'hit' });
    }

    let pending = inflight.get(up.url);
    if (!pending) {
      const refused = takeUpstream(clientIp(req));
      if (refused) {
        if (hit && hit.status === 200) return sendJson(res, 200, hit.body, { 'Cache-Control': 'no-store', 'X-Cache': 'stale' });
        if (refused.status === 429) return sendError(res, 429, 'rate_limited', CLIENT_BUSY_MESSAGE, { 'Retry-After': String(refused.wait) });
        return sendError(res, 503, 'busy', BUSY_MESSAGE, { 'Retry-After': String(refused.wait) });
      }
      pending = fetchUpstream(up.url, up.headers).finally(() => inflight.delete(up.url));
      inflight.set(up.url, pending);
    }
    let result;
    try {
      result = await pending;
    } catch (err) {
      if (hit && hit.status === 200) {
        return sendJson(res, 200, hit.body, { 'Cache-Control': 'no-store', 'X-Cache': 'stale' });
      }
      const timeout = err && err.name === 'AbortError';
      return sendError(
        res,
        timeout ? 504 : 502,
        timeout ? 'timeout' : 'upstream',
        timeout
          ? 'CoinGecko took too long to answer. Try again in a moment.'
          : 'We could not reach CoinGecko. Try again in a moment.',
      );
    }

    if (result.status === 200) {
      remember(up.url, { at: Date.now(), ttl: resolved.ttl, status: 200, body: result.body });
      return sendJson(res, 200, result.body, { ...cacheHeaders(resolved.ttl, limited), 'X-Cache': 'miss' });
    }
    if (hit && hit.status === 200 && (result.status === 429 || result.status >= 500)) {
      return sendJson(res, 200, hit.body, { 'Cache-Control': 'no-store', 'X-Cache': 'stale' });
    }
    if (result.status === 404) {
      return sendError(res, 404, 'not_found', 'CoinGecko does not know that one.', {
        'Cache-Control': 'public, max-age=0, s-maxage=30',
      });
    }
    if (result.status === 429) {
      return sendError(res, 429, 'rate_limited', 'CoinGecko is asking us to slow down. Wait a few seconds and try again.', {
        'Retry-After': '10',
      });
    }
    if (result.status === 401 || result.status === 403) {
      return sendError(res, 502, 'upstream_auth', 'The data service refused this server. The site owner needs to check the CoinGecko key.');
    }
    return sendError(res, 502, 'upstream', 'CoinGecko had a problem. Try again in a moment.');
  } catch {
    return sendError(res, 500, 'server', 'Something went wrong on our side. Try again in a moment.');
  }
}

// Exposed for tests only.
export const _internals = { cache, inflight, upstreamFor };
