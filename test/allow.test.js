import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRequest, ALLOWED_PATHS } from '../api/_allow.js';

const ok = (path, qs = '') => resolveRequest(path, new URLSearchParams(`p=${encodeURIComponent(path)}&${qs}`));
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

test('every path the page uses is allowed', () => {
  assert.equal(ok('/global').ok, true);
  assert.equal(ok('/search', 'query=bonk').ok, true);
  assert.equal(ok('/coins/markets', 'vs_currency=inr&order=market_cap_desc&per_page=250&page=1').ok, true);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&ids=pax-gold').ok, true);
  assert.equal(ok('/coins/bonk').ok, true);
  assert.equal(ok('/coins/bonk/market_chart', 'vs_currency=usd&days=max').ok, true);
  assert.equal(ok(`/onchain/networks/solana/tokens/${MINT}`).ok, true);
  assert.equal(ok(`/onchain/networks/solana/tokens/multi/${MINT},${MINT}`).ok, true);
  assert.equal(ok('/onchain/networks/solana/trending_pools', 'include=base_token&page=1').ok, true);
  assert.equal(ok('/onchain/networks/solana/trending_pools', 'page=9').ok, false);
  assert.equal(ok('/onchain/networks/eth/trending_pools').ok, false);
  assert.equal(ALLOWED_PATHS.length, 8);
});

test('fixed parameters are added and order is stable', () => {
  const r = ok('/coins/bonk');
  assert.equal(r.query.get('localization'), 'false');
  assert.equal(r.query.get('tickers'), 'false');
  const a = ok('/coins/markets', 'vs_currency=usd&ids=a,b').query.toString();
  const b = ok('/coins/markets', 'ids=a,b&vs_currency=usd').query.toString();
  assert.equal(a, b);
});

test('anything else is refused', () => {
  for (const p of ['/exchange_rates', '/ping', '/coins/list', '/coins/bonk/tickers', '/coins/../ping', '//evil.com', 'coins/bonk', '/coins/BONK', '/onchain/networks/eth/tokens/' + MINT, '/coins/bonk/market_chart/range']) {
    const r = ok(p, 'vs_currency=usd&days=max');
    assert.equal(r.ok, false, p);
  }
});

test('parameters are checked one by one', () => {
  assert.equal(ok('/coins/markets', 'vs_currency=xyz').ok, false);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&per_page=251').ok, false);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&page=0').ok, false);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&foo=1').ok, false);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&ids=Bad%20Id').ok, false);
  assert.equal(ok('/coins/markets', 'vs_currency=usd&vs_currency=inr').ok, false);
  assert.equal(ok('/coins/markets').ok, false);
  assert.equal(ok('/search').ok, false);
  assert.equal(ok('/search', 'query=' + 'x'.repeat(61)).ok, false);
  assert.equal(ok('/coins/bonk/market_chart', 'vs_currency=usd&days=7').ok, false);
  assert.equal(ok('/coins/bonk', 'x_cg_pro_api_key=stolen').ok, false);
  assert.equal(ok('/global', 'x=1').ok, false);
});

test('multi lookups stop at 30 addresses', () => {
  const many = Array(31).fill(MINT).join(',');
  assert.equal(ok(`/onchain/networks/solana/tokens/multi/${many}`).ok, false);
  const thirty = Array(30).fill(MINT).join(',');
  assert.equal(ok(`/onchain/networks/solana/tokens/multi/${thirty}`).ok, true);
  assert.equal(ok('/onchain/networks/solana/tokens/multi/short').ok, false);
});

test('other /coins endpoints cannot pass as a coin id', () => {
  for (const p of ['/coins/list', '/coins/categories', '/coins/top_gainers_losers', '/coins/list/market_chart']) {
    assert.equal(ok(p).ok, false, p);
    assert.equal(ok(p, 'vs_currency=usd&days=max').ok, false, p);
  }
  assert.equal(ok('/coins/bonk').ok, true);
});

test('inherited object keys are not parameter rules', () => {
  for (const k of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.equal(ok('/global', `${k}=x`).ok, false, k);
    assert.equal(ok('/coins/bonk', `${k}=x`).ok, false, k);
  }
});

test('encoded, smuggled and absolute paths are refused', () => {
  for (const p of ['/coins/bonk%2f..', '/coins/bonk?x=1', '/coins/bonk#x', '/coins/bonk\n', '/coins/%2e%2e', '/coins/a@evil.example', 'https://evil.example/global', '//evil.example/global', '/global/']) {
    assert.equal(ok(p).ok, false, p);
  }
});
