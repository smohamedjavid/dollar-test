// The share card: drawn on a canvas, saved as a PNG. Nothing leaves the device.
// It is the price tag from the page: white label on a grey shelf, promo-red price, yellow verdict sticker.
import * as F from './format.js';

const SHELF = '#E6E9EB';
const LABEL = '#FFFFFF';
const INK = '#15213B';
const QUIET = '#475467';
const PROMO = '#C8111B';
const STICKER = '#FFE32B';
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

// data: { coin, ev, cur, targetText, serial, url }
export async function drawCard(canvas, data) {
  await fontsReady();
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { coin, ev, cur } = data;

  ctx.fillStyle = SHELF;
  ctx.fillRect(0, 0, W, H);

  // the shelf edge
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, 14);

  // the tag, with its punched hole
  const tx = 36;
  const ty = 44;
  const tw = W - 72;
  const th = H - 80;
  ctx.fillStyle = LABEL;
  ctx.fillRect(tx, ty, tw, th);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.strokeRect(tx, ty, tw, th);
  ctx.beginPath();
  ctx.arc(W - 84, ty + 40, 15, 0, Math.PI * 2);
  ctx.fillStyle = SHELF;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.stroke();

  const left = 80;
  const maxW = W - left * 2;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // wordmark: a small ink label
  ctx.font = `900 34px ${DISPLAY}`;
  const wm = 'Dollar Test';
  const wmw = ctx.measureText(wm).width + 28;
  ctx.fillStyle = INK;
  ctx.fillRect(left, 74, wmw, 44);
  ctx.fillStyle = LABEL;
  ctx.fillText(wm, left + 14, 108);

  const title = `Can ${coin.name} reach ${data.targetText}?`;
  ctx.fillStyle = INK;
  fitFont(ctx, title, 800, DISPLAY, maxW - 80, 70, 34);
  ctx.fillText(title, left, 190);

  // the price itself
  const num = ev.already ? F.money(coin.cap, cur) : F.money(ev.size, cur);
  ctx.fillStyle = PROMO;
  fitFont(ctx, num, 900, DISPLAY, 640, 210, 70);
  ctx.fillText(num, left, 350);

  ctx.fillStyle = INK;
  const sub = ev.already
    ? `is what all of ${coin.name} is worth today`
    : `is what all of ${coin.name} would be worth at ${data.targetText}`;
  fitFont(ctx, sub, 400, SANS, maxW, 28, 18);
  ctx.fillText(sub, left, 392);

  ctx.font = `400 27px ${SANS}`;
  const lines = wrap(ctx, ev.sentence, 940).slice(0, 3);
  lines.forEach((l, i) => ctx.fillText(l, left, 440 + i * 34));

  // the verdict sticker, stuck on at an angle
  ctx.save();
  ctx.translate(W - 260, 296);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.font = `800 64px ${DISPLAY}`;
  const size = fitFont(ctx, ev.stamp, 800, DISPLAY, 360, 64, 30);
  const sw = ctx.measureText(ev.stamp).width + 56;
  const sh = size + 34;
  ctx.fillStyle = STICKER;
  ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ev.stamp, 0, 3);
  ctx.restore();

  // the tear-off stub
  const stubY = H - 112;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(tx, stubY);
  ctx.lineTo(tx + tw, stubY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = QUIET;
  ctx.font = `700 22px ${SANS}`;
  ctx.fillText(data.serial, left, H - 62);
  ctx.font = `400 22px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('Data by CoinGecko API', W - left, H - 70);
  ctx.fillText(data.host || '', W - left, H - 44);
  ctx.textAlign = 'left';
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png');
  });
}
