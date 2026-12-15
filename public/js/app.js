// Dollar Test: the page. One state object lives in the address bar; everything
// on the sheet is drawn from it.
import { h, fig, replaceKids, clear, restart, morph, reduceMotion } from './dom.js';
import * as F from './format.js';
import { api, loadRefs, describeError } from './api.js';
import { coinFromDetail, coinFromOnchain, coinFromMarketRow } from './model.js';
import { defaultTarget, evaluate } from './verdict.js';
import { burnShare, oneInEvery, coinsLeft, monthsAtGrowth, yearlyMultiple, bestWindow, monthsInARow, pricedLike } from './mathx.js';
import { parseState, serializeState } from './urlstate.js';
import { classifyInput, SECRET_MESSAGE, isSolanaAddress } from './classify.js';
import { createCombobox } from './combobox.js';
import { renderLadder } from './ladder.js';
import { createOdometer } from './odo.js';
import { drawCard, canvasToBlob } from './share.js';
import { checkWallet, sortRows, rowSummary } from './wallet.js';
import { MAX_TARGET, MIN_TARGET } from './constants.js';

const $ = (id) => document.getElementById(id);

const S = parseState(location.search);
const M = { coin: null, refs: null, ev: null, best: null, chartState: 'idle', like: null, likeState: 'idle' };
let seq = 0;
let dom = { lo: 0, hi: 6 };
let urlTimer = 0;
let cardTimer = 0;
let lastTier = null;
let lastCoinKey = null;
const wallet = { address: null, data: null, order: 'near', busy: false };

// ---------- small helpers ----------

const target = () => (S.target != null ? S.target : M.coin ? defaultTarget(M.coin.price) : 1);
const basisCap = () => (S.basis === 'all' ? M.coin.price * M.coin.future : M.coin.cap);
const basisSupply = () => (S.basis === 'all' ? M.coin.future : M.coin.supply);
const symbol = () => F.currencyInfo(S.cur).symbol;

function setState(name) {
  document.body.dataset.state = name;
  $('answer').setAttribute('aria-busy', name === 'loading' ? 'true' : 'false');
}

function setBusy(on) {
  if (on) document.body.dataset.busy = 'true';
  else delete document.body.dataset.busy;
}

function pushUrl(replace = false) {
  const next = location.pathname + serializeState(S);
  if (next === location.pathname + location.search) return;
  try {
    history[replace ? 'replaceState' : 'pushState'](null, '', next);
  } catch {
    /* some browsers limit how often this can run; the page still works */
  }
}

function scheduleUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => pushUrl(true), 300);
}

function say(el, text, bad = false) {
  el.textContent = text || '';
  el.classList.toggle('bad', !!bad);
}

// ---------- the example tag ----------

// Before a coin is picked the tag shows a worked example, from live numbers, for a coin most people
// have heard of. It is the same tag, printed the same way, so the first screen already answers the question.
const EXAMPLE_COIN = 'bonk';
let example = null;

async function loadExample() {
  const cur = S.cur;
  if (example && example.cur === cur) return;
  try {
    const [refs, raw] = await Promise.all([loadRefs(cur), api.coin(EXAMPLE_COIN)]);
    const coin = coinFromDetail(raw, cur);
    const ev = evaluate({ coin, target: 1, refs, cur });
    if (S.coin || S.cur !== cur || ev.already) return;
    example = { cur };
    document.body.dataset.state = 'empty';
    document.body.dataset.demo = 'on';
    renderTag({ coin, ev, refs, cur, now: coin.cap, tgt: F.target(1, cur), print: true, demo: true });
  } catch {
    /* the tag stays blank until a coin is picked */
  }
}

// ---------- loading a coin ----------

// A wrapped coin is a copy used inside apps. Its own size is only the wrapped part, so an address test uses the real coin.
const UNWRAP = { 'wrapped-solana': 'solana' };

async function loadCoinFor(key, cur, refsPromise) {
  if (isSolanaAddress(key)) {
    const [raw, refs] = await Promise.all([api.token(key), refsPromise]);
    const id = raw && raw.data && raw.data.attributes && raw.data.attributes.coingecko_coin_id;
    if (id) {
      try {
        const c = coinFromDetail(await api.coin(UNWRAP[id] || id), cur);
        c.address = key;
        if (UNWRAP[id]) {
          c.notes.unshift(`That address is the wrapped form of ${c.name}, the one apps on Solana use. This is the test for ${c.name} itself.`);
        }
        return c;
      } catch {
        /* fall back to the onchain figures below */
      }
    }
    if (!refs.usdRate) {
      const e = new Error('We could not get the exchange rate for that currency just now. Try US dollars, or try again.');
      e.code = 'no_rate';
      throw e;
    }
    return coinFromOnchain(raw, refs.usdRate);
  }
  const c = coinFromDetail(await api.coin(key), cur);
  if (UNWRAP[key]) c.notes.unshift('This counts only the wrapped coins, a small part of the whole. Search for Solana to test all of it.');
  return c;
}

