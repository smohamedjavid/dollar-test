import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../public/js/verdict.js';

const refs = {
  items: {
    mid: { key: 'mid', value: 4.16e8 },
    solana: { key: 'solana', value: 4.6e10 },
    ethereum: { key: 'ethereum', value: 3.6e11 },
    bitcoin: { key: 'bitcoin', value: 9.3e11 },
    crypto: { key: 'crypto', value: 1.7e12 },
    gold: { key: 'gold', value: 2.5e13 },
    money: { key: 'money', value: 1.1e14 },
  },
  list: [
    { id: 'a', name: 'Alpha', cap: 1e9 },
    { id: 'b', name: 'Beta', cap: 4e8 },
    { id: 'c', name: 'Gamma', cap: 9e7 },
  ],
};
const bonk = { id: 'bonk', name: 'Bonk', price: 1.85e-6, cap: 1.63e8 };

test('default target: 1, or the next power of ten above the price', () => {
  assert.equal(V.defaultTarget(0.000002), 1);
  assert.equal(V.defaultTarget(0.99), 1);
  assert.equal(V.defaultTarget(1), 10);
  assert.equal(V.defaultTarget(4), 10);
  assert.equal(V.defaultTarget(46707), 100000);
  assert.equal(V.defaultTarget(NaN), 1);
});

test('already there when price is at or above the target', () => {
  const r = V.evaluate({ coin: { ...bonk, price: 2 }, target: 1, refs });
  assert.equal(r.tier, 'there');
  assert.equal(r.already, true);
  assert.match(r.sentence, /already at/);
});

test('bonk to $1 is bigger than all the gold, smaller than all the money', () => {
  const r = V.evaluate({ coin: bonk, target: 1, refs });
  assert.equal(r.tier, 'gold');
  assert.equal(r.stamp, 'Bigger than all gold');
  assert.ok(r.size > 8e13 && r.size < 9.5e13);
  assert.match(r.sentence, /88\.1 trillion/);
});

test('each tier is reached in order', () => {
  const at = (size) => V.tierFor(size, refs);
  assert.equal(at(1e8), null);
  assert.equal(at(5e10).key, 'solana');
  assert.equal(at(4e11).key, 'ethereum');
  assert.equal(at(1e12).key, 'bitcoin');
  assert.equal(at(2e12).key, 'crypto');
  assert.equal(at(3e13).key, 'gold');
  assert.equal(at(2e14).key, 'money');
});

test('small climb says about the size of a nearby coin', () => {
  const coin = { id: 'x', name: 'Xcoin', price: 0.1, cap: 1e8 };
  const r = V.evaluate({ coin, target: 1, refs });
  assert.equal(r.tier, 'grow');
  assert.equal(r.stamp, 'Grow 10 times');
  assert.equal(r.near.name, 'Alpha');
  assert.match(r.sentence, /about the size of Alpha/);
});

test('far from any listed coin counts how many it would pass', () => {
  const coin = { id: 'x', name: 'Xcoin', price: 0.5, cap: 1.5e7 };
  const r = V.evaluate({ coin, target: 1, refs: { ...refs, list: [{ id: 'a', name: 'A', cap: 1e6 }, { id: 'b', name: 'B', cap: 1e12 }] } });
  assert.equal(r.tier, 'grow');
  assert.match(r.sentence, /bigger than 1 of the 2 biggest/);
});

test('works with no references at all', () => {
  const r = V.evaluate({ coin: bonk, target: 1, refs: { items: {}, list: [] } });
  assert.equal(r.tier, 'grow');
  assert.ok(r.sentence.includes('grow'));
});

test('a different cap (all coins counted) changes the size', () => {
  const a = V.evaluate({ coin: bonk, target: 1, refs });
  const b = V.evaluate({ coin: bonk, target: 1, refs, cap: bonk.cap * 2 });
  assert.ok(Math.abs(b.size / a.size - 2) < 1e-9);
});

test('nearestCoin skips the coin itself', () => {
  const n = V.nearestCoin([{ id: 'a', cap: 100 }, { id: 'b', cap: 120 }], 110, 'a');
  assert.equal(n.coin.id, 'b');
});

test('ladder layout is a log scale, biggest first', () => {
  const items = [
    { key: 'a', value: 1e6 },
    { key: 'b', value: 1e9 },
    { key: 'c', value: 1e12 },
  ];
  const l = V.ladderLayout(items);
  assert.equal(l.items[0].key, 'c');
  assert.equal(l.lo, 5);
  assert.equal(l.hi, 12);
  const fracs = Object.fromEntries(l.items.map((i) => [i.key, i.frac]));
  assert.ok(Math.abs(fracs.b - fracs.a - (fracs.c - fracs.b)) < 1e-9, 'equal steps for equal ratios');
  assert.equal(fracs.c, 1);
});

test('ladder layout ignores bad values', () => {
  const l = V.ladderLayout([{ key: 'a', value: NaN }, { key: 'b', value: 0 }, { key: 'c', value: 10 }]);
  assert.equal(l.items.length, 1);
  assert.ok(l.hi > l.lo);
  assert.deepEqual(V.ladderLayout([]).items, []);
});

test('ladder ticks label thousands, millions and so on', () => {
  const t = V.ladderTicks(5, 14, 'usd', 6);
  const labels = t.filter((x) => x.label).map((x) => x.label);
  assert.deepEqual(labels, ['$1 million', '$1 billion', '$1 trillion']);
  assert.equal(t[0].frac, 0);
  assert.equal(t.at(-1).frac, 1);
  const wide = V.ladderTicks(-6, 40, 'usd', 4).filter((x) => x.label);
  assert.ok(wide.length <= 4 && wide.length >= 1);
});

test('a price just under the target is "almost there"', () => {
  const r = V.evaluate({ coin: { id: 's', name: 'Stable', price: 0.999, cap: 1e9 }, target: 1, refs });
  assert.equal(r.stamp, 'Almost there');
  assert.match(r.sentence, /just under \$1/);
});

test('a reference coin is never compared with itself', () => {
  const sol = { id: 'solana', name: 'Solana', price: 57, cap: 3.3e10 };
  const r = V.evaluate({ coin: sol, target: 100, refs });
  assert.notEqual(r.tier, 'solana');
  assert.equal(r.tier, 'grow');
});
