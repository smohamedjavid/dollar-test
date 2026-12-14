// Draws the ladder: horizontal bars on one log scale. Rows are positioned by
// transform so they glide when the order changes as the slider moves.
import { h } from './dom.js';
import { ladderLayout, ladderTicks } from './verdict.js';
import * as F from './format.js';

const rowEls = new Map();

function makeRow(item) {
  const label = h('span', { class: 'row-label' }, h('span', { class: 'short' }, item.short || item.label), h('span', { class: 'long' }, item.label));
  const value = h('span', { class: 'row-value' });
  const bar = h('span', { class: 'bar' });
  const li = h('li', { class: 'row' }, h('div', { class: 'row-head' }, label, value), h('div', { class: 'track' }, bar));
  return { li, label, value };
}

// items: [{ key, kind: 'now' | 'target' | 'ref', label, short, value }]
export function renderLadder({ rowsEl, gridEl, axisEl, items, cur, animate }) {
  const layout = ladderLayout(items);
  const n = layout.items.length;
  rowsEl.style.setProperty('--n', String(n));

  const keep = new Set(layout.items.map((i) => i.key));
  for (const [key, row] of rowEls) {
    if (!keep.has(key) || !rowsEl.contains(row.li)) {
      row.li.remove();
      rowEls.delete(key);
    }
  }

  layout.items.forEach((item, index) => {
    let row = rowEls.get(item.key);
    if (!row) {
      row = makeRow(item);
      rowEls.set(item.key, row);
      rowsEl.append(row.li);
      row.li.style.setProperty('--f', '0');
    }
    const mine = item.kind !== 'ref';
    row.li.className = `row ${item.kind === 'ref' ? 'row-ref' : item.kind === 'now' ? 'row-now row-mine' : 'row-target row-mine'}`;
    row.li.style.setProperty('--i', String(index));
    row.li.style.setProperty('--k', String(index));
    row.label.firstChild.textContent = item.short || item.label;
    row.label.lastChild.textContent = item.label;
    row.value.textContent = F.money(item.value, cur);
    row.li.setAttribute('aria-label', `${item.label}: ${F.money(item.value, cur)}`);
    row.li.dataset.mine = mine ? '1' : '0';
  });

  const setFracs = () => {
    layout.items.forEach((item) => {
      const row = rowEls.get(item.key);
      row.li.style.setProperty('--f', String(Math.max(0, Math.min(1, item.frac))));
    });
  };

  if (animate) {
    // The one orchestrated moment: bars grow from nothing, top to bottom.
    rowsEl.classList.remove('live', 'grow');
    layout.items.forEach((item) => rowEls.get(item.key).li.style.setProperty('--f', '0'));
    void rowsEl.offsetWidth;
    rowsEl.classList.add('grow');
    requestAnimationFrame(() => requestAnimationFrame(setFracs));
    clearTimeout(renderLadder.t);
    renderLadder.t = setTimeout(() => {
      rowsEl.classList.remove('grow');
      rowsEl.classList.add('live');
    }, 1700);
  } else {
    if (!rowsEl.classList.contains('grow')) rowsEl.classList.add('live');
    setFracs();
  }

  // Grid lines and the axis share the same powers of ten.
  const width = axisEl.clientWidth || 560;
  const maxLabels = Math.max(2, Math.floor(width / 96));
  const ticks = ladderTicks(layout.lo, layout.hi, cur, maxLabels);
  gridEl.textContent = '';
  axisEl.textContent = '';
  for (const t of ticks) {
    const major = !!t.label;
    const g = h('span', { class: major ? 'major' : '' });
    g.style.setProperty('--x', String(t.frac));
    gridEl.append(g);
    const tick = h('span', { class: major ? 'tick major' : 'tick' });
    tick.style.setProperty('--x', String(t.frac));
    axisEl.append(tick);
    if (major) {
      const cls = t.frac < 0.07 ? 'tick-label at-start' : t.frac > 0.93 ? 'tick-label at-end' : 'tick-label';
      const lab = h('span', { class: cls }, t.label);
      lab.style.setProperty('--x', String(t.frac));
      axisEl.append(lab);
    }
  }
  return layout;
}

export function resetLadder() {
  rowEls.clear();
}