async function load({ animate = true } = {}) {
  const my = ++seq;
  syncCurrencyUI();
  if (!S.coin) {
    M.coin = null;
    setBusy(false);
    setState('empty');
    document.title = 'Dollar Test';
    $('h-coin').textContent = 'it';
    loadExample();
    return;
  }
  const first = document.body.dataset.state !== 'ready';
  delete document.body.dataset.demo;
  if (first) setState('loading');
  else setBusy(true);
  try {
    const refsPromise = loadRefs(S.cur);
    const [refs, coin] = await Promise.all([refsPromise, loadCoinFor(S.coin, S.cur, refsPromise)]);
    if (my !== seq) return;
    M.refs = refs;
    M.coin = coin;
    M.best = null;
    M.chartState = 'idle';
    M.like = null;
    M.likeState = S.like ? 'loading' : 'idle';
    const newCoin = lastCoinKey !== coin.key + S.cur;
    lastCoinKey = coin.key + S.cur;
    fitDomainForCoin();
    // The chart and the comparison start loading before the page is redrawn, and they read the answer.
    M.ev = evaluate({ coin, target: target(), refs, cur: S.cur, cap: basisCap() });
    morph(() => {
      setBusy(false);
      setState('ready');
      $('coin-input').value = coin.name;
      renderAll({ animate: animate || newCoin, thump: true });
      $('live').textContent = `${coin.name}. ${M.ev.stamp}. ${M.ev.sentence}`;
    });
    loadChart(coin);
    loadLike();
  } catch (err) {
    if (my !== seq) return;
    setBusy(false);
    showProblem(err);
  }
}

function showProblem(err) {
  const what = isSolanaAddress(S.coin || '') ? 'that address' : `“${S.coin}”`;
  const d = describeError(err, what);
  $('problem-title').textContent = d.title;
  $('problem-body').textContent = d.body;
  if (err && err.code === 'no_rate') $('problem-body').textContent = err.message;
  M.coin = M.coin && document.body.dataset.state === 'ready' ? M.coin : null;
  $('live').textContent = `${d.title}. ${d.body}`;
  setState('error');
}

async function loadChart(coin) {
  M.chartState = 'loading';
  renderBest();
  if (!coin.id) {
    M.chartState = 'none';
    return renderBest();
  }
  try {
    const d = await api.chart(coin.id);
    if (M.coin !== coin) return;
    M.best = bestWindow(d.prices, 30);
    M.limited = !!d._limited;
    M.chartState = M.best ? 'ready' : 'short';
  } catch {
    if (M.coin !== coin) return;
    M.chartState = 'error';
  }
  renderBest();
}

async function loadLike() {
  if (!S.like || !M.coin) {
    M.likeState = 'idle';
    return renderLike();
  }
  const coin = M.coin;
  const id = S.like;
  M.likeState = 'loading';
  renderLike();
  try {
    const rows = await api.markets({ cur: S.cur, ids: id });
    if (M.coin !== coin || S.like !== id) return;
    const b = Array.isArray(rows) && rows[0] ? coinFromMarketRow(rows[0]) : null;
    if (!b) {
      M.likeState = 'nodata';
    } else {
      M.like = b;
      M.likeState = 'ready';
      if (document.activeElement !== $('like-input')) $('like-input').value = b.name;
    }
  } catch (err) {
    if (M.coin !== coin || S.like !== id) return;
    M.likeState = 'error';
    M.likeError = describeError(err).body;
  }
  renderLike();
}

// ---------- the price slider and its number field ----------

function fitDomainForCoin() {
  const coin = M.coin;
  dom.lo = Math.floor(Math.log10(coin.price));
  const t = target();
  dom.hi = Math.max(dom.lo + 6, Math.ceil(Math.log10(t)) + 3);
  fitDomain(t);
}

function fitDomain(t) {
  const e = Math.log10(t);
  if (e < dom.lo) dom.lo = Math.floor(e);
  if (e > dom.hi - 0.15) dom.hi = Math.ceil(e) + 2;
}

function sliderToTarget(v) {
  let e = dom.lo + (v / 1000) * (dom.hi - dom.lo);
  const near = Math.round(e);
  if (Math.abs(e - near) < 0.02) e = near;
  const t = Math.pow(10, e);
  return e === near ? t : Number(t.toPrecision(3));
}

function targetToSlider(t) {
  return Math.round(((Math.log10(t) - dom.lo) / (dom.hi - dom.lo)) * 1000);
}

function syncCurrencyUI() {
  const info = F.currencyInfo(S.cur);
  $('cur-select').value = S.cur;
  $('target-sym').textContent = info.symbol;
  $('target-input').classList.toggle('long', info.symbol.length > 1);
  const t = M.coin ? target() : 1;
  $('h-target').textContent = F.target(t, S.cur);
  if (example && example.cur !== S.cur) {
    example = null;
    delete document.body.dataset.demo;
  }
}

