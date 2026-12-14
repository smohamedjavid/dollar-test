// Number formatting. No scientific notation anywhere, tiny prices keep their
// significant digits, big numbers become words.

export const CURRENCIES = [
  { code: 'usd', symbol: '$', name: 'US dollar', unit: 'dollar' },
  { code: 'inr', symbol: '₹', name: 'Indian rupee', unit: 'rupee' },
  { code: 'ngn', symbol: '₦', name: 'Nigerian naira', unit: 'naira' },
  { code: 'eur', symbol: '€', name: 'Euro', unit: 'euro' },
  { code: 'gbp', symbol: '£', name: 'British pound', unit: 'pound' },
  { code: 'brl', symbol: 'R$', name: 'Brazilian real', unit: 'real' },
  { code: 'idr', symbol: 'Rp', name: 'Indonesian rupiah', unit: 'rupiah' },
  { code: 'php', symbol: '₱', name: 'Philippine peso', unit: 'peso' },
  { code: 'try', symbol: '₺', name: 'Turkish lira', unit: 'lira' },
  { code: 'vnd', symbol: '₫', name: 'Vietnamese dong', unit: 'dong' },
];

export function currencyInfo(code) {
  return CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
}

let locale = 'en-US';

export function setLocale(l) {
  try {
    new Intl.NumberFormat(l);
    locale = l;
  } catch {
    locale = 'en-US';
  }
}

export function getLocale() {
  return locale;
}

const nf = new Map();
function fmt(opts) {
  const key = locale + JSON.stringify(opts);
  let f = nf.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, opts);
    nf.set(key, f);
  }
  return f;
}

export function decimalSeparator() {
  const part = fmt({}).formatToParts(1.1).find((p) => p.type === 'decimal');
  return part ? part.value : '.';
}

// Whole number with grouping, e.g. 87,994,253,395,615
export function groupInt(n) {
  if (!Number.isFinite(n)) return 'a number too big to write';
  return fmt({ maximumFractionDigits: 0, useGrouping: true }).format(Math.round(n));
}

// A plain decimal with up to `sig` significant digits and no grouping.
// Used to fill number fields and URLs. Never scientific.
export function plainNumber(n, sig = 3) {
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '0';
  return fmt({
    useGrouping: false,
    maximumSignificantDigits: sig,
    maximumFractionDigits: 20,
  }).format(n);
}

// Plain decimal for URLs: always "." as the separator, never scientific.
export function urlNumber(n, sig = 6) {
  if (!Number.isFinite(n)) return '';
  const f = new Intl.NumberFormat('en-US', {
    useGrouping: false,
    maximumSignificantDigits: sig,
    maximumFractionDigits: 20,
  });
  return f.format(n);
}

// Decimals needed to show three significant digits of a value below 1.
function decimalsForSmall(abs) {
  const lead = Math.ceil(-Math.log10(abs));
  return Math.min(20, Math.max(2, lead + 2));
}

// Price-like number without a currency symbol.
export function formatPlainPrice(p) {
  if (!Number.isFinite(p)) return 'unknown';
  if (p === 0) return '0';
  const abs = Math.abs(p);
  let min = 0;
  let max = 0;
  if (abs >= 1000) {
    max = 0;
  } else if (abs >= 1) {
    min = 2;
    max = 2;
  } else {
    max = decimalsForSmall(abs);
    min = 2;
  }
  return fmt({ minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: true }).format(p);
}

const NAMES = [
  'million',
  'billion',
  'trillion',
  'quadrillion',
  'quintillion',
  'sextillion',
  'septillion',
  'octillion',
  'nonillion',
  'decillion',
];

function sig3(m) {
  const d = m < 10 ? 2 : m < 100 ? 1 : 0;
  return fmt({ maximumFractionDigits: d, minimumFractionDigits: 0 }).format(m);
}

// Words for big numbers: 4.2 trillion. Small numbers stay as digits.
export function words(n) {
  if (!Number.isFinite(n)) return 'more than anyone can count';
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a === 0) return '0';
  if (a < 1) return sign + formatPlainPrice(a).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (a < 1000) return sign + sig3(a);
  if (a < 1e6) return sign + groupInt(a);
  let i = Math.floor(Math.log10(a) / 3) - 2;
  if (i >= NAMES.length) {
    const digits = Math.floor(Math.log10(a)) + 1;
    return `${sign}a number with ${digits} digits`;
  }
  let m = a / Math.pow(10, 3 * (i + 2));
  if (m >= 999.5 && i + 1 < NAMES.length) {
    i += 1;
    m = a / Math.pow(10, 3 * (i + 2));
  }
  return `${sign}${sig3(m)} ${NAMES[i]}`;
}

