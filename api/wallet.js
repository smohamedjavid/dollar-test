// Wallet check: lists the token balances and the native SOL balance of a public
// Solana address. Server side, read-only, two RPC methods and no others:
// getTokenAccountsByOwner (once per token program) and getBalance.
import { createGuard, clientIp, sendJson, sendError } from './_guard.js';
import { isBase58Address } from './_allow.js';

const RPC_URL = () => process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const METHOD = 'getTokenAccountsByOwner';
const BALANCE = 'getBalance';
const PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', // Token
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', // Token-2022
];
const guard = createGuard({ limit: 20 });
const cache = new Map();
const MAX_TOKENS = 240;

async function call(method, params) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(RPC_URL(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: ctl.signal,
    });
    if (r.status === 429) throw Object.assign(new Error('busy'), { code: 'busy' });
    if (!r.ok) throw Object.assign(new Error('rpc'), { code: 'rpc' });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error('rpc'), { code: j.error.code === -32602 ? 'invalid' : 'rpc' });
    return j.result;
  } finally {
    clearTimeout(timer);
  }
}

// Native SOL, in SOL. Null if the node would not say; the token list still works.
async function solBalance(address) {
  try {
    const result = await call(BALANCE, [address]);
    const lamports = Number(result && result.value);
    return Number.isFinite(lamports) && lamports >= 0 ? lamports / 1e9 : null;
  } catch {
    return null;
  }
}

async function rpc(address, programId) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(RPC_URL(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: METHOD,
        params: [address, { programId }, { encoding: 'jsonParsed' }],
      }),
      signal: ctl.signal,
    });
    if (r.status === 429) throw Object.assign(new Error('busy'), { code: 'busy' });
    if (!r.ok) throw Object.assign(new Error('rpc'), { code: 'rpc' });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error('rpc'), { code: j.error.code === -32602 ? 'invalid' : 'rpc' });
    return (j.result && j.result.value) || [];
  } finally {
    clearTimeout(timer);
  }
}

export function summarise(accounts) {
  const byMint = new Map();
  for (const a of accounts) {
    const info = a && a.account && a.account.data && a.account.data.parsed && a.account.data.parsed.info;
    const ta = info && info.tokenAmount;
    if (!info || !ta || !isBase58Address(info.mint)) continue;
    const raw = Number(ta.amount);
    if (!(raw > 0)) continue;
    const ui = typeof ta.uiAmountString === 'string' ? Number(ta.uiAmountString) : Number(ta.uiAmount);
    const prev = byMint.get(info.mint) || { mint: info.mint, decimals: ta.decimals, amount: 0 };
    prev.amount += Number.isFinite(ui) ? ui : 0;
    byMint.set(info.mint, prev);
  }
  return [...byMint.values()];
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendError(res, 405, 'method', 'Only GET is allowed here.', { Allow: 'GET, HEAD' });
    }
    const g = guard(clientIp(req));
    if (!g.ok) {
      return sendError(res, 429, 'slow_down', 'Too many wallet checks. Wait a minute and try again.', {
        'Retry-After': String(g.retryAfter),
      });
    }
    const url = new URL(req.url, 'http://localhost');
    const address = url.searchParams.get('address') || '';
    if (!isBase58Address(address)) {
      return sendError(res, 400, 'bad_address', 'That is not a Solana wallet address.');
    }
    const hit = cache.get(address);
    if (hit && Date.now() - hit.at < 30000) return sendJson(res, 200, hit.body, { 'X-Cache': 'hit', 'Cache-Control': 'no-store' });

    let accounts = [];
    let solAmount = null;
    try {
      const [sol, ...results] = await Promise.all([solBalance(address), ...PROGRAMS.map((p) => rpc(address, p))]);
      accounts = results.flat();
      solAmount = sol;
    } catch (err) {
      if (err && err.code === 'invalid') return sendError(res, 400, 'bad_address', 'That is not a Solana wallet address.');
      if (err && err.code === 'busy') {
        return sendError(res, 429, 'rpc_busy', 'The Solana network node is busy. Wait a few seconds and try again.', { 'Retry-After': '10' });
      }
      if (err && err.name === 'AbortError') {
        return sendError(res, 504, 'timeout', 'That wallet has so many tokens that the Solana network took too long to answer. Try a smaller wallet, or try again.');
      }
      return sendError(res, 502, 'rpc', 'We could not read that wallet from the Solana network. Try again in a moment.');
    }
    const all = summarise(accounts);
    const tokens = all.slice(0, MAX_TOKENS);
    const body = JSON.stringify({ address, sol: solAmount, tokens, total: all.length, truncated: all.length > tokens.length });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    cache.set(address, { at: Date.now(), body });
    return sendJson(res, 200, body, { 'Cache-Control': 'no-store', 'X-Cache': 'miss' });
  } catch {
    return sendError(res, 500, 'server', 'Something went wrong on our side. Try again in a moment.');
  }
}