function syncTargetUI({ keepField = false, keepSlider = false } = {}) {
  if (!M.coin) return;
  const t = target();
  const def = defaultTarget(M.coin.price);
  if (!keepField) $('target-input').value = F.plainNumber(t, 3);
  if (!keepSlider) {
    $('target-range').value = String(Math.max(0, Math.min(1000, targetToSlider(t))));
  }
  $('target-reset').textContent = `Back to ${F.target(def, S.cur)}`;
  $('target-reset').hidden = S.target == null || S.target === def;
  $('range-lo').textContent = F.target(Math.pow(10, dom.lo), S.cur);
  $('range-hi').textContent = F.target(Math.pow(10, dom.hi), S.cur);
  $('h-target').textContent = F.target(t, S.cur);
  $('target-range').setAttribute('aria-valuetext', F.target(t, S.cur));
}

// ---------- drawing the answer ----------

function renderAll({ animate = false, thump = false } = {}) {
  const coin = M.coin;
  M.ev = evaluate({ coin, target: target(), refs: M.refs, cur: S.cur, cap: basisCap() });
  syncCurrencyUI();
  syncTargetUI();
  renderNote(thump);
  renderLadderView(animate);
  renderUnreleased();
  renderBurn();
  renderTime();
  renderBest();
  renderLike();
  $('like-input').placeholder = 'Bitcoin, Solana, Dogecoin';
  document.title = `Can ${coin.name} reach ${F.target(target(), S.cur)}? Dollar Test`;
  scheduleCard();
}

// A lighter pass used while the slider moves: same page, no orchestration.
function update() {
  const coin = M.coin;
  if (!coin) return;
  M.ev = evaluate({ coin, target: target(), refs: M.refs, cur: S.cur, cap: basisCap() });
  renderNote(false);
  renderLadderView(false);
  renderBurn();
  renderTime();
  renderBest();
  renderUnreleased();
  document.title = `Can ${coin.name} reach ${F.target(target(), S.cur)}? Dollar Test`;
  scheduleCard();
}

const odometer = createOdometer($('odo'));
let printTimer = 0;

function renderNote(thump) {
  const { coin, ev, refs } = M;
  renderTag({ coin, ev, refs, cur: S.cur, now: basisCap(), tgt: F.target(target(), S.cur), print: thump, demo: false });
}

// The comparison lines on the tag: the coin today, the size it just passed (or the coin nearest in size),
// and the coin at the target price.
function compareRows({ coin, ev, cur, now, tgt }) {
  if (ev.already) return [];
  const rows = [{ label: `${coin.name} today`, value: F.money(now, cur) }];
  if (ev.ref) rows.push({ label: shortLabel(ev.ref.key, ev.ref) + (ev.ref.estimate ? ' (estimate)' : ''), value: F.money(ev.ref.value, cur) });
  else if (ev.near) rows.push({ label: `${ev.near.name} today`, value: F.money(ev.near.cap, cur) });
  rows.push({ label: `${coin.name} at ${tgt}`, value: F.money(ev.size, cur), target: true });
  return rows;
}

function renderCompare(rows, print) {
  const ul = $('cmp');
  const same = ul.children.length === rows.length;
  if (same && !print) {
    rows.forEach((r, i) => {
      const li = ul.children[i];
      li.firstChild.textContent = r.label;
      li.lastChild.textContent = r.value;
    });
    return;
  }
  clear(ul);
  rows.forEach((r, i) => {
    const li = h('li', { class: r.target ? 'is-target' : '' }, h('span', { class: 'cmp-l' }, r.label), h('span', { class: 'cmp-v' }, r.value));
    li.style.setProperty('--i', String(i));
    ul.append(li);
  });
}

function renderTag({ coin, ev, refs, cur, now, tgt, print = false, demo = false }) {
  const calm = reduceMotion();
  $('note').classList.toggle('is-demo', demo);
  $('h-coin').textContent = demo ? 'it' : coin.name;
  $('coin-name').textContent = coin.symbol && coin.symbol.toLowerCase() !== coin.name.toLowerCase() ? `${coin.name} (${coin.symbol})` : coin.name;
  const rank = coin.rank ? `Ranked ${F.ordinal(coin.rank)} by size. ` : coin.source === 'onchain' ? 'Not on CoinGecko’s coin list. ' : '';
  $('coin-meta').textContent = `${rank}One coin costs ${F.price(coin.price, cur)}. All of it together is worth ${F.money(coin.cap, cur)}${coin.capKind === 'fdv' ? ' (counting every coin that exists)' : ''}.`;

  const img = $('coin-img');
  if (coin.image && /^https:\/\//.test(coin.image)) {
    if (img.getAttribute('src') !== coin.image) img.src = coin.image;
    $('portrait').hidden = false;
  } else {
    img.removeAttribute('src');
    $('portrait').hidden = true;
  }

  const money = F.money(ev.size, cur);
  $('numeral-label').textContent = ev.already ? 'All of it together is worth' : `At ${tgt}, all of it together would be worth`;
  $('numeral-text').textContent = money;
  odometer(money, { animate: print && !calm });
  $('numeral-sub').textContent = ev.already
    ? `One coin costs ${F.price(coin.price, cur)} today, which is above ${tgt}.`
    : `That is ${F.times(ev.multiple)} bigger than it is today.`;
  $('verdict').textContent = ev.sentence;
  const notes = demo ? [] : [...coin.notes];
  if (!demo && S.basis === 'all') notes.push('This counts every coin that will exist, not only the ones in circulation.');
  $('caveat').textContent = notes.join(' ');
  renderCompare(compareRows({ coin, ev, cur, now, tgt }), print);

  const stamp = $('stamp');
  stamp.textContent = ev.stamp;
  stamp.setAttribute('aria-label', `Verdict: ${ev.stamp}`);
  const tag = $('note');
  clearTimeout(printTimer);
  if (print && !calm) {
    tag.classList.remove('print', 'printed');
    void tag.offsetWidth;
    tag.classList.add('print');
    printTimer = setTimeout(() => tag.classList.replace('print', 'printed'), 3200);
  } else if (!tag.classList.contains('print')) {
    tag.classList.add('printed');
    if (lastTier != null && lastTier !== ev.tier && !calm && !demo) restart(stamp, 'tap');
  }
  lastTier = ev.tier;
}

