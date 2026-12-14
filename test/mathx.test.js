import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/js/mathx.js';

test('burn share', () => {
  assert.equal(M.burnShare(1, 1), 0);
  assert.equal(M.burnShare(2, 1), 0);
  assert.ok(Math.abs(M.burnShare(0.5, 1) - 0.5) < 1e-12);
  assert.ok(Math.abs(M.burnShare(1.85e-6, 1) - (1 - 1.85e-6)) < 1e-15);
  assert.equal(M.burnShare(0, 1), 0);
  assert.equal(M.burnShare(NaN, 1), 0);
});

test('one in every N', () => {
  assert.equal(M.oneInEvery(0.001, 1), 1000);
  assert.equal(M.oneInEvery(5, 1), 1);
});

test('coins left after the burn', () => {
  assert.ok(Math.abs(M.coinsLeft(1000, 0.1, 1) - 100) < 1e-9);
  assert.equal(M.coinsLeft(1000, 2, 1), 1000);
});

test('months at a growth rate', () => {
  assert.equal(M.monthsAtGrowth(1, 10), 0);
  assert.equal(M.monthsAtGrowth(0.5, 10), 0);
  assert.ok(Math.abs(M.monthsAtGrowth(100, 100) - Math.log2(100)) < 1e-9);
  assert.equal(M.monthsAtGrowth(10, 0), Infinity);
  assert.ok(Math.abs(M.yearlyMultiple(100) - 4096) < 1e-6);
});

const day = 86400000;
test('best 30 days finds the sharpest month', () => {
  const prices = [];
  for (let i = 0; i < 100; i++) prices.push([i * day, 1]);
  // a jump from 1 to 8 between day 40 and day 70
  for (let i = 40; i <= 70; i++) prices[i][1] = 1 + (7 * (i - 40)) / 30;
  for (let i = 71; i < 100; i++) prices[i][1] = 8;
  const w = M.bestWindow(prices, 30);
  assert.ok(Math.abs(w.ratio - 8) < 1e-9);
  assert.equal(w.from, 40 * day);
  assert.equal(w.to, 70 * day);
});

test('best 30 days needs enough history', () => {
  assert.equal(M.bestWindow([[0, 1], [day, 2]], 30), null);
  assert.equal(M.bestWindow([], 30), null);
  assert.equal(M.bestWindow(null, 30), null);
});

test('best 30 days ignores zero prices', () => {
  const prices = [[0, 0], [day, 1]];
  for (let i = 2; i < 40; i++) prices.push([i * day, 2]);
  const w = M.bestWindow(prices, 30);
  assert.ok(w && w.ratio === 2);
});

test('months in a row at the best pace', () => {
  assert.equal(M.monthsInARow(64, 4), 3);
  assert.equal(M.monthsInARow(65, 4), 4);
  assert.equal(M.monthsInARow(10, 1), Infinity);
  assert.equal(M.monthsInARow(1, 4), 0);
});

test('priced like', () => {
  assert.equal(M.pricedLike(1e12, 1e9), 0.001);
  assert.equal(M.pricedLike(0, 1e9), null);
});
