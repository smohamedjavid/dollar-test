// The arithmetic behind the answer. Pure functions, no DOM, no network.
import * as F from './format.js';

// The first target: 1 unit of the chosen currency, or the next power of ten
// if the coin already trades at or above it.
export function defaultTarget(price) {
  if (!(price > 0) || !Number.isFinite(price)) return 1;
  if (price < 1) return 1;
  return Math.pow(10, Math.floor(Math.log10(price)) + 1);
}

// Reference tiers, smallest to largest. The "mid" reference is drawn on the
// ladder but is not a verdict tier.
export const TIER_REFS = ['solana', 'ethereum', 'bitcoin', 'crypto', 'gold', 'money'];

export function sizeAtTarget(cap, price, target) {
  return (cap * target) / price;
}

// Which tier does a size fall in? refs is { items: { key: { value } } }.
export function tierFor(size, refs, selfId) {
  let best = null;
  for (const key of TIER_REFS) {
    const item = refs && refs.items && refs.items[key];
    if (!item || !Number.isFinite(item.value) || !(item.value > 0)) continue;
    if (selfId && item.key === selfId) continue; // a coin is never "bigger than itself"
    if (size >= item.value && (!best || item.value > best.value)) best = item;
  }
  return best;
}

// Nearest coin by size, comparing on a log scale. list = [{ id, name, cap }]
export function nearestCoin(list, size, excludeId) {
  let best = null;
  let bestGap = Infinity;
  for (const c of list || []) {
    if (c.id === excludeId || !(c.cap > 0)) continue;
    const gap = Math.abs(Math.log10(c.cap / size));
    if (gap < bestGap) {
      bestGap = gap;
      best = c;
    }
  }
  return best ? { coin: best, gap: bestGap } : null;
}

const STAMPS = {
  there: 'Already there',
  solana: 'Bigger than Solana',
  ethereum: 'Bigger than Ethereum',
  bitcoin: 'Bigger than Bitcoin',
  crypto: 'Bigger than all crypto',
  gold: 'Bigger than all gold',
  money: 'More than all money',
};

// coin: { id, name, price, cap }   supply is carried by cap/price.
// Returns everything the page says about the answer.
export function evaluate({ coin, target, refs, cur = 'usd', cap }) {
  const price = coin.price;
  const useCap = cap != null ? cap : coin.cap;
  const tgt = F.target(target, cur);
  const out = { price, target, cur, cap: useCap };
  if (price >= target) {
    out.already = true;
    out.multiple = 1;
    out.size = useCap;
    out.tier = 'there';
    out.ref = null;
    out.stamp = STAMPS.there;
    out.sentence = `${coin.name} is already at ${F.price(price, cur)}, which is above ${tgt}.`;
    return out;
  }
  const multiple = target / price;
  const size = (useCap * target) / price;
  out.already = false;
  out.multiple = multiple;
  out.size = size;
  const sizeText = F.money(size, cur);
  const head = `For ${coin.name} to reach ${tgt}, all of it together would have to be worth ${sizeText}.`;
  const ref = tierFor(size, refs, coin.id);
  if (ref) {
    out.tier = ref.key;
    out.ref = ref;
    out.stamp = STAMPS[ref.key];
    const tail = {
      solana: `That is more than Solana is worth today (${F.money(ref.value, cur)}).`,
      ethereum: `That is more than Ethereum is worth today (${F.money(ref.value, cur)}).`,
      bitcoin: `That is more than Bitcoin is worth today (${F.money(ref.value, cur)}).`,
      crypto: `That is more than every coin in crypto put together (${F.money(ref.value, cur)}).`,
      gold: `That is more than all the gold ever mined (our estimate: ${F.money(ref.value, cur)}).`,
      money: `That is more than all the money in the world (our estimate: ${F.money(ref.value, cur)}).`,
    }[ref.key];
    out.sentence = `${head} ${tail}`;
    return out;
  }
  out.tier = 'grow';
  out.ref = null;
  if (multiple < 1.05) {
    out.stamp = 'Almost there';
    out.sentence = `${coin.name} is at ${F.price(price, cur)}, just under ${tgt}. At ${tgt}, all of it together would be worth ${sizeText}.`;
    return out;
  }
  out.stamp = `Grow ${F.times(multiple)}`;
  const grow = `For ${coin.name} to reach ${tgt}, all of it together would have to grow ${F.times(multiple)}, to ${sizeText}.`;
  const list = (refs && refs.list) || [];
  const near = nearestCoin(list, size, coin.id);
  if (near && near.gap <= 0.5) {
    out.near = near.coin;
    out.sentence = `${grow} That is about the size of ${near.coin.name} today.`;
  } else {
    const below = list.filter((c) => c.id !== coin.id && c.cap < size).length;
    out.below = below;
    if (below > 0) {
      out.sentence = `${grow} That would be bigger than ${below} of the ${list.length} biggest coins today.`;
    } else if (list.length) {
      out.sentence = `${grow} That is still smaller than any of the ${list.length} biggest coins today.`;
    } else {
      out.sentence = grow;
    }
  }
  return out;
}

// ---- The ladder: one honest log scale ----

// items: [{ key, label, value, kind }]. Returns the same items with a frac in
// 0..1 along the scale, plus the scale itself (powers of ten).
export function ladderLayout(items) {
  const valid = items.filter((i) => Number.isFinite(i.value) && i.value > 0);
  if (!valid.length) return { items: [], lo: 0, hi: 1 };
  const logs = valid.map((i) => Math.log10(i.value));
  const lo = Math.floor(Math.min(...logs)) - 1;
  let hi = Math.ceil(Math.max(...logs));
  if (hi <= lo + 1) hi = lo + 2;
  const out = valid
    .map((i) => ({ ...i, frac: (Math.log10(i.value) - lo) / (hi - lo) }))
    .sort((a, b) => b.value - a.value);
  return { items: out, lo, hi };
}

const SCALE_WORDS = {
  3: 'thousand',
  6: 'million',
  9: 'billion',
  12: 'trillion',
  15: 'quadrillion',
  18: 'quintillion',
  21: 'sextillion',
  24: 'septillion',
  27: 'octillion',
  30: 'nonillion',
  33: 'decillion',
};

// Tick marks at every power of ten; labels at every third (or sixth, ninth...)
// one, as many as fit. maxLabels is how many labels the screen can hold.
export function ladderTicks(lo, hi, cur = 'usd', maxLabels = 6) {
  const symbol = F.currencyInfo(cur).symbol;
  let stride = 3;
  const count = (st) => {
    let n = 0;
    for (let e = Math.max(lo, 0); e <= hi; e++) if (e % st === 0) n++;
    return n;
  };
  while (count(stride) > maxLabels && stride < 60) stride += 3;
  const ticks = [];
  for (let e = lo; e <= hi; e++) {
    const frac = (e - lo) / (hi - lo);
    let label = null;
    if (e >= 0 && e % stride === 0) {
      if (e === 0) label = `${symbol}1`;
      else if (SCALE_WORDS[e]) label = `${symbol}1 ${SCALE_WORDS[e]}`;
      else label = `${symbol}1 and ${e} zeros`;
    }
    ticks.push({ exp: e, frac, label });
  }
  return ticks;
}