function shortLabel(key, ref) {
  return (
    {
      mid: 'A mid-size coin',
      crypto: 'All crypto together',
      gold: 'All the gold ever mined',
      money: 'All the money in the world',
    }[key] || ref.label
  );
}

function renderLadderView(animate) {
  const { coin, refs } = M;
  const cur = S.cur;
  const t = target();
  const now = basisCap();
  const atTarget = (now * t) / coin.price;
  const tgt = F.target(t, cur);
  const items = [
    { key: 'now', kind: 'now', label: `${coin.name} today`, value: now },
    { key: 'target', kind: 'target', label: `${coin.name} at ${tgt}`, value: atTarget },
  ];
  for (const key of ['mid', 'solana', 'ethereum', 'bitcoin', 'crypto', 'gold', 'money']) {
    const r = refs.items[key];
    if (r) items.push({ key, kind: 'ref', label: r.label, short: shortLabel(key, r), value: r.value });
  }
  renderLadder({ rowsEl: $('rows'), gridEl: $('grid'), axisEl: $('axis'), items, cur, animate });
  const missing = refs.problems;
  say($('ladder-note'), missing.length ? `We could not load some comparisons (${missing.join(', ')}). Reload the page to try again.` : '', missing.length > 0);
}

function renderUnreleased() {
  const { coin, refs } = M;
  const cur = S.cur;
  const out = $('unreleased-out');
  const kids = [];
  const more = coin.future > coin.supply * 1.0005;
  if (coin.circKnown === false) {
    kids.push(h('p', { class: 'lead' }, 'We do not know how many of its ', fig(F.words(coin.future)), ' coins are in circulation.'));
    kids.push(h('p', { class: 'small' }, 'This token has no listed market size, so the test above already counts every coin that exists. If many of them are locked or held back, the size that people actually trade is smaller.'));
  } else if (!more) {
    kids.push(h('p', { class: 'lead' }, 'All ', fig(F.words(coin.supply)), ' coins are already out.'));
    kids.push(
      h(
        'p',
        { class: 'small' },
        coin.futureKind === 'max'
          ? 'That is the most there will ever be, so the test above already counts every coin.'
          : coin.futureKind === 'total'
            ? 'CoinGecko lists no maximum, so more could still be made. We cannot tell from the data.'
            : 'CoinGecko does not say whether more will be made.',
      ),
    );
  } else {
    const share = (coin.supply / coin.future) * 100;
    kids.push(
      h(
        'p',
        { class: 'lead' },
        fig(F.words(coin.supply)),
        ' coins are out today. ',
        coin.futureKind === 'max' ? ['The most there will ever be is ', fig(F.words(coin.future)), '.'] : ['In total ', fig(F.words(coin.future)), ' exist, and some are not out yet.'],
        ` So ${F.percent(share)} of them are out.`,
      ),
    );
    const gauge = h('div', { class: 'gauge', role: 'img', 'aria-label': `${F.percent(share)} of the coins are out` }, h('span', { class: 'gauge-fill' }), h('span', { class: 'gauge-rest' }));
    gauge.style.setProperty('--share', String(Math.max(0.002, Math.min(1, share / 100))));
    kids.push(gauge);
    kids.push(h('div', { class: 'row-gap' }, h('span', {}, 'Out today'), h('span', {}, 'Not out yet')));
    const all = evaluate({ coin, target: target(), refs, cur, cap: coin.price * coin.future });
    kids.push(h('p', { class: 'lead' }, h('strong', {}, 'Counting all of them: '), all.stamp, '. ', all.sentence));
    kids.push(
      h(
        'p',
        { class: 'small' },
        'Why this matters: a coin’s size is its price times the number of coins. If more coins are still to come, the finished coin is bigger than it looks today, so reaching your price takes an even bigger whole coin.',
      ),
    );
    kids.push(
      h(
        'p',
        {},
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: () => {
              S.basis = S.basis === 'all' ? 'circ' : 'all';
              pushUrl(false);
              update();
            },
          },
          S.basis === 'all' ? 'Count only the coins out today' : 'Use this count for the whole page',
        ),
      ),
    );
  }
  replaceKids(out, ...kids);
}

