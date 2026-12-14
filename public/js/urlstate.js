// The page state lives in the address bar: coin, target, currency, and a few
// extras. Reloading the link brings back the same answer.
import { CURRENCIES, urlNumber } from './format.js';
import { isSolanaAddress } from './classify.js';
import { MAX_TARGET, MIN_TARGET } from './constants.js';

const CODES = new Set(CURRENCIES.map((c) => c.code));
const COIN_ID = /^[a-z0-9][a-z0-9._-]{0,99}$/;

export function validCoinKey(s) {
  if (typeof s !== 'string') return false;
  return COIN_ID.test(s) || isSolanaAddress(s);
}

export const DEFAULT_STATE = Object.freeze({
  coin: null, // coin id or Solana token address
  target: null, // number, or null for the default
  cur: 'usd',
  basis: 'circ', // 'circ' counts coins out today, 'all' counts every coin that will exist
  like: null, // second coin id for "priced like"
  growth: 10, // percent a month
});

export function parseState(search) {
  const p = new URLSearchParams(search || '');
  const state = { ...DEFAULT_STATE };
  const c = p.get('c');
  if (c && validCoinKey(c)) state.coin = c;
  const cur = (p.get('cur') || '').toLowerCase();
  if (CODES.has(cur)) state.cur = cur;
  const t = Number(p.get('t'));
  if (p.get('t') && Number.isFinite(t) && t >= MIN_TARGET && t <= MAX_TARGET) state.target = t;
  if (p.get('b') === 'all') state.basis = 'all';
  const like = p.get('like');
  if (like && COIN_ID.test(like)) state.like = like;
  const g = Number(p.get('g'));
  if (p.get('g') && Number.isFinite(g) && g > 0 && g <= 1000) state.growth = g;
  return state;
}

export function serializeState(state) {
  const p = new URLSearchParams();
  if (state.coin && validCoinKey(state.coin)) p.set('c', state.coin);
  if (state.target != null && state.coin) p.set('t', urlNumber(state.target));
  if (state.cur && state.cur !== 'usd') p.set('cur', state.cur);
  if (state.basis === 'all') p.set('b', 'all');
  if (state.like && COIN_ID.test(state.like)) p.set('like', state.like);
  if (state.growth && state.growth !== DEFAULT_STATE.growth) p.set('g', urlNumber(state.growth, 4));
  const s = p.toString();
  return s ? `?${s}` : '';
}

// A link that opens the full test for one coin id or Solana token address.
export function testLink(key, cur = 'usd') {
  return `/${serializeState({ ...DEFAULT_STATE, coin: key, cur })}`;
}
