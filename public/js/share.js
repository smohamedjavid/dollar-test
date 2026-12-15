// The share card: drawn on a canvas, saved as a PNG. Nothing leaves the device.
import { wavePoints, rosettePaths, lobesFor } from './ornament.js';
import * as F from './format.js';

const PAPER = '#EEF3E6';
const GREEN = '#1F4D3A';
const INK = '#12211A';
const QUIET = '#4F6459';
const OX = '#7A1F1F';
const LINE = '#A3BBA9';
const DISPLAY = '"Bodoni Moda", "Bodoni 72", Didot, Georgia, serif';
const SANS = '"Public Sans", system-ui, sans-serif';

async function fontsReady() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await Promise.all([
      document.fonts.load(`500 80px ${DISPLAY}`),
      document.fonts.load(`700 40px ${DISPLAY}`),
      document.fonts.load(`400 28px ${SANS}`),
      document.fonts.load(`600 28px ${SANS}`),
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

function band(ctx, y, w) {
  ctx.save();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const pts = wavePoints(w, y + 10, 7, 96, (Math.PI * 2 * i) / 5, 3);
    ctx.beginPath();
    pts.forEach(([x, py], n) => (n ? ctx.lineTo(x, py) : ctx.moveTo(x, py)));
    ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, y + 0.5);
  ctx.lineTo(w, y + 0.5);
  ctx.moveTo(0, y + 19.5);
  ctx.lineTo(w, y + 19.5);
  ctx.stroke();
  ctx.restore();
}

// data: { coin, ev, cur, targetText, serial, url }
export async function drawCard(canvas, data) {
  await fontsReady();
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { coin, ev, cur } = data;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  // rosette behind the numeral
  ctx.save();
  ctx.translate(W - 250, 250);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.1;
  const s = 1.5;
  ctx.scale(s, s);
  ctx.lineWidth = 1.1 / s;
  for (const d of rosettePaths(lobesFor(coin))) ctx.stroke(new Path2D(d));
  ctx.beginPath();
  ctx.arc(0, 0, 156, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  band(ctx, 14, W);
  band(ctx, H - 34, W);

  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 52, W - 72, H - 104);
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 62, W - 92, H - 124);

  const left = 78;
  const maxW = W - left * 2;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GREEN;
  fitFont(ctx, 'Dollar Test', 700, DISPLAY, 300, 34);
  ctx.fillText('Dollar Test', left, 112);

  const title = `Can ${coin.name} reach ${data.targetText}?`;
  fitFont(ctx, title, 700, DISPLAY, maxW, 52, 28);
  ctx.fillText(title, left, 176);

  const num = ev.already ? F.money(coin.cap, cur) : F.money(ev.size, cur);
  // Kept clear of the stamp, which sits in the rosette on the right.
  fitFont(ctx, num, 500, DISPLAY, 620, 150, 60);
  ctx.fillStyle = GREEN;
  ctx.fillText(num, left, 320);

  ctx.fillStyle = INK;
  ctx.font = `400 28px ${SANS}`;
  const sub = ev.already
    ? `is what all of ${coin.name} is worth today`
    : `is what all of ${coin.name} would be worth at ${data.targetText}`;
  fitFont(ctx, sub, 400, SANS, maxW - 200, 28, 18);
  ctx.fillText(sub, left, 364);

  ctx.fillStyle = INK;
  ctx.font = `400 27px ${SANS}`;
  const lines = wrap(ctx, ev.sentence, 700).slice(0, 4);
  lines.forEach((l, i) => ctx.fillText(l, left, 420 + i * 36));

  // The stamp, pressed onto the rosette like a seal, away from every line of text
  ctx.save();
  ctx.translate(W - 250, 250);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.font = `600 40px ${SANS}`;
  const sw = Math.min(ctx.measureText(ev.stamp).width + 44, 430);
  fitFont(ctx, ev.stamp, 600, SANS, sw - 44, 40, 22);
  ctx.strokeStyle = OX;
  ctx.fillStyle = OX;
  ctx.lineWidth = 5;
  ctx.globalAlpha = 0.92;
  ctx.strokeRect(-sw / 2, -34, sw, 68);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-sw / 2 - 6, -40, sw + 12, 80);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ev.stamp, 0, 2);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GREEN;
  ctx.font = `700 24px ${DISPLAY}`;
  try {
    ctx.letterSpacing = '3px';
  } catch {
    /* older canvas */
  }
  ctx.fillText(data.serial, left, H - 86);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    /* older canvas */
  }
  ctx.fillStyle = QUIET;
  ctx.font = `400 22px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('Data by CoinGecko API', W - left, H - 86);
  ctx.fillText(data.host || '', W - left, H - 58);
  ctx.textAlign = 'left';
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png');
  });
}
