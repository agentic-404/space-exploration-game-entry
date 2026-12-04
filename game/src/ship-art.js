// The survey skiff "Wick": a swept dart with a glowing amber lantern lens at the nose and two engine
// nacelles at the tail. The hull is painted once to a sprite; the flame, the running lights and the
// lantern's glow are drawn live on top, so thrust and scanning are visible on the ship itself.
import { SHIP } from './config.js';

const DESIGN_LENGTH = 88;
const SUPERSAMPLE = 2;
const SPRITE_SIZE = 120;
let sprite = null;

function paintHull() {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE * SUPERSAMPLE;
  canvas.height = SPRITE_SIZE * SUPERSAMPLE;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  const k = (SHIP.length / DESIGN_LENGTH) * SUPERSAMPLE;
  ctx.scale(k, k);
  ctx.translate(-2, 0);
  ctx.lineJoin = 'round';

  // Wings, upper and lower, with a teal leading edge.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    const wing = ctx.createLinearGradient(-30, -10, -34, -38);
    wing.addColorStop(0, '#8aa0c8');
    wing.addColorStop(1, '#46597f');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(-1, -9);
    ctx.lineTo(-24, -38);
    ctx.lineTo(-38, -38);
    ctx.lineTo(-31, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1b2742';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.strokeStyle = '#3fe0cf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-1, -9);
    ctx.lineTo(-24, -38);
    ctx.stroke();
    // Engine nacelle.
    ctx.fillStyle = '#2f3b58';
    ctx.beginPath();
    ctx.roundRect(-47, -9.5, 20, 6.5, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#141c30';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#7fe8ff';
    ctx.beginPath();
    ctx.ellipse(-47, -6.2, 1.8, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hull.
  const hull = ctx.createLinearGradient(0, -14, 0, 14);
  hull.addColorStop(0, '#f6faff');
  hull.addColorStop(0.45, '#c3cfe4');
  hull.addColorStop(1, '#6f81a6');
  ctx.fillStyle = hull;
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(47, 0);
  ctx.bezierCurveTo(35, -5, 22, -9, 6, -11);
  ctx.lineTo(-18, -13);
  ctx.lineTo(-37, -9);
  ctx.lineTo(-43, -4);
  ctx.lineTo(-43, 4);
  ctx.lineTo(-37, 9);
  ctx.lineTo(-18, 13);
  ctx.lineTo(6, 11);
  ctx.bezierCurveTo(22, 9, 35, 5, 47, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Panel lines and the amber spine stripe.
  ctx.strokeStyle = 'rgba(30,45,80,0.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(6, -11);
  ctx.lineTo(6, 11);
  ctx.moveTo(-18, -13);
  ctx.lineTo(-18, 13);
  ctx.moveTo(-30, -10);
  ctx.lineTo(-30, 10);
  ctx.stroke();
  ctx.fillStyle = '#ffae38';
  ctx.beginPath();
  ctx.moveTo(40, -1.6);
  ctx.lineTo(-33, -3);
  ctx.lineTo(-33, 3);
  ctx.lineTo(40, 1.6);
  ctx.closePath();
  ctx.fill();

  // Canopy.
  const glass = ctx.createLinearGradient(0, -5, 0, 5);
  glass.addColorStop(0, '#6aa6f0');
  glass.addColorStop(1, '#0b1b3a');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(9, 0, 11, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(11, -2, 5, 1.4, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // The lantern lens at the nose.
  const lens = ctx.createRadialGradient(36, 0, 0, 36, 0, 6);
  lens.addColorStop(0, '#fffbe0');
  lens.addColorStop(0.5, '#ffc255');
  lens.addColorStop(1, '#b8651a');
  ctx.fillStyle = lens;
  ctx.beginPath();
  ctx.arc(36, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1;
  ctx.stroke();
  return canvas;
}

/** A glow: a soft additive disc at (x, y). */
function glow(ctx, x, y, radius, r, g, b, alpha) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
  gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** One engine flame cone behind a nacelle: length in design units, hot white core into orange or blue. */
function flame(ctx, y, length, boosting) {
  const gradient = ctx.createLinearGradient(-47, 0, -47 - length, 0);
  gradient.addColorStop(0, boosting ? 'rgba(255,255,255,0.95)' : 'rgba(255,248,214,0.95)');
  gradient.addColorStop(0.3, boosting ? 'rgba(120,190,255,0.8)' : 'rgba(255,170,60,0.8)');
  gradient.addColorStop(1, boosting ? 'rgba(70,110,255,0)' : 'rgba(255,90,20,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(-47, y - 2.6);
  ctx.lineTo(-47 - length, y);
  ctx.lineTo(-47, y + 2.6);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draw the ship at screen point (x, y), `scale` screen pixels per world unit. `state` carries what to
 * show: burn (the engines' last step), scanning (the lens glows blue-white), time (for the blinking lights).
 */
export function drawShip(ctx, ship, x, y, scale, state) {
  if (!sprite) sprite = paintHull();
  const k = (SHIP.length / DESIGN_LENGTH) * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ship.angle);
  ctx.scale(k, k);
  ctx.translate(2, 0);
  const burn = state.burn;
  ctx.globalCompositeOperation = 'lighter';
  if (burn.thrusting) {
    const length = (burn.boosting ? 54 : 24) * (0.75 + 0.25 * Math.sin(state.time * 55)) * (0.4 + 0.6 * Math.min(1, burn.power * 2));
    flame(ctx, -6.2, length, burn.boosting);
    flame(ctx, 6.2, length, burn.boosting);
    glow(ctx, -50, 0, burn.boosting ? 40 : 26, burn.boosting ? 120 : 255, burn.boosting ? 180 : 160, burn.boosting ? 255 : 70, 0.7);
  } else if (burn.retro) {
    glow(ctx, 32, -9, 11, 190, 220, 255, 0.9);
    glow(ctx, 32, 9, 11, 190, 220, 255, 0.9);
  }
  ctx.globalCompositeOperation = 'source-over';
  // The sprite canvas spans SPRITE_SIZE * 88 / length design units (it was painted at length / 88 px per unit).
  const span = (SPRITE_SIZE * DESIGN_LENGTH) / SHIP.length;
  ctx.drawImage(sprite, -span / 2, -span / 2, span, span);
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.65 + 0.35 * Math.sin(state.time * 3.4);
  if (state.scanning) glow(ctx, 36, 0, 34, 150, 235, 255, 0.95);
  else glow(ctx, 36, 0, 17, 255, 190, 80, 0.5 * pulse);
  // Running lights: red on the upper wingtip, green on the lower, blinking out of step.
  const blink = Math.sin(state.time * 5) > 0.2 ? 1 : 0.15;
  glow(ctx, -37, -38, 7, 255, 70, 70, 0.9 * blink);
  glow(ctx, -37, 38, 7, 70, 255, 130, 0.9 * (1.15 - blink));
  ctx.restore();
}
