import test from 'node:test';
import assert from 'node:assert/strict';
import { parseState, serializeState, DEFAULT_STATE } from '../public/js/urlstate.js';

test('empty url gives the defaults', () => {
  assert.deepEqual(parseState(''), DEFAULT_STATE);
  assert.equal(serializeState(DEFAULT_STATE), '');
});

test('round trip', () => {
  const s = { coin: 'bonk', target: 100, cur: 'inr', basis: 'all', like: 'dogecoin', growth: 25 };
  const url = serializeState(s);
  assert.equal(url, '?c=bonk&t=100&cur=inr&b=all&like=dogecoin&g=25');
  assert.deepEqual(parseState(url), s);
});

test('tiny targets stay readable and survive a round trip', () => {
  const s = { ...DEFAULT_STATE, coin: 'bonk', target: 0.00005 };
  const url = serializeState(s);
  assert.ok(!/e-/.test(url));
  assert.equal(parseState(url).target, 0.00005);
});

test('solana addresses are valid coin keys', () => {
  const a = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  assert.equal(parseState(`?c=${a}`).coin, a);
});

test('bad values fall back', () => {
  const s = parseState('?c=<script>&cur=xyz&t=-5&g=abc&b=nope&like=A%20B');
  assert.deepEqual(s, DEFAULT_STATE);
  assert.equal(parseState('?c=bonk&t=1e40').target, null);
  assert.equal(parseState('?c=bonk&t=0').target, null);
  assert.equal(parseState('?cur=INR').cur, 'inr');
});

test('target is only written when there is a coin', () => {
  assert.equal(serializeState({ ...DEFAULT_STATE, target: 5 }), '');
});
