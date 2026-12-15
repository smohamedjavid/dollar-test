// Tiny helpers for building DOM safely. Text always goes in as text, never as HTML.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, kids);
  return el;
}

export function append(el, kids) {
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// A key figure inside a sentence: set in the display face.
export function fig(text) {
  return h('span', { class: 'fig' }, text);
}

export function replaceKids(el, ...kids) {
  clear(el);
  return append(el, kids);
}

export function restart(el, cls) {
  el.classList.remove('thump', 'tap');
  void el.offsetWidth;
  el.classList.add(cls);
}

export const reduceMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Update the page with a View Transition where the browser has one.
export function morph(fn) {
  if (typeof document.startViewTransition === 'function' && !reduceMotion()) {
    try {
      const t = document.startViewTransition(fn);
      for (const k of ['ready', 'finished', 'updateCallbackDone']) if (t && t[k] && t[k].catch) t[k].catch(() => {});
      return;
    } catch {
      /* fall through */
    }
  }
  fn();
}
