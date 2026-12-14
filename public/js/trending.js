// The "Trading on Solana right now" row: tokens from CoinGecko's onchain
// trending pools for Solana, or a fixed list if that call fails.

export const SOL_MINT = 'So11111111111111111111111111111111111111112';

// Known Solana tokens, shown when the live call is not available.
export const FALLBACK = [
  { address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', name: 'Bonk' },
  { address: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', name: 'dogwifhat' },
  { address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', name: 'Jupiter' },
  { address: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', name: 'Popcat' },
  { address: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump', name: 'Fartcoin' },
];

const STABLE = /^(USD|EUR|PYUSD|DAI|FDUSD|TUSD|GUSD|USDC|USDT)[A-Z0-9.]*$/i;
const SKIP_SYMBOLS = new Set(['SOL', 'WSOL', 'JITOSOL', 'MSOL', 'BSOL', 'JUPSOL', 'WBTC', 'WETH', 'CBBTC']);

// json: the answer from trending_pools?include=base_token
export function pickTrending(json, limit = 6) {
  const included = (json && Array.isArray(json.included) ? json.included : []).filter((x) => x && x.type === 'token' && x.attributes);
  const byId = new Map(included.map((t) => [t.id, t.attributes]));
  const out = [];
  const seen = new Set();
  for (const pool of (json && json.data) || []) {
    const ref = pool && pool.relationships && pool.relationships.base_token && pool.relationships.base_token.data;
    const a = ref && byId.get(ref.id);
    if (!a || !a.address || seen.has(a.address)) continue;
    const symbol = String(a.symbol || '');
    if (a.address === SOL_MINT || SKIP_SYMBOLS.has(symbol.toUpperCase()) || STABLE.test(symbol)) continue;
    const name = String(a.name || symbol || '').slice(0, 28).trim();
    if (!name) continue;
    seen.add(a.address);
    out.push({ address: a.address, name });
    if (out.length >= limit) break;
  }
  return out;
}