function renderBurn() {
  const { coin, ev } = M;
  if (!coin || !ev) return;
  const cur = S.cur;
  const t = target();
  const tgt = F.target(t, cur);
  const out = $('burn-out');
  if (ev.already) {
    return replaceKids(out, h('p', { class: 'lead' }, `${coin.name} already costs ${F.price(coin.price, cur)}, which is above ${tgt}. Nothing would need to be burned.`));
  }
  const share = burnShare(coin.price, t);
  const supply = basisSupply();
  const left = coinsLeft(supply, coin.price, t);
  replaceKids(
    out,
    h('p', { class: 'lead' }, `To make one ${coin.name} cost ${tgt} while the whole coin stays the same size, `, fig(F.percent(share * 100)), ' of all the coins would have to be destroyed.'),
    h(
      'p',
      {},
      `Out of every ${F.words(oneInEvery(coin.price, t))} coins, 1 would be left. `,
      left < 1 ? `That is less than one whole coin, out of ${F.words(supply)} today.` : `That is ${F.words(left)} coins instead of ${F.words(supply)}.`,
    ),
    h('p', { class: 'small' }, 'This only works if the whole coin keeps its value while the coins disappear. Nobody can promise that.'),
  );
}

function renderTime() {
  const { coin, ev } = M;
  if (!coin || !ev) return;
  const t = target();
  const tgt = F.target(t, S.cur);
  const out = $('time-out');
  const g = S.growth;
  $('growth-input').value = document.activeElement === $('growth-input') ? $('growth-input').value : F.plainNumber(g, 4);
  if (ev.already) {
    return replaceKids(out, h('p', { class: 'lead' }, `${coin.name} is already at ${tgt} or above. No waiting needed.`));
  }
  const months = monthsAtGrowth(ev.multiple, g);
  replaceKids(
    out,
    h('p', { class: 'lead' }, `Growing ${F.plainNumber(g, 4)}% a month, it takes `, fig(F.duration(months)), ` to reach ${tgt}.`),
    h('p', { class: 'small' }, `${F.plainNumber(g, 4)}% a month adds up to ${F.times(yearlyMultiple(g))} every year, with no bad month along the way.`),
  );
}

function renderBest() {
  const out = $('best-out');
  if (!M.coin || !M.ev) return;
  const { ev } = M;
  const tgt = F.target(target(), S.cur);
  if (M.chartState === 'idle' || M.chartState === 'loading') {
    return replaceKids(out, h('p', { class: 'small' }, 'Looking up its price history…'));
  }
  if (M.chartState === 'none') {
    return replaceKids(out, h('p', { class: 'small' }, 'This token is not on CoinGecko’s coin list, so there is no price history to find its best month in. Everything else on this page still works.'));
  }
  if (M.chartState === 'error') {
    return replaceKids(out, h('p', { class: 'small' }, 'We could not load its price history just now. The rest of the page still works.'));
  }
  if (M.chartState === 'short') {
    return replaceKids(out, h('p', { class: 'small' }, 'This coin is too new to have a full 30 days of price history.'));
  }
  const b = M.best;
  const kids = [
    h('p', { class: 'lead' }, M.limited ? 'Its best 30 days in the last year: it grew ' : 'Its best 30 days ever: it grew ', fig(F.times(b.ratio)), `, from ${F.date(b.from)} to ${F.date(b.to)}.`),
  ];
  if (ev.already) {
    kids.push(h('p', { class: 'small' }, 'It is already at your price, so there is nothing to repeat.'));
  } else {
    const n = monthsInARow(ev.multiple, b.ratio);
    if (!Number.isFinite(n)) {
      kids.push(h('p', { class: 'small' }, 'Its best month was not a gain, so repeating it would never get there.'));
    } else {
      kids.push(
        h(
          'p',
          {},
          `To reach ${tgt} at that pace it would need `,
          fig(n === 1 ? 'one month like that' : `${F.words(n)} months like that in a row`),
          n > 24 ? `, which is ${F.duration(n)}.` : '.',
        ),
      );
      kids.push(h('p', { class: 'small' }, 'A best month is a record, not a typical month.'));
    }
  }
  replaceKids(out, ...kids);
}

