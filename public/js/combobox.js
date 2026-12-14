// A search box that follows the ARIA combobox pattern: type to search,
// arrow keys to move, Enter to pick, Escape to close. Debounced.
import { h, clear } from './dom.js';
import { classifyInput, SECRET_MESSAGE } from './classify.js';
import { api, describeError } from './api.js';

const DEBOUNCE_MS = 250;

export function createCombobox({ input, list, hint, onPick, onAddress, allowAddress = true }) {
  let results = [];
  let active = -1;
  let timer = 0;
  let seq = 0;
  let pending = Promise.resolve();
  let lastQuery = '';

  const setHint = (text, bad = false) => {
    if (!hint) return;
    hint.textContent = text || '';
    hint.classList.toggle('bad', !!bad);
  };

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function open() {
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function setActive(i) {
    const opts = [...list.querySelectorAll('[role="option"]')];
    opts.forEach((o, n) => o.setAttribute('aria-selected', n === i ? 'true' : 'false'));
    active = i;
    if (i >= 0 && opts[i]) {
      input.setAttribute('aria-activedescendant', opts[i].id);
      opts[i].scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }

  function render(items, query) {
    clear(list);
    if (!items.length) {
      list.append(h('li', { class: 'opt-empty', role: 'presentation' }, `No coin found for “${query}”. Check the spelling, or paste its Solana address.`));
    }
    items.forEach((c, i) => {
      const id = `${list.id}-o${i}`;
      const li = h(
        'li',
        { id, role: 'option', 'aria-selected': 'false' },
        c.thumb ? h('img', { src: c.thumb, alt: '', width: 28, height: 28, loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
        h('span', { class: 'opt-name' }, c.name),
        h('span', { class: 'opt-meta' }, `${c.symbol}${c.rank ? `, ranked ${c.rank}` : ''}`),
      );
      li.addEventListener('pointerdown', (e) => e.preventDefault());
      li.addEventListener('click', () => pick(c));
      list.append(li);
    });
    open();
    setActive(-1);
  }

  async function runSearch(query) {
    const my = ++seq;
    setHint('Searching…');
    try {
      const data = await api.search(query);
      if (my !== seq) return [];
      results = (data.coins || []).slice(0, 8).map((c) => ({
        id: c.id,
        name: c.name,
        symbol: (c.symbol || '').toUpperCase(),
        rank: c.market_cap_rank,
        thumb: c.thumb && /^https:\/\//.test(c.thumb) ? c.thumb : null,
      }));
      lastQuery = query;
      setHint('');
      render(results, query);
      return results;
    } catch (err) {
      if (my !== seq) return [];
      results = [];
      close();
      setHint(describeError(err).body, true);
      return [];
    }
  }

  function pick(c) {
    seq++;
    clearTimeout(timer);
    input.value = c.name;
    close();
    setHint('');
    onPick(c);
  }

  function screen(raw) {
    const c = classifyInput(raw);
    if (c.kind === 'secret') {
      input.value = '';
      seq++;
      close();
      setHint(SECRET_MESSAGE, true);
    }
    return c;
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const c = screen(input.value);
    if (c.kind === 'secret') return;
    if (c.kind === 'empty') {
      seq++;
      close();
      setHint('');
      return;
    }
    if (c.kind === 'address') {
      seq++;
      close();
      setHint(allowAddress ? 'That looks like a Solana address. Press Enter to test it.' : 'Pick a coin by name here.');
      return;
    }
    if (c.kind === 'evm') {
      close();
      setHint('That is an Ethereum-style address. We read Solana addresses. Search by the coin’s name instead.', true);
      return;
    }
    if (c.kind === 'badaddress') {
      close();
      setHint('That is not a valid Solana address. Check it for a missing or extra character.', true);
      return;
    }
    if (c.kind === 'toolong') {
      close();
      setHint('That is too long to be a coin name or an address.', true);
      return;
    }
    if (c.value.length < 2) {
      close();
      setHint('');
      return;
    }
    timer = setTimeout(() => {
      pending = runSearch(c.value);
    }, DEBOUNCE_MS);
  });

  async function submit() {
    clearTimeout(timer);
    const c = screen(input.value);
    if (c.kind === 'empty') {
      setHint('Type a coin name first, like Bonk.', true);
      return;
    }
    if (c.kind === 'address') {
      if (!allowAddress) return setHint('Pick a coin by name here.', true);
      close();
      onAddress(c.value);
      return;
    }
    if (c.kind !== 'text') return;
    if (c.value.length < 2) return setHint('Type at least two letters.', true);
    let items = results;
    if (!items.length || lastQuery !== c.value) items = await runSearch(c.value);
    if (!items.length) return;
    const exact = items.find((x) => x.name.toLowerCase() === c.value.toLowerCase());
    pick(exact || items[0]);
  }

  input.addEventListener('keydown', (e) => {
    const opts = list.querySelectorAll('[role="option"]');
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (list.hidden && results.length) {
        render(results, lastQuery);
        return setActive(0);
      }
      if (opts.length) setActive((active + 1) % opts.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (opts.length) setActive(active <= 0 ? opts.length - 1 : active - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!list.hidden && active >= 0 && results[active]) pick(results[active]);
      else submit();
    } else if (e.key === 'Escape') {
      if (!list.hidden) {
        e.preventDefault();
        close();
      }
    }
  });

  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('focus', () => {
    if (results.length && input.value.trim() === lastQuery && list.hidden) render(results, lastQuery);
  });

  return {
    close,
    setHint,
    setValue(v) {
      input.value = v;
    },
    whenSearched: () => pending,
  };
}
