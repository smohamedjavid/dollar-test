import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { _internals } from '../api/cg.js';
import { createGuard, clientIp, _resetBudget, _resetClients, _budgetCounts } from '../api/_guard.js';
import { summarise } from '../api/wallet.js';
import walletHandler from '../api/wallet.js';

function fakeRes() {
  const res = { headers: {}, statusCode: 200, body: '' };
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  res.end = (b) => (res.body = b || '');
  return res;
}
function call(h, url, method = 'GET', ip = '1.2.3.4') {
  const res = fakeRes();
  const req = { url, method, headers: { 'x-forwarded-for': ip }, socket: {} };
  return h(req, res).then(() => res);
}

const realFetch = globalThis.fetch;
function mockFetch(fn) {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), headers: opts && opts.headers });
    return fn(String(url), opts);
  };
  return calls;
}
const json = (status, body) => ({ status, ok: status < 300, text: async () => JSON.stringify(body), json: async () => body });

test.afterEach(() => {
  globalThis.fetch = realFetch;
  _internals.cache.clear();
  delete process.env.COINGECKO_API_KEY;
});

test('with a key: pro host and key header, cached the second time', async () => {
  process.env.COINGECKO_API_KEY = 'test-key-not-real';
  const calls = mockFetch(() => json(200, { ok: 1 }));
  const a = await call(handler, '/api/cg?p=/global', 'GET', '10.0.0.1');
  assert.equal(a.statusCode, 200);
  assert.match(calls[0].url, /^https:\/\/pro-api\.coingecko\.com\/api\/v3\/global/);
  assert.equal(calls[0].headers['x-cg-pro-api-key'], 'test-key-not-real');
  assert.match(a.headers['cache-control'], /s-maxage=120/);
  const b = await call(handler, '/api/cg?p=/global', 'GET', '10.0.0.1');
  assert.equal(b.headers['x-cache'], 'hit');
  assert.equal(calls.length, 1);
});

test('the key never appears in a response', async () => {
  process.env.COINGECKO_API_KEY = 'secret-abc-123';
  mockFetch(() => json(500, { error: 'secret-abc-123 leaked upstream' }));
  const r = await call(handler, '/api/cg?p=/global', 'GET', '10.0.0.2');
  assert.ok(!r.body.includes('secret-abc-123'));
  assert.ok(!JSON.stringify(r.headers).includes('secret-abc-123'));
});

