// Drawing helpers shared by every screen: text, glass panels, meters, buttons. The UI is
// immediate-mode: each frame the screens draw themselves and register their clickable rectangles in
// a `hits` list, and the loop asks which one a click landed on.
import { COLORS, FONT, MONO } from './config.js';

/** A fresh hit list for one frame. */
export function createHits() {
  return [];
}

/** The id of the topmost registered rectangle containing (x, y), or null. */
export function hitAt(hits, x, y) {
  for (let index = hits.length - 1; index >= 0; index -= 1) {
    const hit = hits[index];
    if (x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h && !hit.disabled) return hit.id;
  }
  return null;
}

/**
 * Draw one line of text. Options: size (px), weight, color, align, mono (digits font), spacing (px between
 * letters), shadow (a dark halo for text over the sky), alpha, maxWidth (shrinks the text to fit).
 */
export function text(ctx, value, x, y, options = {}) {
  const { size = 18, weight = 600, color = COLORS.ink, align = 'left', mono = false, spacing = 0, shadow = false, alpha = 1, maxWidth = 0 } = options;
  ctx.save();
  ctx.font = `${weight} ${size}px ${mono ? MONO : FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.globalAlpha = alpha;
  let drawn = String(value);
  if (maxWidth > 0) {
    while (drawn.length > 1 && ctx.measureText(drawn).width > maxWidth) drawn = `${drawn.slice(0, -2)}…`;
  }
  if (shadow) {
    ctx.lineWidth = Math.max(3, size / 4);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 5, 14, 0.85)';
    ctx.strokeText(drawn, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(drawn, x, y);
  ctx.restore();
}

/** Width of `value` set at the given size, for laying out rows. */
export function textWidth(ctx, value, size, weight = 600, mono = false, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${mono ? MONO : FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  const width = ctx.measureText(String(value)).width;
  ctx.restore();
  return width;
}

/** A rounded-rectangle path (no fill, no stroke). */
export function roundRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A dark glass panel with a thin lit edge and, optionally, a small caps title on its top-left. */
export function panel(ctx, x, y, w, h, options = {}) {
  const { title = '', accent = COLORS.accent, radius = 10, alpha = 1, fill = COLORS.panel } = options;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.stroke();
  // A bright corner mark and a thin top highlight give the glass an edge.
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + 18);
  ctx.lineTo(x + 2, y + 6);
  ctx.quadraticCurveTo(x + 2, y + 2, x + 6, y + 2);
  ctx.lineTo(x + 24, y + 2);
  ctx.stroke();
  ctx.restore();
  if (title) text(ctx, title, x + 16, y + 24, { size: 14, weight: 800, color: accent, spacing: 2.2 });
}

/** A horizontal meter: a dark trough with a lit fill and a bright leading edge. `value` is 0..1. */
export function meter(ctx, x, y, w, h, value, color, options = {}) {
  const { warn = 0.2, segments = 0 } = options;
  const fill = Math.max(0, Math.min(1, value));
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.clip();
  const low = fill < warn;
  const gradient = ctx.createLinearGradient(x, 0, x + w, 0);
  gradient.addColorStop(0, low ? '#ff5a4a' : color);
  gradient.addColorStop(1, low ? '#ff9a6a' : color);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w * fill, h);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x, y, w * fill, Math.max(2, h * 0.28));
  if (segments > 0) {
    ctx.fillStyle = 'rgba(5,10,22,0.7)';
    for (let index = 1; index < segments; index += 1) ctx.fillRect(x + (w * index) / segments - 1, y, 2, h);
  }
  ctx.restore();
}

/** A button: registers its rectangle in `hits` under `id`. Returns nothing; the loop reads the hit list. */
export function button(ctx, hits, id, x, y, w, h, label, options = {}) {
  const { hover = false, disabled = false, accent = COLORS.accent, size = 19, sub = '', key = '' } = options;
  hits.push({ id, x, y, w, h, disabled });
  ctx.save();
  roundRect(ctx, x, y, w, h, 9);
  const base = disabled ? 'rgba(40,50,72,0.55)' : hover ? 'rgba(70,120,200,0.55)' : 'rgba(30,52,96,0.62)';
  ctx.fillStyle = base;
  ctx.fill();
  ctx.lineWidth = hover && !disabled ? 2.5 : 1.5;
  ctx.strokeStyle = disabled ? 'rgba(120,135,165,0.4)' : accent;
  ctx.stroke();
  ctx.restore();
  const color = disabled ? COLORS.faint : COLORS.ink;
  if (sub) {
    text(ctx, label, x + 18, y + h / 2 - 3, { size, weight: 700, color, maxWidth: w - (key ? 70 : 36) });
    text(ctx, sub, x + 18, y + h / 2 + 19, { size: 15, weight: 600, color: disabled ? COLORS.faint : COLORS.dim, maxWidth: w - 36 });
  } else {
    text(ctx, label, x + 18, y + h / 2 + size * 0.34, { size, weight: 700, color, maxWidth: w - (key ? 70 : 36) });
  }
  if (key) text(ctx, key, x + w - 16, y + h / 2 + 6, { size: 15, weight: 800, color: disabled ? COLORS.faint : accent, align: 'right', mono: true });
}

/** Word-wrap `value` to `width` px at the given size; returns the lines. */
export function wrapLines(ctx, value, width, size, weight = 500) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  const lines = [];
  for (const paragraph of String(value).split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const trial = line === '' ? word : `${line} ${word}`;
      if (ctx.measureText(trial).width > width && line !== '') {
        lines.push(line);
        line = word;
      } else line = trial;
    }
    lines.push(line);
  }
  ctx.restore();
  return lines;
}

/** Thousands separators: 12450 -> "12,450". */
export function grouped(value) {
  return Math.round(value).toLocaleString('en-US');
}

/** Seconds as M:SS. */
export function clock(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
