import test from 'node:test';
import assert from 'node:assert/strict';
import { coinFromDetail, coinFromOnchain, coinFromMarketRow, buildRefs, usdRateFrom, serialFor, CoinError } from '../public/js/model.js';

const bonkDetail = {
  id: 'bonk',
  symbol: 'bonk',
  name: 'Bonk',
  market_cap_rank: 159,
  image: { small: 'https://coin-images.coingecko.com/x.png' },
  platforms: { solana: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  market_data: {
    current_price: { usd: 0.00000185, inr: 0.000155 },
    market_cap: { usd: 163016362, inr: 13700000000 },
    circulating_supply: 87994253395615,
    total_supply: 87994253395955,
    max_supply: null,
  },
};

test('coin from detail: size comes from market cap, supply is cap / price', () => {
  const c = coinFromDetail(bonkDetail, 'usd');
  assert.equal(c.name, 'Bonk');
  assert.equal(c.symbol, 'BONK');
  assert.equal(c.rank, 159);
  assert.equal(c.supply, 87994253395615);
  assert.ok(Math.abs(c.cap - 0.00000185 * 87994253395615) < 1);
  assert.equal(c.futureKind, 'total');
  assert.equal(c.address, 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
});

test('currency picks the right price', () => {
  assert.equal(coinFromDetail(bonkDetail, 'inr').price, 0.000155);
  assert.throws(() => coinFromDetail(bonkDetail, 'ngn'), (e) => e instanceof CoinError && e.code === 'no_price');
});

test('when CoinGecko adjusts its market size, we trust it over the raw supply', () => {
  const d = structuredClone(bonkDetail);
  d.market_data.market_cap.usd = 100000000;
  const c = coinFromDetail(d, 'usd');
  assert.equal(c.cap, 100000000);
  assert.ok(Math.abs(c.supply - 100000000 / 0.00000185) < 1);
});

test('no market cap: falls back to circulating supply, then total', () => {
  const d = structuredClone(bonkDetail);
  d.market_data.market_cap.usd = 0;
  const c = coinFromDetail(d, 'usd');
  assert.ok(Math.abs(c.cap - 0.00000185 * 87994253395615) < 1);
  d.market_data.circulating_supply = 0;
  const c2 = coinFromDetail(d, 'usd');
  assert.equal(c2.supply, 87994253395955);
  assert.equal(c2.notes.length, 1);
});

test('no supply at all is a clear error, not a crash', () => {
  const d = structuredClone(bonkDetail);
  d.market_data.market_cap.usd = null;
  d.market_data.circulating_supply = null;
  d.market_data.total_supply = null;
  assert.throws(() => coinFromDetail(d, 'usd'), (e) => e.code === 'no_supply' && /Try another coin/.test(e.message));
  assert.throws(() => coinFromDetail({ name: 'X' }, 'usd'), (e) => e.code === 'no_price');
});

test('max supply wins for the "will exist" figure', () => {
  const d = structuredClone(bonkDetail);
  d.market_data.max_supply = 100000000000000;
  const c = coinFromDetail(d, 'usd');
  assert.equal(c.future, 100000000000000);
  assert.equal(c.futureKind, 'max');
});

const token = (a) => ({ data: { attributes: { address: 'AAA', name: 'Brok', symbol: 'BROK', price_usd: '0.0008', fdv_usd: '820000', market_cap_usd: null, normalized_total_supply: '972194059.3', coingecko_coin_id: null, image_url: 'missing.png', ...a } } });

test('onchain token with no market cap uses fully diluted value and says so', () => {
  const c = coinFromOnchain(token(), 1);
  assert.equal(c.capKind, 'fdv');
  assert.equal(c.source, 'onchain');
  assert.equal(c.cap, 820000);
  assert.equal(c.image, null);
  assert.ok(c.notes.length >= 2);
});

test('onchain values are converted to the chosen currency', () => {
  const c = coinFromOnchain(token({ market_cap_usd: '1000000' }), 83);
  assert.equal(c.cap, 83000000);
  assert.ok(Math.abs(c.price - 0.0008 * 83) < 1e-9);
  assert.equal(c.capKind, 'market');
});

test('onchain token without a price or size is an error', () => {
  assert.throws(() => coinFromOnchain(token({ price_usd: null })), (e) => e.code === 'no_price');
  assert.throws(() => coinFromOnchain(token({ fdv_usd: null, normalized_total_supply: null })), (e) => e.code === 'no_supply');
  assert.throws(() => coinFromOnchain({}), (e) => e.code === 'not_found');
});

test('market row to coin', () => {
  const c = coinFromMarketRow({ id: 'dogecoin', name: 'Dogecoin', symbol: 'doge', current_price: 0.1, market_cap: 1e10, market_cap_rank: 9, max_supply: null, total_supply: 1.5e11, image: 'x' });
  assert.equal(c.supply, 1e11);
  assert.equal(c.future, 1.5e11);
  assert.equal(coinFromMarketRow({ id: 'x', current_price: 0, market_cap: 5 }), null);
});

const rows = [
  { id: 'bitcoin', name: 'Bitcoin', market_cap: 9e11, market_cap_rank: 1 },
  { id: 'ethereum', name: 'Ethereum', market_cap: 3.6e11, market_cap_rank: 2 },
  { id: 'solana', name: 'Solana', market_cap: 4.6e10, market_cap_rank: 7 },
  ...Array.from({ length: 92 }, (_, i) => ({ id: 'c' + i, name: 'C' + i, market_cap: 1e10 / (i + 2), market_cap_rank: i + 8 })),
  { id: 'mid', name: 'LayerZero', market_cap: 4.16e8, market_cap_rank: 100 },
];
const global = { data: { total_market_cap: { usd: 1.7e12, inr: 1.6e14 } } };

test('references are built in the chosen currency', () => {
  const refs = buildRefs({ cur: 'usd', top: rows, gold: [{ id: 'pax-gold', current_price: 3600 }], global });
  assert.equal(refs.items.bitcoin.value, 9e11);
  assert.equal(refs.items.mid.name, 'LayerZero');
  assert.equal(refs.items.crypto.value, 1.7e12);
  assert.ok(Math.abs(refs.items.gold.value - 3600 * 6.95e9) < 1);
  assert.equal(refs.items.money.value, 1.1e14);
  assert.deepEqual(refs.problems, []);
  assert.ok(refs.items.gold.estimate && refs.items.money.estimate);
  const inr = buildRefs({ cur: 'inr', top: rows, gold: [{ id: 'pax-gold', current_price: 300000 }], global });
  assert.ok(Math.abs(inr.usdRate - 1.6e14 / 1.7e12) < 1e-9);
  assert.ok(Math.abs(inr.items.money.value - 1.1e14 * inr.usdRate) < 1);
});

test('missing pieces are listed, not fatal', () => {
  const refs = buildRefs({ cur: 'usd', top: null, gold: null, global: null });
  assert.ok(refs.problems.length >= 5);
  assert.deepEqual(refs.list, []);
  assert.equal(usdRateFrom(null, 'inr'), null);
  assert.equal(usdRateFrom(null, 'usd'), 1);
});

test('serial number comes from the coin figures', () => {
  const s = serialFor({ symbol: 'BONK', rank: 159, supply: 87994253395615 });
  assert.match(s, /^BONK0159 87994253395615 [A-Z]$/);
  assert.match(serialFor({ symbol: '', rank: null, supply: 5 }), /^COIN0000 00000005 [A-Z]$/);
});
