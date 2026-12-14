// Fills the methods page with the same constants the app uses, so the two cannot drift.
import { GOLD_OUNCES, GOLD_YEAR, MONEY_USD, MONEY_YEAR, MID_RANK } from './constants.js';
import * as F from './format.js';

const set = (id, text) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};
set('m-gold-oz', `${F.words(GOLD_OUNCES)}`);
set('m-gold-year', String(GOLD_YEAR));
set('m-money', F.money(MONEY_USD, 'usd'));
set('m-money-year', String(MONEY_YEAR));
set('m-mid', F.ordinal(MID_RANK));
