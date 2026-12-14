import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTrending, FALLBACK, SOL_MINT } from '../public/js/trending.js';
import { isSolanaAddress } from '../public/js/classify.js';

const tok = (address, symbol, name) => ({ id: `solana_${address}`, type: 'token', attributes: { address, symbol, name } });
const pool = (address) => ({ relationships: { base_token: { data: { id: `solana_${address}`, type: 'token' } } } });
const A = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const B = '2eqFvLZTCUNxNPSKVdcpjFPuudvP44fHSQVJHyVgETCH';
const C = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const U = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

test('trending: dedupes, skips SOL and stablecoins, keeps order, caps the list', () => {
  const json = {
    data: [pool(B), pool(SOL_MINT), pool(U), pool(A), pool(B), pool(C)],
    included: [tok(B, 'BROK', 'Brok'), tok(SOL_MINT, 'SOL', 'Wrapped SOL'), tok(U, 'USDC', 'USD Coin'), tok(A, 'Bonk', 'Bonk'), tok(C, 'JUP', 'Jupiter')],
  };
  assert.deepEqual(pickTrending(json).map((t) => t.name), ['Brok', 'Bonk', 'Jupiter']);
  assert.equal(pickTrending(json, 2).length, 2);
});

test('trending: odd or empty answers give an empty list, not a crash', () => {
  assert.deepEqual(pickTrending(null), []);
  assert.deepEqual(pickTrending({}), []);
  assert.deepEqual(pickTrending({ data: [pool(A)], included: [] }), []);
  assert.deepEqual(pickTrending({ data: [{}], included: [tok(A, 'X', '')] }), []);
});

test('fallback list is valid Solana addresses', () => {
  assert.ok(FALLBACK.length >= 4);
  for (const t of FALLBACK) assert.ok(isSolanaAddress(t.address) && t.name);
});
