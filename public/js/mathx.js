// Burn, time, and "priced like" arithmetic. Pure functions.

// Share of all coins that would have to be destroyed so one coin costs the
// target, if the whole coin stays the same size. 0..1
export function burnShare(price, target) {
  if (!(price > 0) || !(target > 0) || price >= target) return 0;
  return 1 - price / target;
}

// Out of every N coins today, one would be left.
export function oneInEvery(price, target) {
  if (!(price > 0) || price >= target) return 1;
  return target / price;
}

export function coinsLeft(supply, price, target) {
  if (price >= target) return supply;
  return (supply * price) / target;
}

// Months of steady growth (pct per month, compounding) to grow by `multiple`.
export function monthsAtGrowth(multiple, pct) {
  if (!(multiple > 1)) return 0;
  if (!(pct > 0)) return Infinity;
  return Math.log(multiple) / Math.log(1 + pct / 100);
}

// Growth per month as a growth per year multiple.
export function yearlyMultiple(pct) {
  return Math.pow(1 + pct / 100, 12);
}

// Best stretch of `days` days in a daily price history: [[timestampMs, price], ...]
// Returns { ratio, from, to } or null when the history is too short.
export function bestWindow(prices, days = 30) {
  if (!Array.isArray(prices)) return null;
  const pts = prices.filter((p) => Array.isArray(p) && p[1] > 0 && Number.isFinite(p[0]));
  if (pts.length < 2) return null;
  const span = days * 86400000;
  const slack = 43200000; // half a day, so daily points at odd hours still count
  let best = null;
  let j = 0;
  for (let i = 0; i < pts.length; i++) {
    if (j < i) j = i;
    while (j < pts.length && pts[j][0] - pts[i][0] < span - slack) j++;
    if (j >= pts.length) break;
    const ratio = pts[j][1] / pts[i][1];
    if (!best || ratio > best.ratio) best = { ratio, from: pts[i][0], to: pts[j][0] };
  }
  return best;
}

// How many months in a row at the best-ever pace to reach the multiple.
export function monthsInARow(multiple, bestRatio) {
  if (!(multiple > 1)) return 0;
  if (!(bestRatio > 1)) return Infinity;
  return Math.ceil(Math.log(multiple) / Math.log(bestRatio) - 1e-9);
}

// If coin A were as big as coin B, one A would cost this much.
export function pricedLike(supplyA, capB) {
  if (!(supplyA > 0)) return null;
  return capB / supplyA;
}
