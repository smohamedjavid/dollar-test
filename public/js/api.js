// Everything the page asks the server. All CoinGecko calls go through /api/cg,
// which holds the key. Errors come back as ApiError with words a person can read.
import { buildRefs } from './model.js';

export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const memo = new Map();

function offlineError() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline
    ? new ApiError('offline', 'You look to be offline. Check your connection and try again.')
    : new ApiError('network', 'We could not reach the server. Check your connection and try again.');
}

async function request(url) {
  let res;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch {
    throw offlineError();
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const e = body && body.error;
    const code = (e && e.code) || (res.status === 429 ? 'rate_limited' : res.status === 404 ? 'not_found' : 'upstream');
    const message = (e && e.message) || 'Something went wrong while looking that up. Try again in a moment.';
    throw new ApiError(code, message, res.status);
  }
  if (body == null) throw new ApiError('upstream', 'The answer came back in a shape we could not read. Try again.');
  if (typeof body === 'object' && res.headers.get('x-history-limited') === '1') {
    Object.defineProperty(body, '_limited', { value: true });
  }
  return body;
}

function cached(url, ttl) {
  const hit = memo.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = request(url);
  memo.set(url, { at: Date.now(), promise });
  promise.catch(() => memo.delete(url));
  return promise;
}

function cg(path, params = {}, ttl = 30000) {
  const q = new URLSearchParams({ p: path });
  for (const [k, v] of Object.entries(params)) if (v != null) q.set(k, String(v));
  return cached(`/api/cg?${q}`, ttl);
}

export const api = {
  global: () => cg('/global', {}, 120000),
  search: (query) => cg('/search', { query }, 300000),
  markets: ({ cur, ids, perPage, page }) =>
    cg('/coins/markets', { vs_currency: cur, order: 'market_cap_desc', ids, per_page: perPage, page }, 60000),
  coin: (id) => cg(`/coins/${id}`, {}, 120000),
  chart: (id) => cg(`/coins/${id}/market_chart`, { vs_currency: 'usd', days: 'max' }, 600000),
  token: (address) => cg(`/onchain/networks/solana/tokens/${address}`, {}, 60000),
  tokens: (addresses) => cg(`/onchain/networks/solana/tokens/multi/${addresses.join(',')}`, {}, 60000),
  trending: () => cg('/onchain/networks/solana/trending_pools', { include: 'base_token', page: 1 }, 300000),
  wallet: (address) => cached(`/api/wallet?address=${encodeURIComponent(address)}`, 30000),
};

// The comparison sizes for one currency. Missing pieces are listed, not fatal.
const refsMemo = new Map();
export function loadRefs(cur) {
  const hit = refsMemo.get(cur);
  if (hit && Date.now() - hit.at < (hit.partial ? 10000 : 90000)) return hit.promise;
  const entry = { at: Date.now(), partial: false, promise: null };
  entry.promise = (async () => {
    const [top, gold, global] = await Promise.allSettled([
      api.markets({ cur, perPage: 250, page: 1 }),
      api.markets({ cur, ids: 'pax-gold' }),
      api.global(),
    ]);
    const val = (r) => (r.status === 'fulfilled' ? r.value : null);
    if (top.status === 'rejected' && gold.status === 'rejected' && global.status === 'rejected') {
      throw top.reason;
    }
    const refs = buildRefs({ cur, top: val(top), gold: val(gold), global: val(global) });
    entry.partial = refs.problems.length > 0;
    return refs;
  })();
  refsMemo.set(cur, entry);
  entry.promise.catch(() => refsMemo.delete(cur));
  return entry.promise;
}

// A friendly title and body for any failure.
export function describeError(err, what = 'that') {
  const code = err && err.code;
  switch (code) {
    case 'offline':
    case 'network':
      return { title: 'No connection', body: err.message };
    case 'rate_limited':
    case 'slow_down':
    case 'rpc_busy':
      return {
        title: 'Too many lookups at once',
        body: 'The data service limits how fast we can ask. Wait a minute, then try again. If it still says this, the limit for the hour is used up and it is best to come back later.',
      };
    case 'not_found':
      if (what === 'that address') {
        return {
          title: 'We cannot find that address',
          body: 'It is not a token we can see on Solana. Check that you copied all of it. If it is a wallet address, use the wallet check further down.',
        };
      }
      return {
        title: 'We cannot find that',
        body: `There is no coin or token matching ${what}. Check the spelling and search by name, or paste the token's Solana address. If you pasted a wallet address, use the wallet check further down.`,
      };
    case 'no_price':
    case 'no_supply':
      return { title: 'Not enough data to test this one', body: err.message };
    case 'timeout':
      return { title: 'That took too long', body: err.message };
    default:
      return {
        title: 'Something went wrong',
        body: (err && err.message) || 'Something went wrong while looking that up. Try again in a moment.',
      };
  }
}