test('without a key: public host, and onchain goes to GeckoTerminal', async () => {
  const calls = mockFetch(() => json(200, { data: [] }));
  await call(handler, '/api/cg?p=/coins/bonk/market_chart&vs_currency=usd&days=max', 'GET', '10.0.0.3');
  assert.match(calls[0].url, /^https:\/\/api\.coingecko\.com\/api\/v3\/coins\/bonk\/market_chart/);
  assert.match(calls[0].url, /days=365/);
  const lim = await call(handler, '/api/cg?p=/coins/bonk/market_chart&vs_currency=usd&days=max', 'GET', '10.0.0.3');
  assert.equal(lim.headers['x-history-limited'], '1');
  assert.equal(calls[0].headers['x-cg-pro-api-key'], undefined);
  await call(handler, '/api/cg?p=/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'GET', '10.0.0.3');
  assert.match(calls[1].url, /^https:\/\/api\.geckoterminal\.com\/api\/v2\/networks\/solana\/tokens\//);
});

test('upstream errors become short plain JSON', async () => {
  mockFetch(() => json(404, {}));
  let r = await call(handler, '/api/cg?p=/coins/nope', 'GET', '10.0.0.4');
  assert.equal(r.statusCode, 404);
  assert.equal(JSON.parse(r.body).error.code, 'not_found');
  mockFetch(() => json(429, {}));
  r = await call(handler, '/api/cg?p=/coins/other', 'GET', '10.0.0.4');
  assert.equal(r.statusCode, 429);
  assert.equal(JSON.parse(r.body).error.code, 'rate_limited');
  mockFetch(() => json(503, {}));
  r = await call(handler, '/api/cg?p=/coins/third', 'GET', '10.0.0.4');
  assert.equal(r.statusCode, 502);
  mockFetch(() => {
    throw new TypeError('fetch failed');
  });
  r = await call(handler, '/api/cg?p=/coins/fourth', 'GET', '10.0.0.4');
  assert.equal(r.statusCode, 502);
  assert.match(JSON.parse(r.body).error.message, /could not reach/);
});

test('only GET and HEAD, and refusals never reach upstream', async () => {
  const calls = mockFetch(() => json(200, {}));
  let r = await call(handler, '/api/cg?p=/global', 'POST', '10.0.0.5');
  assert.equal(r.statusCode, 405);
  r = await call(handler, '/api/cg?p=/exchange_rates', 'GET', '10.0.0.5');
  assert.equal(r.statusCode, 404);
  r = await call(handler, '/api/cg', 'GET', '10.0.0.5');
  assert.equal(r.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('stale answer is served when upstream is down', async () => {
  mockFetch(() => json(200, { v: 1 }));
  await call(handler, '/api/cg?p=/global', 'GET', '10.0.0.6');
  for (const e of _internals.cache.values()) e.at -= 10 * 60 * 1000;
  mockFetch(() => json(500, {}));
  const r = await call(handler, '/api/cg?p=/global', 'GET', '10.0.0.6');
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['x-cache'], 'stale');
});

test('the rate guard counts per address', () => {
  const g = createGuard({ limit: 3, windowMs: 1000 });
  assert.ok(g('a', 0).ok && g('a', 1).ok && g('a', 2).ok);
  const blocked = g('a', 3);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  assert.ok(g('b', 3).ok);
  assert.ok(g('a', 1001).ok, 'window resets');
});

test('too many requests from one address gets a 429', async () => {
  mockFetch(() => json(200, {}));
  let last;
  for (let i = 0; i < 152; i++) last = await call(handler, '/api/cg?p=/global', 'GET', '10.9.9.9');
  assert.equal(last.statusCode, 429);
  assert.ok(last.headers['retry-after']);
});

test('wallet: sums token accounts by mint and drops empty ones', () => {
  const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const acct = (mint, amount, ui) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals: 5, uiAmountString: ui } } } } } });
  const out = summarise([acct(MINT, '100', '0.001'), acct(MINT, '300', '0.003'), acct(MINT, '0', '0'), acct('not-an-address', '5', '5'), {}]);
  assert.equal(out.length, 1);
  assert.equal(out[0].mint, MINT);
  assert.ok(Math.abs(out[0].amount - 0.004) < 1e-12);
});

test('wallet: only two read-only methods are ever sent, and SOL comes back in SOL', async () => {
  const bodies = [];
  mockFetch((url, opts) => {
    const b = JSON.parse(opts.body);
    bodies.push(b);
    return json(200, b.method === 'getBalance' ? { result: { value: 2500000000 } } : { result: { value: [] } });
  });
  const r = await call(walletHandler, '/api/wallet?address=1nc1nerator11111111111111111111111111111111', 'GET', '10.0.1.1');
  assert.equal(r.statusCode, 200);
  assert.equal(JSON.parse(r.body).sol, 2.5);
  assert.equal(bodies.length, 3);
  assert.deepEqual([...new Set(bodies.map((b) => b.method))].sort(), ['getBalance', 'getTokenAccountsByOwner']);
  const owners = bodies.filter((b) => b.method === 'getTokenAccountsByOwner');
  assert.notEqual(owners[0].params[1].programId, owners[1].params[1].programId);
  const bad = await call(walletHandler, '/api/wallet?address=not-an-address', 'GET', '10.0.1.1');
  assert.equal(bad.statusCode, 400);
  assert.equal(bodies.length, 3);
});

