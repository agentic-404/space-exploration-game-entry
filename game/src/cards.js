// Event cards: the page that opens when the ship sets down on a world, boards a wreck or hears a
// Whisper fragment. The body is drawn large on the left; on the right are what is known, what the
// last action gave, and up to three things to do (each works once per body), then the way out.
import { COLORS, VIEW } from './config.js';
import { drawBodyAt } from './render-world.js';
import { button, panel, roundRect, text, wrapLines } from './ui-kit.js';
import { createRng } from './rng.js';

const CARD = { x: 150, y: 90, w: 980, h: 540 };
const ART = { x: CARD.x + 22, y: CARD.y + 56, w: 372, h: 380 };

/** Dots for the little sky behind the art, fixed per body so the card never shimmers. */
function skyDots(seed) {
  const rng = createRng(seed);
  return Array.from({ length: 70 }, () => ({ x: rng.next(), y: rng.next(), s: rng.range(0.6, 1.8), a: rng.range(0.3, 0.9) }));
}

function drawArt(ctx, card, game, time) {
  ctx.save();
  roundRect(ctx, ART.x, ART.y, ART.w, ART.h, 12);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, ART.y, 0, ART.y + ART.h);
  sky.addColorStop(0, '#050a1e');
  sky.addColorStop(1, '#0b1636');
  ctx.fillStyle = sky;
  ctx.fillRect(ART.x, ART.y, ART.w, ART.h);
  card.dots = card.dots ?? skyDots(card.poi.seed);
  for (const dot of card.dots) {
    ctx.globalAlpha = dot.a;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ART.x + dot.x * ART.w, ART.y + dot.y * ART.h, dot.s, dot.s);
  }
  ctx.globalAlpha = 1;
  const poi = card.poi;
  const scale = (poi.kind === 'relay' ? 120 : poi.kind === 'derelict' ? 110 : 150) / poi.r;
  drawBodyAt(ctx, poi, ART.x + ART.w / 2, ART.y + ART.h / 2 - 8, scale, time, game);
  ctx.restore();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, ART.x, ART.y, ART.w, ART.h, 12);
  ctx.stroke();
}

/** Paint the open card over a dimmed game; `hits` collects its buttons, `hover` is the id under the mouse. */
export function drawCard(ctx, game, hits, time, hover) {
  const card = game.ui.card;
  ctx.fillStyle = 'rgba(2,5,14,0.74)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, CARD.x, CARD.y, CARD.w, CARD.h, { title: card.subtitle, accent: card.kind === 'story' ? COLORS.relay : COLORS.signal, radius: 16, fill: 'rgba(7,12,30,0.96)' });
  drawArt(ctx, card, game, time);
  const left = CARD.x + 424;
  const width = CARD.w - 424 - 28;
  text(ctx, card.title, left, CARD.y + 74, { size: 34, weight: 900, color: '#ffffff', maxWidth: width });
  let y = CARD.y + 106;
  if (card.kind === 'story') {
    wrapLines(ctx, card.lines.join('\n'), width, 23, 600).forEach((line, index) => text(ctx, line, left, y + index * 32, { size: 23, weight: 600, color: index < 4 ? '#ffe3f8' : COLORS.ink }));
  } else {
    for (const paragraph of card.lines) {
      for (const line of wrapLines(ctx, paragraph, width, 18, 600)) {
        text(ctx, line, left, y, { size: 18, weight: 600, color: COLORS.dim });
        y += 25;
      }
    }
    y += 8;
    if (card.result.length > 0) {
      const boxHeight = 24 + card.result.length * 26;
      roundRect(ctx, left, y, width, boxHeight, 10);
      ctx.fillStyle = 'rgba(255,216,107,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,216,107,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      card.result.forEach((line, index) => text(ctx, line, left + 16, y + 30 + index * 26, { size: 19, weight: 800, color: COLORS.credit, maxWidth: width - 32 }));
      y += boxHeight + 14;
    }
    card.options.forEach((option, index) => {
      button(ctx, hits, `opt:${index}`, left, y + index * 70, width, 62, option.done ? `${option.label} (done)` : option.label, { sub: option.detail, key: String(index + 1), disabled: option.done, hover: hover === `opt:${index}` });
    });
  }
  const footerY = CARD.y + CARD.h - 84;
  button(ctx, hits, 'leave', left, footerY, width, 50, card.footer, { key: card.kind === 'story' ? 'ENTER' : 'ESC', hover: hover === 'leave', accent: COLORS.good });
  if (card.kind === 'landing') text(ctx, 'Lift-off costs fuel. R refines ice; G calls the tug if you cannot leave.', left, CARD.y + CARD.h - 14, { size: 14, weight: 600, color: COLORS.dim });
}