function renderLike() {
  const out = $('like-out');
  if (!M.coin) return;
  if (!S.like || M.likeState === 'idle') return clear(out);
  if (M.likeState === 'loading') return replaceKids(out, h('span', { class: 'skel skel-line' }));
  if (M.likeState === 'nodata') return replaceKids(out, h('p', { class: 'small' }, 'CoinGecko has no price or size for that coin, so we cannot compare. Pick another.'));
  if (M.likeState === 'error') {
    return replaceKids(out, h('p', { class: 'small' }, M.likeError || 'We could not look that coin up. Try again.'), h('p', {}, h('button', { type: 'button', class: 'btn', onclick: loadLike }, 'Try again')));
  }
  const { coin, like } = M;
  const cur = S.cur;
  const supply = basisSupply();
  const likeCap = S.basis === 'all' ? like.price * like.future : like.cap;
  const p = pricedLike(supply, likeCap);
  const ratio = p / coin.price;
  const tgt = F.target(target(), cur);
  const kids = [
    h('p', { class: 'lead' }, `If ${coin.name} were as big as ${like.name} (${F.money(likeCap, cur)}), one ${coin.name} would cost `, fig(F.price(p, cur)), '.'),
  ];
  const vs =
    ratio >= 1.05
      ? `That is ${F.times(ratio)} what it costs today (${F.price(coin.price, cur)}).`
      : ratio <= 0.95
        ? `That is less than it costs today (${F.price(coin.price, cur)}), because ${like.name} is the smaller coin.`
        : `That is about what it costs today (${F.price(coin.price, cur)}).`;
  kids.push(h('p', {}, vs, ' ', p >= target() ? `It would be above your price of ${tgt}.` : `It would still be under your price of ${tgt}.`));
  if (S.basis === 'all') kids.push(h('p', { class: 'small' }, 'Both sizes count every coin that will exist.'));
  replaceKids(out, ...kids);
}

// ---------- share card ----------

function scheduleCard() {
  clearTimeout(cardTimer);
  cardTimer = setTimeout(drawShareCard, 160);
}

async function drawShareCard() {
  if (!M.coin || !M.ev) return;
  try {
    await drawCard($('card'), {
      coin: M.coin,
      ev: M.ev,
      cur: S.cur,
      targetText: F.target(target(), S.cur),
      rows: compareRows({ coin: M.coin, ev: M.ev, cur: S.cur, now: basisCap(), tgt: F.target(target(), S.cur) }),
      host: /^(localhost|127\.|\[::1\])/.test(location.hostname) ? '' : location.host,
    });
  } catch {
    /* the card is a bonus; the page works without it */
  }
}

// A button says what it did for a moment: the icon turns into a tick and the words change.
function flash(btn, text) {
  if (!btn) return;
  const t = btn.querySelector('.act-text');
  const u = btn.querySelector('use');
  if (!t || !u) return;
  if (!btn._was) btn._was = { text: t.textContent, icon: u.getAttribute('href') };
  t.textContent = text;
  u.setAttribute('href', '#i-check');
  btn.classList.add('done');
  clearTimeout(btn._t);
  btn._t = setTimeout(() => {
    t.textContent = btn._was.text;
    u.setAttribute('href', btn._was.icon);
    btn.classList.remove('done');
    btn._was = null;
  }, 1900);
}

async function copyLink(hintEl, btn) {
  clearTimeout(urlTimer);
  pushUrl(true);
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
    say(hintEl, 'Link copied. It opens this same answer.');
    flash(btn, 'Link copied');
  } catch {
    const ta = h('textarea', { 'aria-hidden': 'true', readonly: true });
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    say(hintEl, ok ? 'Link copied. It opens this same answer.' : `Copy this link by hand: ${url}`, !ok);
    if (ok) flash(btn, 'Link copied');
  }
}

async function pictureBlob() {
  await drawShareCard();
  return canvasToBlob($('card'));
}

async function savePicture(hint, btn) {
  try {
    const blob = await pictureBlob();
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `dollar-test-${F.fileSlug(M.coin.id || M.coin.symbol)}.png` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say(hint, 'Picture saved to your downloads.');
    flash(btn, 'Picture saved');
  } catch {
    say(hint, 'We could not make the picture on this device. Copy the link instead.', true);
  }
}

// Phones open the share sheet with the picture attached; everything else downloads it.
let canShareFiles = false;

