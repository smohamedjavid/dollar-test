// The one ornament family: engraved wave lines, the way a banknote border is cut.
// Everything here returns plain SVG text or point lists. No DOM needed.

const GREEN = '#1F4D3A';
const TAU = Math.PI * 2;

const r1 = (n) => Math.round(n * 100) / 100;

// A seamless wave across `width`: y = mid + amp * sin(2*pi*x/period + phase).
// `width` should be a whole number of periods so tiles join without a seam.
export function wavePoints(width, mid, amp, period, phase, step = 2) {
  const pts = [];
  for (let x = 0; x <= width + 1e-6; x += step) {
    pts.push([r1(x), r1(mid + amp * Math.sin((TAU * x) / period + phase))]);
  }
  return pts;
}

function pathOf(points) {
  return 'M' + points.map(([x, y]) => `${x} ${y}`).join('L');
}

// A banner of woven waves between two straight rules. Tile is `period` wide.
export function bandSvg({ period = 96, height = 20, lines = 5, amp = 7, stroke = GREEN, edge = true } = {}) {
  const mid = height / 2;
  const paths = [];
  for (let i = 0; i < lines; i++) {
    const phase = (TAU * i) / lines;
    paths.push(`<path d="${pathOf(wavePoints(period, mid, amp, period, phase))}"/>`);
  }
  for (let i = 0; i < 2; i++) {
    const phase = (TAU * (i + 0.5)) / 2;
    paths.push(`<path d="${pathOf(wavePoints(period, mid, amp * 0.55, period / 2, phase))}"/>`);
  }
  const rules = edge
    ? `<path d="M0 0.5H${period}M0 ${height - 0.5}H${period}" stroke-width="1"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${period}" height="${height}" viewBox="0 0 ${period} ${height}" fill="none" stroke="${stroke}" stroke-width="0.7">${paths.join('')}${rules}</svg>`;
}

export function ruleSvg() {
  return bandSvg({ period: 48, height: 9, lines: 3, amp: 2.6, edge: false });
}

// Fine diagonal hatching for the "at target" bars. Lines are the paper colour.
export function hatchSvg(paper = '#EEF3E6') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="6" height="6" viewBox="0 0 6 6"><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="${paper}" stroke-width="1" fill="none"/></svg>`;
}

// A rosette from a hypotrochoid: the curve a guilloche engraver's machine cuts.
// `lobes` is how many petals; the curve closes after one turn when R/r = lobes.
export function rosettePaths(lobes, size = 140, density = 90) {
  const k = Math.max(3, Math.min(13, Math.round(lobes)));
  const R = size;
  const r = R / k;
  const out = [];
  const depths = [0.95, 0.72, 0.5, 0.28];
  for (const f of depths) {
    const d = r * f;
    const n = k * density;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = (TAU * i) / n;
      const x = (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
      const y = (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
      pts.push([r1(x), r1(y)]);
    }
    out.push(pathOf(pts) + 'Z');
  }
  return out;
}

// The lobes come from the coin's own figures, so every coin gets its own rosette.
export function lobesFor(coin) {
  const rank = coin && coin.rank ? coin.rank : 0;
  const digits = String(Math.floor((coin && coin.supply) || 0)).length;
  return 5 + ((rank + digits) % 8);
}

export function rosetteSvg(lobes) {
  const paths = rosettePaths(lobes)
    .map((d) => `<path d="${d}"/>`)
    .join('');
  return `<svg class="rosette" viewBox="-160 -160 320 320" aria-hidden="true" focusable="false"><circle r="156"/><circle r="150"/>${paths}<circle r="22"/></svg>`;
}

export function faviconSvg() {
  const paths = rosettePaths(7, 140, 24)
    .slice(0, 3)
    .map((d) => `<path d="${d}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 320 320" fill="none" stroke="${GREEN}" stroke-width="7"><circle r="150" fill="#EEF3E6"/>${paths}</svg>`;
}