test('wallet: if the balance call fails the token list still comes back', async () => {
  mockFetch((url, opts) => {
    const b = JSON.parse(opts.body);
    return b.method === 'getBalance' ? json(500, {}) : json(200, { result: { value: [] } });
  });
  const r = await call(walletHandler, '/api/wallet?address=GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ', 'GET', '10.0.1.2');
  assert.equal(r.statusCode, 200);
  assert.equal(JSON.parse(r.body).sol, null);
});

test('rate guard map has a hard cap, oldest dropped first, even inside one window', () => {
  const g = createGuard({ limit: 5, maxTracked: 100 });
  for (let i = 0; i < 1000; i++) g(`198.18.${i >> 8}.${i & 255}`, 1000);
  assert.equal(g.size(), 100);
});

test('client address: forwarding headers only on Vercel, socket address otherwise', () => {
  const req = { headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1', 'x-real-ip': '198.51.100.1' }, socket: { remoteAddress: '127.0.0.1' } };
  const was = process.env.VERCEL;
  try {
    delete process.env.VERCEL;
    assert.equal(clientIp(req), '127.0.0.1');
    process.env.VERCEL = '1';
    assert.equal(clientIp(req), '203.0.113.5');
    assert.equal(clientIp({ headers: { 'x-real-ip': '198.51.100.1' }, socket: {} }), '198.51.100.1');
  } finally {
    if (was === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = was;
  }
});

test('upstream budget breaker: past the hourly limit, cache still answers and the rest get 503', async () => {
  process.env.COINGECKO_API_KEY = 'test-key-not-real';
  process.env.UPSTREAM_HOURLY_LIMIT = '2';
  process.env.VERCEL = '1'; // count each test address separately, as on Vercel
  _resetBudget();
  const calls = mockFetch(() => json(200, { ok: 1 }));
  try {
    assert.equal((await call(handler, '/api/cg?p=/coins/bonk', 'GET', '10.9.0.1')).statusCode, 200);
    assert.equal((await call(handler, '/api/cg?p=/coins/bitcoin', 'GET', '10.9.0.2')).statusCode, 200);
    const third = await call(handler, '/api/cg?p=/coins/solana', 'GET', '10.9.0.3');
    assert.equal(third.statusCode, 503);
    assert.equal(JSON.parse(third.body).error.code, 'busy');
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.ok(!third.body.includes('test-key'));
    assert.equal((await call(handler, '/api/cg?p=/coins/bonk', 'GET', '10.9.0.4')).statusCode, 200); // cached
    assert.equal(calls.length, 2);
  } finally {
    delete process.env.UPSTREAM_HOURLY_LIMIT;
    delete process.env.VERCEL;
    _resetBudget();
  }
});

test('per-client share: one client over its hourly share gets 429, others still get answers, refusals cost nothing', async () => {
  process.env.COINGECKO_API_KEY = 'test-key-not-real';
  process.env.UPSTREAM_CLIENT_HOURLY_LIMIT = '2';
  process.env.VERCEL = '1';
  _resetBudget();
  _resetClients();
  const calls = mockFetch(() => json(200, { ok: 1 }));
  try {
    const A = '10.8.0.1';
    assert.equal((await call(handler, '/api/cg?p=/coins/bonk', 'GET', A)).statusCode, 200);
    assert.equal((await call(handler, '/api/cg?p=/coins/bitcoin', 'GET', A)).statusCode, 200);
    const over = await call(handler, '/api/cg?p=/coins/solana', 'GET', A);
    assert.equal(over.statusCode, 429);
    assert.equal(JSON.parse(over.body).error.code, 'rate_limited');
    assert.ok(Number(over.headers['retry-after']) > 0);
    assert.equal((await call(handler, '/api/cg?p=/coins/bonk', 'GET', A)).statusCode, 200); // cached
    assert.equal(_budgetCounts().global, 2);
    assert.equal((await call(handler, '/api/cg?p=/coins/solana', 'GET', '10.8.0.2')).statusCode, 200); // another client
    assert.equal(calls.length, 3);
  } finally {
    delete process.env.UPSTREAM_CLIENT_HOURLY_LIMIT;
    delete process.env.VERCEL;
    _resetBudget();
    _resetClients();
  }
});
