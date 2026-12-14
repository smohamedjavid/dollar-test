// Fixed estimates used for the two references CoinGecko cannot give us.
// They are rough on purpose and the methods page says so.

// All the gold ever mined, in troy ounces.
// World Gold Council: about 216,000 tonnes above ground at the end of 2024.
// 216,265 tonnes x 32,150.75 troy ounces per tonne = about 6.95 billion ounces.
export const GOLD_OUNCES = 6.95e9;
export const GOLD_YEAR = 2024;

// All the money in the world, in US dollars: "broad money", meaning cash plus
// bank deposits, added up across countries. Published sums land between roughly
// 100 and 120 trillion dollars, so we use 110 trillion.
export const MONEY_USD = 1.1e14;
export const MONEY_YEAR = 2024;

// The gold-backed token we price gold with: one PAX Gold token is one troy ounce.
export const GOLD_TOKEN_ID = 'pax-gold';

// The "mid-size coin" is whatever sits at this rank today.
export const MID_RANK = 100;

export const MAX_TARGET = 1e30;
export const MIN_TARGET = 1e-12;
