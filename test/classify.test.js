import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyInput, isSolanaAddress, base58Decode } from '../public/js/classify.js';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const WALLET = 'So11111111111111111111111111111111111111112';

test('real Solana addresses are recognised', () => {
  assert.equal(isSolanaAddress(MINT), true);
  assert.equal(isSolanaAddress(WALLET), true);
  assert.equal(classifyInput(MINT).kind, 'address');
  assert.equal(classifyInput(`  ${WALLET}  `).kind, 'address');
});

test('base58 decode length for an address is 32 bytes', () => {
  assert.equal(base58Decode(MINT).length, 32);
  assert.equal(base58Decode('0OIl'), null);
});

test('looks like an address but is not', () => {
  assert.equal(classifyInput('1'.repeat(40)).kind, 'badaddress');
  assert.equal(classifyInput('abcdefghijkmnopqrstuvwxyzabcdefghijk').kind, 'badaddress');
});

test('names are text', () => {
  assert.equal(classifyInput('bonk').kind, 'text');
  assert.equal(classifyInput('Shiba Inu').kind, 'text');
  assert.equal(classifyInput('   ').kind, 'empty');
  assert.equal(classifyInput(undefined).kind, 'empty');
});

test('seed phrases are rejected and cleared', () => {
  const seed12 = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
  const r = classifyInput(seed12);
  assert.equal(r.kind, 'secret');
  assert.equal(r.reason, 'seed');
  assert.equal(r.value, '');
  const seed24 = Array(24).fill('abandon').join(' ');
  assert.equal(classifyInput(seed24).kind, 'secret');
});

test('eleven ordinary words are not a seed phrase, and are never searched', () => {
  assert.equal(classifyInput('one two three four five six seven eight nine ten eleven').kind, 'toolong');
  assert.equal(classifyInput('legal winner thank year wave').kind, 'text');
});

test('private keys are rejected', () => {
  const b58key = '5'.repeat(88);
  assert.equal(classifyInput(b58key).kind, 'secret');
  const arr = '[' + Array.from({ length: 64 }, (_, i) => i * 3).join(',') + ']';
  assert.equal(classifyInput(arr).kind, 'secret');
  assert.equal(classifyInput('0x' + 'ab'.repeat(32)).kind, 'secret');
  assert.equal(classifyInput('ab'.repeat(32)).kind, 'secret');
});

test('ethereum style addresses are named as such', () => {
  assert.equal(classifyInput('0x' + 'ab'.repeat(20)).kind, 'evm');
});

test('very long input is refused', () => {
  assert.equal(classifyInput('x '.repeat(80)).kind, 'toolong');
});
