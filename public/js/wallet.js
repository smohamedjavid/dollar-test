// Wallet check: every token in a public Solana wallet, run through the test.
import { api, loadRefs } from './api.js';
import { coinFromOnchain } from './model.js';
import { defaultTarget, evaluate } from './verdict.js';
import { oneInEvery } from './mathx.js';
import { testLink } from './urlstate.js';
import * as F from './format.js';

export async function checkWallet(address, cur) {
  const wallet = await api.wallet(address);
  const mints = (wallet.tokens || []).map((t) => t.mint);
  const held = new Map((wallet.tokens || []).map((t) => [t.mint, t.amount]));
  const refs = await loadRefs(cur);
  if (!refs.usdRate) {
    const e = new Error('We could not get the exchange rate for that currency just now. Try US dollars, or try again.');
    e.code = 'no_rate';
    throw e;
  }

  const chunks = [];
  for (let i = 0; i < mints.length; i += 30) chunks.push(mints.slice(i, i + 30));
  const responses = await Promise.allSettled(chunks.map((c) => api.tokens(c)));
  const attrs = [];
  let failedChunks = 0;
  for (const r of responses) {
    if (r.status === 'fulfilled' && Array.isArray(r.value.data)) {
      for (const t of r.value.data) if (t && t.attributes) attrs.push(t);
    } else failedChunks++;
  }

  const rows = [];
  const pegged = [];
  for (const t of attrs) {
    const addr = t.attributes.address;
    try {
      const coin = coinFromOnchain({ data: t }, refs.usdRate);
      if (isPegged(coin.price / refs.usdRate)) {
        pegged.push(coin.symbol || coin.name);
        continue;
      }
      const target = defaultTarget(coin.price);
      const ev = evaluate({ coin, target, refs, cur });
      const amount = Number(held.get(addr));
      rows.push({ coin, target, ev, amount, value: amount * coin.price, multiple: Math.max(1, target / coin.price) });
    } catch {
      /* no usable price or size: counted as unpriced below */
    }
  }
  // Native SOL comes first. It is not a token, so it has no token account.
  let solRow = null;
  if (wallet.sol != null && refs.solana) {
    const coin = refs.solana;
    const target = defaultTarget(coin.price);
    const ev = evaluate({ coin, target, refs, cur });
    solRow = { coin, target, ev, amount: wallet.sol, value: wallet.sol * coin.price, multiple: Math.max(1, target / coin.price), native: true };
  }
  return {
    solRow,
    rows,
    pegged,
    unpriced: Math.max(0, mints.length - rows.length - pegged.length),
    total: wallet.total || mints.length,
    truncated: !!wallet.truncated,
    failedChunks,
  };
}

// A token made to stay at one US dollar has nothing to test: its price is the point.
export function isPegged(priceUsd) {
  return Number.isFinite(priceUsd) && priceUsd >= 0.98 && priceUsd <= 1.02;
}

export function sortRows(rows, order) {
  const dir = order === 'far' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const d = a.ev.already === b.ev.already ? Math.log10(a.multiple) - Math.log10(b.multiple) : a.ev.already ? -1 : 1;
    return d * dir || b.value - a.value;
  });
}

export function rowSummary(row, cur) {
  const key = row.coin.address || row.coin.id;
  return {
    key,
    href: testLink(key, cur),
    name: row.coin.name,
    symbol: row.coin.symbol,
    native: !!row.native,
    held: F.words(row.amount),
    price: F.price(row.coin.price, cur),
    needs: row.ev.already ? 'Already there' : F.times(row.multiple),
    stamp: row.ev.stamp,
    target: F.target(row.target, cur),
    oneIn: oneInEvery(row.coin.price, row.target),
  };
}
