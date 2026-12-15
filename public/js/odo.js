// The price gun's numerals: every digit is a strip of 0 to 9 that rolls to its value.
// Set a new text and only the digits that changed roll; if the shape of the text changes
// (a different word or a longer number) the whole row is printed again.

const STAGGER_MS = 38;
const START_MS = 240;

let widths = null; // width of each digit in em, measured once the font is ready

function measure() {
  if (widths) return widths;
  const probe = document.createElement('span');
  probe.className = 'odo-probe';
  probe.setAttribute('aria-hidden', 'true');
  document.body.append(probe);
  const out = [];
  for (let d = 0; d < 10; d++) {
    probe.textContent = String(d);
    out.push(probe.getBoundingClientRect().width / parseFloat(getComputedStyle(probe).fontSize));
  }
  probe.remove();
  if (out.every((w) => w > 0)) widths = out;
  return out;
}

export function remeasure() {
  widths = null;
}

function setDigit(cell, d, w) {
  cell.dataset.v = String(d);
  cell.style.setProperty('--n', String(d));
  cell.style.setProperty('--w', `${w[d].toFixed(3)}em`);
}

function shape(text) {
  return text.replace(/[0-9]/g, '#');
}

export function createOdometer(host) {
  let sig = '';
  let cells = [];

  return function set(text, { animate = true } = {}) {
    const w = measure();
    const next = shape(text);
    if (next === sig && cells.length) {
      // same shape: only the digits that differ roll
      const digits = text.match(/[0-9]/g) || [];
      cells.forEach((cell, i) => {
        if (cell.dataset.v !== digits[i]) {
          cell.style.transitionDelay = '0ms';
          cell.firstChild.style.transitionDelay = '0ms';
          setDigit(cell, Number(digits[i]), w);
        }
      });
      return;
    }
    sig = next;
    cells = [];
    host.textContent = '';
    let word = null;
    let index = 0;
    const flush = () => {
      if (word) host.append(word);
      word = null;
    };
    for (const ch of text) {
      if (ch === ' ') {
        flush();
        host.append(' ');
        continue;
      }
      if (!word) {
        word = document.createElement('span');
        word.className = 'w';
      }
      if (/[0-9]/.test(ch)) {
        const cell = document.createElement('span');
        cell.className = 'd';
        const strip = document.createElement('span');
        strip.className = 'd-s';
        cell.append(strip);
        cells.push(cell);
        cell._d = Number(ch);
        cell._i = index++;
        word.append(cell);
        if (animate) {
          setDigit(cell, 0, w);
          cell.style.setProperty('--w', `${w[0].toFixed(3)}em`);
        } else {
          setDigit(cell, Number(ch), w);
        }
      } else {
        const lit = document.createElement('span');
        lit.className = 'lit';
        lit.textContent = ch;
        word.append(lit);
      }
    }
    flush();
    if (animate) {
      // let the zeros paint, then roll each digit to its value, left to right
      void host.offsetWidth;
      requestAnimationFrame(() => {
        cells.forEach((cell) => {
          const ms = START_MS + cell._i * STAGGER_MS;
          cell.style.transitionDelay = `${ms}ms`;
          cell.firstChild.style.transitionDelay = `${ms}ms`;
          setDigit(cell, cell._d, w);
        });
      });
    }
  };
}
