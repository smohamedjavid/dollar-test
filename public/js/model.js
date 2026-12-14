// Turn raw CoinGecko answers into the one shape the page uses.
// A coin model: { key, id, name, symbol, image, rank, price, cap, supply, future,
//   futureKind, capKind, source, address, notes }
import { GOLD_OUNCES, GOLD_YEAR, MONEY_USD, MONEY_YEAR, MID_RANK, GOLD_TOKEN_ID } from './constants.js';

const num = (v) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const pos = (v) => {
  const n = num(v);
  return n != null && n > 0 ? n : null;
};

export class CoinError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// From /coins/{id}
export function coinFromDetail(detail, cur) {
  const md = detail && detail.market_data;
  const name = (detail && detail.name) || 'This coin';
  if (!md) throw new CoinError('no_price', `CoinGecko has no trading price for ${name}, so there is nothing to test.`);
  const price = pos(md.current_price && md.current_price[cur]);
  if (!price) throw new CoinError('no_price', `CoinGecko has no ${cur.toUpperCase()} price for ${name} right now.`);
  let cap = pos(md.market_cap && md.market_cap[cur]);
  const circ = pos(md.circulating_supply);
  const total = pos(md.total_supply);
  const max = pos(md.max_supply);
  const notes = [];
  let capKind = 'market';
  // Prefer the reported circulating supply, so the size is price x coins and agrees
  // with the supply figures shown elsewhere. If CoinGecko's own market size is
  // more than 5% away from that, it has adjusted for something, so trust it.
  let supply = circ && (!cap || Math.abs(cap / price / circ - 1) < 0.05) ? circ : cap ? cap / price : circ;
  if (!supply && total) {
    supply = total;
    notes.push('CoinGecko does not list how many coins are in circulation, so we used the total supply.');
  }
  if (!supply) {
    throw new CoinError(
      'no_supply',
      `CoinGecko has a price for ${name} but no figure for how many coins exist, so its size cannot be worked out. Try another coin.`,
    );
  }
  if (!cap || supply === circ) cap = price * supply;
  const future = max || total || null;
  const rank = num(detail.market_cap_rank);
  const sol = detail.platforms && detail.platforms.solana;
  return {
    key: detail.id,
    id: detail.id,
    name,
    symbol: (detail.symbol || '').toUpperCase(),
    image: detail.image && (detail.image.small || detail.image.thumb || detail.image.large),
    rank: rank && rank > 0 ? rank : null,
    price,
    cap,
    supply,
    future: future && future >= supply * 0.999 ? future : supply,
    futureKind: max ? 'max' : total ? 'total' : null,
    capKind,
    source: 'coingecko',
    address: sol || null,
    notes,
  };
}

// From /onchain/networks/solana/tokens/{address}. usdRate converts dollars to the chosen currency.
export function coinFromOnchain(token, usdRate = 1) {
  const a = token && token.data && token.data.attributes;
  if (!a) throw new CoinError('not_found', 'We could not find a token at that address.');
  const name = a.name || a.symbol || 'This token';
  const priceUsd = pos(a.price_usd);
  if (!priceUsd) {
    throw new CoinError('no_price', `${name} has no trading price we can see, so there is nothing to test.`);
  }
  const mcapUsd = pos(a.market_cap_usd);
  const fdvUsd = pos(a.fdv_usd);
  const totalSupply = pos(a.normalized_total_supply);
  const notes = ['This token is not on CoinGecko’s coin list. Its size comes from onchain trading data.'];
  let capUsd = mcapUsd;
  let capKind = 'market';
  if (!capUsd && fdvUsd) {
    capUsd = fdvUsd;
    capKind = 'fdv';
    notes.push('No market size is listed, so we used the fully diluted value: the price times every coin that exists.');
  }
  if (!capUsd && totalSupply) {
    capUsd = priceUsd * totalSupply;
    capKind = 'fdv';
    notes.push('No market size is listed, so we used the price times the total supply.');
  }
  if (!capUsd) {
    throw new CoinError(
      'no_supply',
      `We found a price for ${name} but no figure for how many coins exist, so its size cannot be worked out.`,
    );
  }
  const price = priceUsd * usdRate;
  const cap = capUsd * usdRate;
  const supply = cap / price;
  const future = totalSupply && totalSupply >= supply * 0.999 ? totalSupply : supply;
  return {
    key: a.address,
    id: a.coingecko_coin_id || null,
    name,
    symbol: (a.symbol || '').toUpperCase(),
    image: a.image_url && /^https:\/\//.test(a.image_url) && !/missing/.test(a.image_url) ? a.image_url : null,
    rank: null,
    price,
    cap,
    supply,
    future,
    futureKind: totalSupply ? 'total' : null,
    capKind,
    circKnown: capKind !== 'fdv',
    source: 'onchain',
    address: a.address,
    notes,
  };
}

