import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/js/format.js';

F.setLocale('en-US');

test('prices keep three significant digits, never scientific', () => {
  assert.equal(F.price(0.00000185), '$0.00000185');
  assert.equal(F.price(0.0000000123), '$0.0000000123');
  assert.equal(F.price(0.5), '$0.50');
  assert.equal(F.price(0.0185), '$0.0185');
  assert.equal(F.price(1), '$1.00');
  assert.equal(F.price(1234.5), '$1,235');
  assert.equal(F.price(12.5), '$12.50');
  assert.equal(F.price(4306117), '$4,306,117');
  assert.ok(!/e/i.test(F.price(1e-15)));
});

test('words turns big numbers into words', () => {
  assert.equal(F.words(4.2e12), '4.2 trillion');
  assert.equal(F.words(62e9), '62 billion');
  assert.equal(F.words(1.74e12), '1.74 trillion');
  assert.equal(F.words(163016362), '163 million');
  assert.equal(F.words(12500), '12,500');
  assert.equal(F.words(23.27), '23.3');
  assert.equal(F.words(123.4), '123');
  assert.equal(F.words(5), '5');
  assert.equal(F.words(1e15), '1 quadrillion');
  assert.equal(F.words(999.7e6), '1 billion');
  assert.equal(F.words(5e45), 'a number with 46 digits');
});

test('money uses the right symbol and words', () => {
  assert.equal(F.money(8.8e13, 'usd'), '$88 trillion');
  assert.equal(F.money(4.1e8, 'inr'), '₹410 million');
  assert.equal(F.money(500, 'gbp'), '£500.00');
  assert.equal(F.money(Infinity, 'usd').includes('anyone'), true);
});

test('target reads naturally', () => {
  assert.equal(F.target(1), '$1');
  assert.equal(F.target(100, 'inr'), '₹100');
  assert.equal(F.target(0.0001), '$0.0001');
  assert.equal(F.target(2500), '$2,500');
  assert.equal(F.target(1e6), '$1 million');
});

test('times', () => {
  assert.equal(F.times(540000), '540,000 times');
  assert.equal(F.times(3.24), '3.2 times');
  assert.equal(F.times(1.9e6), '1.9 million times');
  assert.equal(F.times(1.01), 'about 1 time');
});

test('percent keeps the nines visible', () => {
  assert.equal(F.percent(99.99981), '99.99981%');
  assert.equal(F.percent(50), '50%');
  assert.equal(F.percent(12.345), '12.3%');
  assert.equal(F.percent(0.001), 'less than 0.01%');
  assert.notEqual(F.percent(99.9999999), '100%');
  assert.equal(F.percent(100 - 1e-15), 'more than 99.999999%');
});

test('duration in plain words', () => {
  assert.equal(F.duration(0.4), 'less than a month');
  assert.equal(F.duration(1), '1 month');
  assert.equal(F.duration(7.2), '8 months');
  assert.equal(F.duration(151.2), '12.6 years');
  assert.equal(F.duration(12 * 2.5e6), '2.5 million years');
  assert.match(F.duration(12 * 1e11), /universe/);
  assert.match(F.duration(Infinity), /longer than anyone/);
});

test('plainNumber and urlNumber never use exponents', () => {
  assert.equal(F.plainNumber(0.0000001854), '0.000000185');
  assert.equal(F.plainNumber(1e21), '1000000000000000000000');
  assert.equal(F.urlNumber(1), '1');
  assert.equal(F.urlNumber(0.00000001), '0.00000001');
});

test('parseAmount reads common styles', () => {
  assert.equal(F.parseAmount('1'), 1);
  assert.equal(F.parseAmount('100'), 100);
  assert.equal(F.parseAmount('₹100'), 100);
  assert.equal(F.parseAmount('$0.0001'), 0.0001);
  assert.equal(F.parseAmount('1,000'), 1000);
  assert.equal(F.parseAmount('1,000.5'), 1000.5);
  assert.equal(F.parseAmount('1.000,5'), 1000.5);
  assert.equal(F.parseAmount('1,000,000'), 1e6);
  assert.equal(F.parseAmount('0,5'), 0.5);
  assert.equal(F.parseAmount('1e3'), 1000);
  assert.ok(Number.isNaN(F.parseAmount('')));
  assert.ok(Number.isNaN(F.parseAmount('abc')));
  assert.ok(Number.isNaN(F.parseAmount('1.2.3x4')));
});

test('locale changes separators', () => {
  F.setLocale('de-DE');
  assert.equal(F.parseAmount('1.000'), 1000);
  assert.equal(F.parseAmount('1,5'), 1.5);
  assert.equal(F.groupInt(1234567), '1.234.567');
  F.setLocale('en-US');
});

test('every currency has a symbol', () => {
  assert.equal(F.CURRENCIES.length, 10);
  for (const c of F.CURRENCIES) assert.ok(c.symbol && c.code.length === 3);
});

test('ordinals', () => {
  assert.equal(F.ordinal(1), '1st');
  assert.equal(F.ordinal(2), '2nd');
  assert.equal(F.ordinal(11), '11th');
  assert.equal(F.ordinal(22), '22nd');
  assert.equal(F.ordinal(159), '159th');
  assert.equal(F.ordinal(1003), '1,003rd');
});

test('download file names keep only safe characters', () => {
  assert.equal(F.fileSlug('bonk'), 'bonk');
  assert.equal(F.fileSlug('../../Evil<img>.exe\r\n'), 'evilimgexe');
  assert.equal(F.fileSlug('💀'), 'coin');
  assert.equal(F.fileSlug(undefined), 'coin');
  assert.equal(F.fileSlug('x'.repeat(200)).length, 60);
});