async function sharePicture(hint, btn) {
  if (!canShareFiles) return savePicture(hint, btn);
  try {
    const blob = await pictureBlob();
    const file = new File([blob], `dollar-test-${F.fileSlug(M.coin.id || M.coin.symbol)}.png`, { type: 'image/png' });
    clearTimeout(urlTimer);
    pushUrl(true);
    await navigator.share({
      files: [file],
      title: document.title,
      text: `Can ${M.coin.name} reach ${F.target(target(), S.cur)}? ${M.ev.stamp}. ${location.href}`,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    say(hint, 'Sharing did not go through, so we saved the picture instead.');
    savePicture(hint, btn);
  }
}

// ---------- wallet check ----------

function walletMessage(text, bad = false) {
  say($('wallet-hint'), text, bad);
}

async function runWallet(address) {
  if (wallet.busy) return;
  wallet.busy = true;
  wallet.address = address;
  $('wallet-go').disabled = true;
  $('wallet-go').textContent = 'Checking…';
  walletMessage('Reading the wallet from the Solana network…');
  replaceKids($('wallet-out'), h('span', { class: 'skel skel-line' }), h('span', { class: 'skel skel-line' }), h('span', { class: 'skel skel-line skel-short' }));
  try {
    wallet.data = await checkWallet(address, S.cur);
    walletMessage('');
    renderWallet();
  } catch (err) {
    wallet.data = null;
    clear($('wallet-out'));
    const d = err && err.code === 'no_rate' ? { body: err.message } : describeError(err);
    walletMessage(d.body, true);
  } finally {
    wallet.busy = false;
    $('wallet-go').disabled = false;
    $('wallet-go').textContent = 'Check this wallet';
  }
}

function renderWallet() {
  const d = wallet.data;
  const out = $('wallet-out');
  if (!d) return clear(out);
  const cur = S.cur;
  if (!d.rows.length && !d.solRow) {
    return replaceKids(
      out,
      h('p', { class: 'lead' }, d.total ? `That wallet holds ${d.total} token${d.total === 1 ? '' : 's'}, but none has a price we can find.` : 'That wallet holds no tokens right now.'),
      h('p', { class: 'small' }, d.total ? 'Collectibles and tokens nobody trades have no price to test.' : 'If it is a new wallet, that is normal. Check that you copied the whole address.'),
    );
  }
  const rows = sortRows(d.rows, wallet.order);
  const sortBtn = (order, text) =>
    h('button', { type: 'button', class: 'linklike', 'aria-pressed': String(wallet.order === order), onclick: () => ((wallet.order = order), renderWallet()) }, text);
  const sorter = h('p', { class: 'sorter' }, 'Tokens sorted by distance from the target: ', sortBtn('near', 'closest first'), ' ', sortBtn('far', 'furthest first'));
  const bits = [`${rows.length} token${rows.length === 1 ? '' : 's'} tested`];
  if (d.pegged && d.pegged.length) {
    const names = d.pegged.slice(0, 4).join(', ');
    bits.push(`${d.pegged.length === 1 ? 'one token' : `${d.pegged.length} tokens`} made to stay at one dollar (${names}), so there is nothing to test`);
  }
  if (d.unpriced) bits.push(`${d.unpriced} without a price we could find (often collectibles, or tokens nobody trades)`);
  if (d.truncated) bits.push('this wallet holds more than we check, so some are left out');
  if (d.failedChunks) bits.push('some prices did not load, so the list may be short');
  const tr = (r) => {
    const s = rowSummary(r, cur);
    const far = ['gold', 'money', 'crypto'].includes(r.ev.tier);
    const open = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      openCoin(s.key);
    };
    return h(
      'tr',
      {},
      h('td', { class: 'tok' }, h('a', { href: s.href, onclick: open }, s.name), h('small', {}, s.native ? `native SOL, not a token, tested at ${s.target}` : `${s.symbol}, tested at ${s.target}`)),
      h('td', { class: 'num', 'data-label': 'You hold' }, s.held),
      h('td', { class: 'num', 'data-label': 'Price today' }, s.price),
      h('td', { class: 'num', 'data-label': 'Needs' }, s.needs),
      h('td', { 'data-label': 'Verdict' }, h('span', { class: far ? 'tier far' : 'tier' }, s.stamp), ' ', h('a', { href: s.href, onclick: open }, 'Open the full test')),
    );
  };
  const table = h(
    'table',
    { class: 'ledger' },
    h('caption', {}, `${bits.join('. ')}. Native SOL is listed first. Each one is tested against one ${F.currencyInfo(cur).unit}, or the next power of ten if it is already above that.`),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Token'), h('th', { scope: 'col', class: 'num' }, 'You hold'), h('th', { scope: 'col', class: 'num' }, 'Price today'), h('th', { scope: 'col', class: 'num' }, 'Needs'), h('th', { scope: 'col' }, 'Verdict'))),
    h('tbody', {}, d.solRow ? tr(d.solRow) : null, ...rows.map(tr)),
  );
  replaceKids(out, sorter, table);
}

function openCoin(key) {
  S.coin = key;
  S.target = null;
  pushUrl(false);
  load({ animate: true });
  const el = $('test');
  el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
}

// ---------- wiring ----------

function pickCoin(key) {
  S.coin = key;
  S.target = null;
  pushUrl(false);
  load({ animate: true });
}

function wireTargetControls() {
  const field = $('target-input');
  const range = $('target-range');
  const hint = $('target-hint');

  const apply = (t, opts) => {
    S.target = t;
    fitDomain(t);
    syncTargetUI(opts);
    update();
    scheduleUrl();
  };

  range.addEventListener('input', () => {
    if (!M.coin) return;
    const t = sliderToTarget(Number(range.value));
    say(hint, '');
    apply(t, { keepSlider: true });
  });

  field.addEventListener('input', () => {
    if (!M.coin) return;
    const raw = field.value;
    if (!raw.trim()) return say(hint, 'Type a price, like 1 or 0.05.');
    const v = F.parseAmount(raw);
    if (!Number.isFinite(v)) return say(hint, 'That does not look like a number. Try 1, 0.05 or 100.', true);
    if (v <= 0) return say(hint, 'Pick a price above zero.', true);
    if (v > MAX_TARGET) return say(hint, 'That is bigger than this page can draw. Try something smaller than a million trillion trillion.', true);
    if (v < MIN_TARGET) return say(hint, 'That is smaller than this page can draw. Try something bigger.', true);
    say(hint, '');
    apply(v, { keepField: true });
  });

  field.addEventListener('change', () => {
    if (!M.coin) return;
    const v = F.parseAmount(field.value);
    if (!Number.isFinite(v) || v <= 0 || v > MAX_TARGET || v < MIN_TARGET) {
      say(hint, 'That was not a price we can use, so the last one is back. Type a number, like 0.01.');
      syncTargetUI();
    } else {
      field.value = F.plainNumber(v, 6);
    }
    clearTimeout(urlTimer);
    pushUrl(false);
  });

  $('target-reset').addEventListener('click', () => {
    S.target = null;
    syncTargetUI();
    update();
    say(hint, '');
    clearTimeout(urlTimer);
    pushUrl(false);
  });

  range.addEventListener('change', () => {
    clearTimeout(urlTimer);
    pushUrl(false);
  });
}

function wireGrowth() {
  const field = $('growth-input');
  const hint = $('growth-hint');
  const set = (g) => {
    S.growth = g;
    renderTime();
    scheduleUrl();
  };
  field.addEventListener('input', () => {
    const v = F.parseAmount(field.value);
    if (!field.value.trim()) return say(hint, 'Type a percent, like 10.');
    if (!Number.isFinite(v) || v <= 0) return say(hint, 'Pick a growth above zero percent.', true);
    if (v > 1000) return say(hint, 'That is more than 1,000% a month. Try something smaller.', true);
    say(hint, '');
    set(v);
  });
  field.addEventListener('blur', () => {
    field.value = F.plainNumber(S.growth, 4);
    say(hint, '');
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-growth]');
    if (!b) return;
    const v = Number(b.dataset.growth);
    field.value = String(v);
    say(hint, '');
    set(v);
  });
}

