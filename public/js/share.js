// The share card: drawn on a canvas, saved as a PNG. Nothing leaves the device.
// It is the price tag from the page: white label on a grey shelf, promo-red price, yellow verdict sticker.
import * as F from './format.js';

const SHELF = '#E6E9EB';
const LABEL = '#FFFFFF';
const INK = '#15213B';
const QUIET = '#475467';
const PROMO = '#C8111B';
const STICKER = '#FFE32B';
const LINE = '#B4BCC4';
const DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';
const SANS = '"Atkinson Hyperlegible Next", "Trebuchet MS", Verdana, sans-serif';

async function fontsReady() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await Promise.all([
      document.fonts.load(`900 80px ${DISPLAY}`),
      document.fonts.load(`800 40px ${DISPLAY}`),
      document.fonts.load(`400 28px ${SANS}`),
      document.fonts.load(`700 28px ${SANS}`),
    ]);
  } catch {
    /* draw with whatever is available */
  }
}

function fitFont(ctx, text, weight, family, maxWidth, start, min = 24) {
  let size = start;
  ctx.font = `${weight} ${size}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && size > min) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

function wrap(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src || !/^https:\/\//.test(src)) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// The tag outline: a rectangle with both top corners cut, like a shop price tag.
function tagPath(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

// data: { coin, ev, cur, targetText, rows, host }
// rows: [{ label, value, target }] the comparison lines shown on the tag.
export async function drawCard(canvas, data) {
  const [, logo] = await Promise.all([fontsReady(), loadImage(data.coin.image)]);
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { coin, ev, cur } = data;

  ctx.fillStyle = SHELF;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, 12);

  // the tag, cut corners and a punched hole
  const tx = 40;
  const ty = 40;
  const tw = W - 80;
  const th = H - 70;
  tagPath(ctx, tx, ty, tw, th, 40);
  ctx.fillStyle = LABEL;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'miter';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, ty + 34, 13, 0, Math.PI * 2);
  ctx.fillStyle = SHELF;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.stroke();

  const left = 96;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // layout grid: one margin (left..right), rows hang off fixed baselines
  const right = W - left;
  const TOP = 138; // logo centre
  const tearY = 512; // the dashed tear line
  const footY = 566; // footer baseline
  const rowH = 44; // comparison table row height
  const tableTop = 348;
  const lastBase = tableTop + rowH * 3 - 11; // baseline of the last table row, shared with the paragraph

  // who: logo and the question
  let titleX = left;
  if (logo) {
    const r = 40;
    const cx = left + r;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, TOP, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, cx - r, TOP - r, r * 2, r * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, TOP, r, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();
    titleX = left + r * 2 + 24;
  }
  const title = `Can ${coin.name} reach ${data.targetText}?`;
  ctx.fillStyle = INK;
  fitFont(ctx, title, 800, DISPLAY, right - titleX, 84, 36);
  ctx.fillText(title, titleX, 164);

  // the price itself
  ctx.fillStyle = QUIET;
  ctx.font = `700 27px ${SANS}`;
  ctx.fillText(ev.already ? `All of ${coin.name} together is worth` : `At ${data.targetText}, all of ${coin.name} together would be worth`, left, 216);

  const num = ev.already ? F.money(coin.cap, cur) : F.money(ev.size, cur);
  ctx.fillStyle = PROMO;
  fitFont(ctx, num, 900, DISPLAY, 560, 136, 70);
  ctx.fillText(num, left, 348);

  // the verdict sticker, stuck on at an angle, inside the right margin
  ctx.save();
  const size = fitFont(ctx, ev.stamp, 800, DISPLAY, 340, 64, 30);
  const sw = ctx.measureText(ev.stamp).width + 64;
  const sh = size + 36;
  ctx.translate(right - sw / 2 - 8, 268);
  ctx.rotate((-5 * Math.PI) / 180);
  ctx.fillStyle = 'rgba(21,33,59,0.18)';
  ctx.fillRect(-sw / 2 + 5, -sh / 2 + 6, sw, sh);
  ctx.fillStyle = STICKER;
  ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ev.stamp, 0, 3);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // the sentence: up to three lines, last line on the table's last baseline
  ctx.fillStyle = INK;
  let fs = 25;
  let lines;
  for (;;) {
    ctx.font = `400 ${fs}px ${SANS}`;
    lines = wrap(ctx, ev.sentence, 570);
    if (lines.length <= 3 || fs <= 21) break;
    fs -= 1;
  }
  lines = lines.slice(0, 3);
  lines.forEach((l, i) => ctx.fillText(l, left, lastBase - 64 + i * 32));

  // the comparison table: 44px rows, text centred between the rules
  const rows = (data.rows || []).slice(0, 3);
  const rx = 680;
  const rw = right - rx;
  rows.forEach((r, i) => {
    const base = tableTop + i * rowH + rowH - 11;
    ctx.font = `800 32px ${DISPLAY}`;
    const vw = ctx.measureText(r.value).width;
    ctx.fillStyle = r.target ? PROMO : INK;
    ctx.textAlign = 'right';
    ctx.fillText(r.value, right, base);
    ctx.font = `${r.target ? 700 : 400} 21px ${SANS}`;
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    const full = r.label.replace(' (estimate)', '');
    let label = full;
    while (ctx.measureText(label).width > rw - vw - 32 && label.length > 6) label = label.slice(0, -2);
    if (label !== full) label = `${label.trim()}…`;
    ctx.fillText(label, rx, base);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx, tableTop + (i + 1) * rowH);
    ctx.lineTo(right, tableTop + (i + 1) * rowH);
    ctx.stroke();
  });
  ctx.textAlign = 'left';

  // the tear-off stub
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(tx, tearY);
  ctx.lineTo(tx + tw, tearY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = QUIET;
  ctx.font = `700 22px ${SANS}`;
  ctx.fillText('Dollar Test', left, footY);
  ctx.font = `400 22px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Data by CoinGecko API${data.host ? `  |  ${data.host}` : ''}`, right, footY);
  ctx.textAlign = 'left';
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png');
  });
}
