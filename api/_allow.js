// The allowlist for the CoinGecko proxy. Anything not described here is refused.
// Each route says which query parameters it accepts and how long an answer may be cached.

const CURRENCIES = new Set(['usd', 'inr', 'ngn', 'eur', 'gbp', 'brl', 'idr', 'php', 'try', 'vnd']);
const COIN_ID = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const int = (min, max) => (v) => /^\d{1,6}$/.test(v) && Number(v) >= min && Number(v) <= max;
const oneOf = (...vals) => (v) => vals.includes(v);
const idList = (max) => (v) => {
  const parts = v.split(',');
  return parts.length >= 1 && parts.length <= max && parts.every((p) => COIN_ID.test(p));
};
const searchText = (v) => v.length >= 1 && v.length <= 60 && !/[\u0000-\u001f\u007f]/.test(v);
const addrList = (max) => (v) => {
  const parts = v.split(',');
  return parts.length >= 1 && parts.length <= max && parts.every((p) => B58.test(p));
};

// Other CoinGecko endpoints that would fit the /coins/{id} shape. They are not coins.
const NOT_COIN_IDS = new Set(['list', 'markets', 'categories', 'top_gainers_losers']);
const realCoin = (path) => !NOT_COIN_IDS.has(path.split('/')[2]);

const MIN = 60;

// kind "cg" goes to CoinGecko's main API, "onchain" to its onchain (GeckoTerminal) data.
const ROUTES = [
  { re: /^\/global$/, kind: 'cg', ttl: 2 * MIN, params: {}, fixed: {} },
  { re: /^\/search$/, kind: 'cg', ttl: 5 * MIN, params: { query: searchText }, required: ['query'], fixed: {} },
  {
    re: /^\/coins\/markets$/,
    kind: 'cg',
    ttl: 1 * MIN,
    params: {
      vs_currency: (v) => CURRENCIES.has(v),
      ids: idList(50),
      order: oneOf('market_cap_desc'),
      per_page: int(1, 250),
      page: int(1, 500),
    },
    required: ['vs_currency'],
    fixed: { sparkline: 'false' },
  },
  {
    re: /^\/coins\/[a-z0-9][a-z0-9._-]{0,99}$/,
    kind: 'cg',
    check: realCoin,
    ttl: 2 * MIN,
    params: {},
    fixed: {
      localization: 'false',
      tickers: 'false',
      community_data: 'false',
      developer_data: 'false',
      sparkline: 'false',
    },
  },
  {
    re: /^\/coins\/[a-z0-9][a-z0-9._-]{0,99}\/market_chart$/,
    kind: 'cg',
    check: realCoin,
    ttl: 60 * MIN,
    params: { vs_currency: oneOf('usd'), days: oneOf('max', '365', '90') },
    required: ['vs_currency', 'days'],
    fixed: { interval: 'daily' },
  },
  {
    re: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
    kind: 'onchain',
    ttl: 1 * MIN,
    params: {},
    fixed: {},
  },
  {
    re: /^\/onchain\/networks\/solana\/trending_pools$/,
    kind: 'onchain',
    ttl: 5 * MIN,
    params: { page: int(1, 3), include: oneOf('base_token') },
    fixed: {},
  },
  {
    re: /^\/onchain\/networks\/solana\/tokens\/multi\/[1-9A-HJ-NP-Za-km-z,]{32,1400}$/,
    kind: 'onchain',
    ttl: 1 * MIN,
    params: {},
    fixed: {},
    check: (path) => addrList(30)(path.split('/').pop()),
  },
];

// Human-readable list, kept next to the code so the README and the tests match it.
export const ALLOWED_PATHS = [
  '/global',
  '/search?query=',
  '/coins/markets?vs_currency=&ids=&order=&per_page=&page=',
  '/coins/{id}',
  '/coins/{id}/market_chart?vs_currency=usd&days=max|365|90',
  '/onchain/networks/solana/tokens/{address}',
  '/onchain/networks/solana/tokens/multi/{address,address,...up to 30}',
  '/onchain/networks/solana/trending_pools?include=base_token&page=',
];

function refuse(status, code, message) {
  return { ok: false, status, code, message };
}

// path: the "p" value. query: URLSearchParams of the whole request (including p).
export function resolveRequest(path, query) {
  if (typeof path !== 'string' || path.length > 1500 || !path.startsWith('/')) {
    return refuse(400, 'bad_request', 'That request is not one this page makes.');
  }
  const route = ROUTES.find((r) => r.re.test(path));
  if (!route || (route.check && !route.check(path))) {
    return refuse(404, 'not_allowed', 'That request is not one this page makes.');
  }
  const out = new URLSearchParams();
  for (const [name, value] of query.entries()) {
    if (name === 'p') continue;
    const ok = Object.hasOwn(route.params, name) ? route.params[name] : null; // not inherited keys such as "constructor"
    if (!ok || !ok(value)) return refuse(400, 'bad_param', `The "${name}" value is not accepted.`);
    if (out.has(name)) return refuse(400, 'bad_param', `The "${name}" value was sent twice.`);
    out.set(name, value);
  }
  for (const name of route.required || []) {
    if (!out.has(name)) return refuse(400, 'bad_param', `The "${name}" value is missing.`);
  }
  for (const [name, value] of Object.entries(route.fixed)) out.set(name, value);
  const sorted = new URLSearchParams([...out.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { ok: true, path, kind: route.kind, ttl: route.ttl, query: sorted };
}

export function isBase58Address(s) {
  return typeof s === 'string' && B58.test(s);
}
