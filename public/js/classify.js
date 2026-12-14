// What did the person type? Pure functions. Nothing here touches the network,
// and anything that looks like a secret is rejected before it can go anywhere.

const B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// Decode base58 to bytes. Returns null on a bad character.
export function base58Decode(str) {
  if (!B58.test(str)) return null;
  let n = 0n;
  for (const ch of str) n = n * 58n + BigInt(ALPHABET.indexOf(ch));
  const bytes = [];
  while (n > 0n) {
    bytes.push(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const ch of str) {
    if (ch === '1') bytes.push(0);
    else break;
  }
  return Uint8Array.from(bytes.reverse());
}

export function isSolanaAddress(str) {
  if (typeof str !== 'string') return false;
  if (str.length < 32 || str.length > 44) return false;
  const bytes = base58Decode(str);
  return !!bytes && bytes.length === 32;
}

const SEED_LENGTHS = new Set([12, 15, 18, 21, 24]);

function looksLikeSeedPhrase(s) {
  const words = s.trim().split(/\s+/);
  if (!SEED_LENGTHS.has(words.length)) return false;
  return words.every((w) => /^[a-z]{3,8}$/.test(w));
}

function looksLikePrivateKey(s) {
  const t = s.trim();
  // Solana keypair file: a JSON array of 64 numbers (or 32 for a bare seed)
  if (/^\[\s*\d{1,3}(\s*,\s*\d{1,3}){31,}\s*\]$/.test(t)) return true;
  // base58 secret key: 64 bytes is 87 or 88 characters
  if (t.length >= 64 && t.length <= 100 && B58.test(t)) return true;
  // 32 byte hex, with or without 0x
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(t)) return true;
  return false;
}

// Returns { kind, value } where kind is one of:
// empty, secret, address, badaddress, evm, toolong, text
export function classifyInput(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return { kind: 'empty', value };
  if (looksLikeSeedPhrase(value)) return { kind: 'secret', reason: 'seed', value: '' };
  if (looksLikePrivateKey(value)) return { kind: 'secret', reason: 'key', value: '' };
  if (/^0x[0-9a-fA-F]{40}$/.test(value)) return { kind: 'evm', value };
  // Coin names are short. Anything with many words is never searched, so a half-typed secret goes nowhere.
  if (value.length > 100 || value.split(/\s+/).length > 6) return { kind: 'toolong', value: '' };
  if (!/\s/.test(value) && value.length >= 32 && value.length <= 44 && B58.test(value)) {
    return isSolanaAddress(value) ? { kind: 'address', value } : { kind: 'badaddress', value };
  }
  return { kind: 'text', value };
}

export const SECRET_MESSAGE =
  'That looks like a seed phrase or a private key. We cleared it and sent nothing anywhere. Never paste one into any website. Paste only a public address, the one you share to receive coins.';