// From one row of /coins/markets (used for the second coin in "priced like" and for lists).
export function coinFromMarketRow(row) {
  const price = pos(row.current_price);
  const cap = pos(row.market_cap);
  if (!price || !cap) return null;
  const circ = pos(row.circulating_supply) || cap / price;
  const max = pos(row.max_supply);
  const total = pos(row.total_supply);
  return {
    key: row.id,
    id: row.id,
    name: row.name,
    symbol: (row.symbol || '').toUpperCase(),
    image: row.image,
    rank: num(row.market_cap_rank),
    price,
    cap,
    supply: cap / price,
    future: max || total || circ,
    futureKind: max ? 'max' : total ? 'total' : null,
    capKind: 'market',
    source: 'coingecko',
    address: null,
    notes: [],
  };
}

// Dollars to the chosen currency, using the world-total figures from /global.
export function usdRateFrom(global, cur) {
  if (cur === 'usd') return 1;
  const t = global && global.data && global.data.total_market_cap;
  const a = t && pos(t[cur]);
  const b = t && pos(t.usd);
  return a && b ? a / b : null;
}

// Build the reference sizes in the chosen currency.
// top: rows of /coins/markets (top 250). gold: rows for pax-gold. global: /global.
// Any part may be missing; the result lists what is missing in `problems`.
export function buildRefs({ cur, top, gold, global }) {
  const items = {};
  const problems = [];
  const list = [];
  const rows = Array.isArray(top) ? top : [];
  for (const r of rows) {
    const cap = pos(r.market_cap);
    if (cap) list.push({ id: r.id, name: r.name, cap, rank: num(r.market_cap_rank) });
  }
  const byId = (id) => rows.find((r) => r.id === id);
  const named = (key, id, label) => {
    const r = byId(id);
    const v = r && pos(r.market_cap);
    if (v) items[key] = { key, label, value: v, name: r.name };
    else problems.push(label);
  };
  named('solana', 'solana', 'Solana');
  named('ethereum', 'ethereum', 'Ethereum');
  named('bitcoin', 'bitcoin', 'Bitcoin');
  const mid = rows.find((r) => num(r.market_cap_rank) === MID_RANK) || rows[MID_RANK - 1];
  const midCap = mid && pos(mid.market_cap);
  if (midCap) {
    items.mid = {
      key: 'mid',
      label: `A mid-size coin (the ${MID_RANK}th biggest: ${mid.name})`,
      short: 'A mid-size coin',
      value: midCap,
      name: mid.name,
    };
  } else problems.push('A mid-size coin');

  const g = global && global.data && global.data.total_market_cap;
  const crypto = g && pos(g[cur]);
  if (crypto) items.crypto = { key: 'crypto', label: 'All crypto together', value: crypto };
  else problems.push('All crypto together');

  const goldRow = Array.isArray(gold) ? gold.find((r) => r.id === GOLD_TOKEN_ID) || gold[0] : null;
  const goldPrice = goldRow && pos(goldRow.current_price);
  if (goldPrice) {
    items.gold = {
      key: 'gold',
      label: 'All the gold ever mined (estimate)',
      value: goldPrice * GOLD_OUNCES,
      estimate: true,
      year: GOLD_YEAR,
    };
  } else problems.push('All the gold ever mined');

  const rate = usdRateFrom(global, cur);
  if (rate) {
    items.money = {
      key: 'money',
      label: `All the money in the world (estimate, ${MONEY_YEAR})`,
      value: MONEY_USD * rate,
      estimate: true,
      year: MONEY_YEAR,
    };
  } else problems.push('All the money in the world');

  const solRow = byId('solana');
  return { cur, usdRate: rate, items, list, problems, solana: solRow ? coinFromMarketRow(solRow) : null };
}

// A serial number built from the coin's real figures, like the strip on a note.
export function serialFor(coin) {
  const sym = (coin.symbol || 'COIN').replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(2, 'X');
  const rank = coin.rank ? String(coin.rank).padStart(4, '0') : '0000';
  const supplyInt = String(Math.max(0, Math.floor(coin.supply || 0)));
  const supply = supplyInt.length > 16 ? supplyInt.slice(0, 16) : supplyInt.padStart(8, '0');
  let sum = 0;
  for (const ch of sym + rank + supply) sum += ch.charCodeAt(0);
  const check = String.fromCharCode(65 + (sum % 26));
  return `${sym}${rank} ${supply} ${check}`;
}