export function money(n, code = 'usd') {
  const { symbol } = currencyInfo(code);
  if (Math.abs(n) < 1000) return symbol + formatPlainPrice(n);
  const w = words(n);
  return /^(a number|more than)/.test(w) ? w : symbol + w;
}

// Price with enough digits to read, e.g. $0.00000185
export function price(n, code = 'usd') {
  const { symbol } = currencyInfo(code);
  if (!Number.isFinite(n)) return 'unknown';
  return symbol + formatPlainPrice(n);
}

// A target typed or picked by a person: $1, $100, $0.0001, $1 million
export function target(n, code = 'usd') {
  const { symbol } = currencyInfo(code);
  if (n >= 1e6) return symbol + words(n);
  if (n >= 1000) return symbol + groupInt(n);
  return symbol + formatPlainPrice(n).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

// "540 times", "1.9 million times", "3.2 times"
export function times(x) {
  if (!Number.isFinite(x)) return 'more times than anyone can count';
  if (x < 1.05) return 'about 1 time';
  if (x < 10) return `${fmt({ maximumFractionDigits: 1 }).format(x)} times`;
  return `${words(x)} times`;
}

export function percent(p) {
  if (!Number.isFinite(p)) return '';
  if (p <= 0) return '0%';
  if (p < 0.01) return 'less than 0.01%';
  if (p >= 99.9999995) return 'more than 99.999999%';
  if (p >= 99) {
    const rest = 100 - p;
    const decimals = Math.min(6, Math.max(2, Math.ceil(-Math.log10(rest)) + 1));
    return fmt({ minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(p) + '%';
  }
  const d = p < 10 ? 2 : p < 100 ? 1 : 0;
  return fmt({ maximumFractionDigits: d }).format(p) + '%';
}

// How long, in plain words. Input is a number of months.
export function duration(months) {
  if (!Number.isFinite(months)) return 'longer than anyone can count';
  if (months <= 0) return 'no time at all';
  if (months < 1) return 'less than a month';
  const years = months / 12;
  if (years > 13.8e9) return `longer than the universe has existed (13.8 billion years)`;
  if (months < 24) {
    const m = Math.ceil(months - 1e-9);
    return m === 1 ? '1 month' : `${m} months`;
  }
  if (years < 100) return `${fmt({ maximumFractionDigits: 1 }).format(years)} years`;
  return `${words(Math.round(years))} years`;
}

export function date(ts) {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

// A number as typed by a person, in any common style, to a number.
// Accepts "1,000.5", "1.000,5", "$1", "1e3". Returns NaN when it cannot.
export function parseAmount(input) {
  if (typeof input !== 'string') return Number.NaN;
  let s = input.trim().replace(/[\s'_  ]/g, '');
  s = s.replace(/^[^\d.,+-]+/, '').replace(/[^\d.,eE+-]+$/, '');
  if (!s) return Number.NaN;
  if (/[eE]/.test(s)) {
    if (!/^[+-]?\d*[.,]?\d+[eE][+-]?\d+$/.test(s)) return Number.NaN;
    return Number(s.replace(',', '.'));
  }
  const dec = decimalSeparator();
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    const decimalChar = lastDot > lastComma ? '.' : ',';
    const groupChar = decimalChar === '.' ? ',' : '.';
    s = s.split(groupChar).join('').replace(decimalChar, '.');
  } else if (hasDot || hasComma) {
    const ch = hasDot ? '.' : ',';
    const count = s.split(ch).length - 1;
    if (count > 1) {
      s = s.split(ch).join('');
    } else if (ch === dec) {
      s = s.replace(ch, '.');
    } else if (/^\d{1,3}[.,]\d{3}$/.test(s) && !/^0[.,]/.test(s)) {
      s = s.replace(ch, '');
    } else {
      s = s.replace(ch, '.');
    }
  }
  if (!/^[+-]?\d*\.?\d+$|^[+-]?\d+\.$/.test(s)) return Number.NaN;
  return Number(s);
}

// 1st, 2nd, 3rd, 159th
export function ordinal(n) {
  const i = Math.round(n);
  const mod100 = i % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${groupInt(i)}th`;
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[i % 10] || 'th';
  return `${groupInt(i)}${suffix}`;
}

// A safe piece of a download file name: lower-case letters, digits and dashes only.
export function fileSlug(s, fallback = 'coin') {
  const out = String(s ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 60);
  return out || fallback;
}