function wireWallet() {
  $('wallet-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('wallet-input');
    const c = classifyInput(input.value);
    if (c.kind === 'secret') {
      input.value = '';
      clear($('wallet-out'));
      return walletMessage(SECRET_MESSAGE, true);
    }
    if (c.kind === 'empty') return walletMessage('Paste a public wallet address first.', true);
    if (c.kind === 'evm') return walletMessage('That is an Ethereum-style address. This check reads Solana wallets only.', true);
    if (c.kind !== 'address') return walletMessage('That is not a Solana address. A wallet address is 32 to 44 letters and numbers, with no spaces.', true);
    runWallet(c.value);
  });
  $('wallet-input').addEventListener('input', () => {
    const c = classifyInput($('wallet-input').value);
    if (c.kind === 'secret') {
      $('wallet-input').value = '';
      clear($('wallet-out'));
      walletMessage(SECRET_MESSAGE, true);
    }
  });
}

function wire() {
  setLocaleFromBrowser();
  $('cur-select').value = S.cur;

  createCombobox({
    input: $('coin-input'),
    list: $('coin-list'),
    hint: $('coin-hint'),
    onPick: (c) => pickCoin(c.id),
    onAddress: (a) => pickCoin(a),
  });
  createCombobox({
    input: $('like-input'),
    list: $('like-list'),
    hint: $('like-hint'),
    allowAddress: false,
    onPick: (c) => {
      S.like = c.id;
      pushUrl(false);
      loadLike();
    },
    onAddress: () => {},
  });

  $('cur-select').addEventListener('change', () => {
    S.cur = $('cur-select').value;
    S.target = null;
    pushUrl(false);
    load({ animate: true });
    if (wallet.address) runWallet(wallet.address);
  });

  document.addEventListener('click', (e) => {
    const c = e.target.closest && e.target.closest('[data-coin]');
    if (c) return pickCoin(c.dataset.coin);
    const l = e.target.closest && e.target.closest('[data-like]');
    if (l) {
      S.like = l.dataset.like;
      $('like-input').value = '';
      pushUrl(false);
      loadLike();
    }
  });

  wireTargetControls();
  wireGrowth();
  wireWallet();

  try {
    const probe = new File([new Blob(['x'])], 'x.png', { type: 'image/png' });
    const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    canShareFiles = phone && !!(navigator.share && navigator.canShare && navigator.canShare({ files: [probe] }));
  } catch {
    canShareFiles = false;
  }
  document.querySelectorAll('[data-act="picture"]').forEach((b) => {
    b.querySelector('.act-text').textContent = canShareFiles ? 'Share picture' : 'Download picture';
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    const hint = b.closest('.stub') ? $('copy-hint') : $('share-hint');
    if (b.dataset.act === 'link') copyLink(hint, b);
    else sharePicture(hint, b);
  });
  $('problem-retry').addEventListener('click', () => load({ animate: true }));
  window.addEventListener('online', () => {
    if (document.body.dataset.state === 'error') load({ animate: true });
  });
  window.addEventListener('popstate', () => {
    Object.assign(S, parseState(location.search));
    $('cur-select').value = S.cur;
    if (!S.coin) $('coin-input').value = '';
    $('like-input').value = '';
    load({ animate: true });
  });
  window.addEventListener('resize', () => {
    clearTimeout(wire.rt);
    wire.rt = setTimeout(() => M.coin && renderLadderView(false), 180);
  });
}

function setLocaleFromBrowser() {
  const l = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';
  F.setLocale(l);
}

function start() {
  wire();
  syncCurrencyUI();
  load({ animate: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
