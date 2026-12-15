// The long tail: tokens that CoinGecko only knows through onchain data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coinFromOnchain, buildRefs } from '../public/js/model.js';
import { evaluate, defaultTarget, ladderLayout } from '../public/js/verdict.js';
import { burnShare, coinsLeft, monthsAtGrowth, pricedLike } from '../public/js/mathx.js';
import { testLink, parseState } from '../public/js/urlstate.js';
import { checkWallet, rowSummary } from '../public/js/wallet.js';

const BROK = '2eqFvLZTCUNxNPSKVdcpjFPuudvP44fHSQVJHyVgETCH';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const attrs = (a) => ({ address: BROK, name: 'Brok', symbol: 'BROK', price_usd: '0.000843549592', fdv_usd: '820093.9', market_cap_usd: null, normalized_total_supply: '972194059.3', coingecko_coin_id: null, image_url: null, ...a });

const rows = [
  { id: 'bitcoin', name: 'Bitcoin', market_cap: 9e11, market_cap_rank: 1, current_price: 46000 },
  { id: 'ethereum', name: 'Ethereum', market_cap: 3.6e11, market_cap_rank: 2, current_price: 3000 },
  { id: 'solana', name: 'Solana', symbol: 'sol', current_price: 57, market_cap: 3.3e10, market_cap_rank: 7 },
  { id: 'mid', name: 'LayerZero', market_cap: 4.16e8, market_cap_rank: 100 },
];
const global = { data: { total_market_cap: { usd: 1.7e12, inr: 1.6e14 } } };
const refs = buildRefs({ cur: 'usd', top: rows, gold: [{ id: 'pax-gold', current_price: 3600 }], global });

test('a token only the onchain endpoint knows gets the whole answer', () => {
  const coin = coinFromOnchain({ data: { attributes: attrs() } }, 1);
  assert.equal(coin.id, null);
  assert.equal(coin.source, 'onchain');
  const t = defaultTarget(coin.price);
  assert.equal(t, 1);
  const ev = evaluate({ coin, target: t, refs, cur: 'usd' });
  assert.equal(ev.tier, 'grow');
  assert.ok(ev.sentence.includes('grow'));
  // ladder: today, at target and the references all land on one scale
  const layout = ladderLayout([
    { key: 'now', value: coin.cap },
    { key: 'target', value: (coin.cap * t) / coin.price },
    ...Object.values(refs.items).map((r) => ({ key: r.key, value: r.value })),
  ]);
  assert.equal(layout.items.length, 2 + Object.keys(refs.items).length);
  assert.ok(layout.items.every((i) => i.frac >= 0 && i.frac <= 1));
  // burn, time and priced-like work from price and supply alone
  assert.ok(burnShare(coin.price, t) > 0.99);
  assert.ok(coinsLeft(coin.supply, coin.price, t) < coin.supply);
  assert.ok(Number.isFinite(monthsAtGrowth(ev.multiple, 10)));
  assert.ok(pricedLike(coin.supply, 1e9) > coin.price);
  // what it lacks is said plainly: no listed size, so circulation is unknown
  assert.equal(coin.circKnown, false);
  assert.ok(coin.notes.some((n) => /not on CoinGecko/.test(n)));
  assert.ok(coin.notes.some((n) => /fully diluted/.test(n)));
});

test('an onchain token in another currency is converted, not left in dollars', () => {
  const usd = coinFromOnchain({ data: { attributes: attrs({ market_cap_usd: '1000000' }) } }, 1);
  const inr = coinFromOnchain({ data: { attributes: attrs({ market_cap_usd: '1000000' }) } }, 83);
  assert.ok(Math.abs(inr.price / usd.price - 83) < 1e-9);
  assert.equal(inr.circKnown, true);
});

test('the link for a token opens the full test for that address', () => {
  assert.equal(testLink(BROK, 'usd'), `/?c=${BROK}`);
  assert.equal(testLink('solana', 'inr'), '/?c=solana&cur=inr');
  assert.equal(parseState(testLink(BROK, 'inr').slice(1)).coin, BROK);
});

// ---- the wallet check, with the network mocked ----
const realFetch = globalThis.fetch;
const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('wallet check: SOL first, unlisted tokens tested, every row links to its full test', async () => {
  globalThis.fetch = async (url) => {
    const u = decodeURIComponent(String(url));
    if (u.includes('/api/wallet')) {
      return res({ address: 'W', sol: 2.5, total: 3, truncated: false, tokens: [{ mint: BROK, amount: 1000 }, { mint: BONK, amount: 5e6 }, { mint: 'So11111111111111111111111111111111111111112', amount: 0.1 }] });
    }
    if (u.includes('p=/coins/markets') && u.includes('per_page=250')) return res(rows);
    if (u.includes('p=/coins/markets')) return res([{ id: 'pax-gold', current_price: 3600 }]);
    if (u.includes('p=/global')) return res(global);
    if (u.includes('/tokens/multi/')) {
      return res({ data: [{ attributes: attrs() }, { attributes: attrs({ address: BONK, name: 'Bonk', symbol: 'Bonk', price_usd: '0.0000018', market_cap_usd: '160000000', fdv_usd: '160000000', normalized_total_supply: '88000000000000', coingecko_coin_id: 'bonk' }) }] });
    }
    throw new Error('unexpected ' + u);
  };
  const d = await checkWallet('W'.repeat(40), 'usd');
  assert.equal(d.solRow.coin.name, 'Solana');
  assert.equal(d.solRow.amount, 2.5);
  assert.equal(d.solRow.native, true);
  assert.equal(rowSummary(d.solRow, 'usd').href, '/?c=solana');
  assert.equal(d.rows.length, 2);
  for (const r of d.rows) {
    const s = rowSummary(r, 'usd');
    assert.equal(s.href, `/?c=${s.key}`);
    assert.equal(s.key, r.coin.address);
  }
  const brok = d.rows.find((r) => r.coin.name === 'Brok');
  assert.equal(brok.coin.source, 'onchain');
  assert.equal(d.unpriced, 1);
});

test('a token priced within two cents of one dollar is treated as pegged, others are not', async () => {
  const { isPegged } = await import('../public/js/wallet.js');
  assert.equal(isPegged(1), true);
  assert.equal(isPegged(0.9993), true);
  assert.equal(isPegged(1.02), true);
  assert.equal(isPegged(0.97), false);
  assert.equal(isPegged(1.031), false);
  assert.equal(isPegged(0.0000018), false);
  assert.equal(isPegged(NaN), false);
});
