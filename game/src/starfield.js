// The sky behind everything: one painted nebula per ring of the map (crossfaded as the ship moves
// outward), three layers of stars at different depths, and a layer of near dust that streaks when the
// ship is fast. All of it is seeded and tiles seamlessly, so the sky never ends.
import { TIERS, VIEW } from './config.js';
import { createRng } from './rng.js';

const TILE_W = 1600;
const TILE_H = 900;
const STAR_COLOURS = ['#ffffff', '#cfe4ff', '#fff1cf', '#ffd6c4', '#bfe0ff', '#ffffff'];

function paintNebula(rng, hue) {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 450;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = `hsl(${hue}, 55%, 3.5%)`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'lighter';
  const blob = (x, y, radius, h, saturation, lightness, alpha) => {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const cx = x + dx * canvas.width;
        const cy = y + dy * canvas.height;
        if (cx < -radius || cx > canvas.width + radius || cy < -radius || cy > canvas.height + radius) continue;
        const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        gradient.addColorStop(0, `hsla(${h}, ${saturation}%, ${lightness}%, ${alpha})`);
        gradient.addColorStop(0.55, `hsla(${h}, ${saturation}%, ${lightness * 0.8}%, ${alpha * 0.4})`);
        gradient.addColorStop(1, `hsla(${h}, ${saturation}%, ${lightness}%, 0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      }
    }
  };
  for (let index = 0; index < 15; index += 1) {
    blob(rng.range(0, canvas.width), rng.range(0, canvas.height), rng.range(80, 230), hue + rng.range(-34, 34), rng.range(50, 85), rng.range(28, 52), rng.range(0.06, 0.15));
  }
  // Brighter knots inside the clouds.
  for (let index = 0; index < 7; index += 1) {
    blob(rng.range(0, canvas.width), rng.range(0, canvas.height), rng.range(30, 80), hue + rng.range(-20, 40), 70, rng.range(55, 72), rng.range(0.08, 0.16));
  }
  return canvas;
}

function makeLayer(rng, count, depth, sizes) {
  const stars = [];
  for (let index = 0; index < count; index += 1) {
    stars.push({ x: rng.range(0, TILE_W), y: rng.range(0, TILE_H), size: rng.range(sizes[0], sizes[1]), colour: rng.pick(STAR_COLOURS), phase: rng.range(0, 6.28), twinkle: rng.range(0.5, 2.2), shine: rng.range(0.45, 1) });
  }
  return { stars, depth };
}

export function createStarfield(seed) {
  const rng = createRng(seed ^ 0x57a4);
  return {
    nebulae: TIERS.map((tier, index) => paintNebula(rng.fork(`nebula${index}`), tier.hue)),
    layers: [makeLayer(rng, 170, 0.05, [0.8, 1.5]), makeLayer(rng, 110, 0.12, [1, 2]), makeLayer(rng, 70, 0.26, [1.4, 2.6]), makeLayer(rng, 36, 0.8, [1.1, 1.9])],
  };
}

function wrap(value, size) {
  return ((value % size) + size) % size;
}

function drawNebula(ctx, canvas, cam, alpha) {
  if (alpha <= 0.01) return;
  const w = VIEW.width * 1.3;
  const h = VIEW.height * 1.3;
  const scale = w / canvas.width;
  const tileW = canvas.width * scale;
  const tileH = canvas.height * scale;
  const offsetX = -wrap(cam.x * 0.02, tileW);
  const offsetY = -wrap(cam.y * 0.02, tileH);
  ctx.globalAlpha = alpha;
  for (let x = offsetX; x < VIEW.width; x += tileW) {
    for (let y = offsetY; y < VIEW.height; y += tileH) ctx.drawImage(canvas, x, y, tileW, tileH);
  }
  ctx.globalAlpha = 1;
}

/** Paint the whole background for the camera's view; `ship` gives the ring (for the nebula) and the speed (for streaks). */
export function drawStarfield(ctx, field, cam, ship, time) {
  ctx.fillStyle = '#02040c';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const distance = Math.hypot(ship.x, ship.y);
  let tier = 0;
  for (let index = 1; index < TIERS.length; index += 1) if (distance >= TIERS[index].from - 1800) tier = index;
  const next = Math.min(TIERS.length - 1, tier + 1);
  const blend = tier === next ? 0 : Math.max(0, Math.min(1, (distance - (TIERS[next].from - 1800 - 2400)) / 4200));
  drawNebula(ctx, field.nebulae[tier], cam, 1 - blend * 0.85);
  if (blend > 0) drawNebula(ctx, field.nebulae[next], cam, blend);

  const speed = Math.hypot(ship.vx, ship.vy);
  const streak = Math.max(0, Math.min(1, (speed - 280) / 600));
  const heading = speed > 1 ? Math.atan2(ship.vy, ship.vx) : 0;
  for (const layer of field.layers) {
    const px = cam.x * layer.depth;
    const py = cam.y * layer.depth;
    for (const star of layer.stars) {
      const x = wrap(star.x - px, TILE_W) - (TILE_W - VIEW.width) / 2;
      const y = wrap(star.y - py, TILE_H) - (TILE_H - VIEW.height) / 2;
      if (x < -20 || x > VIEW.width + 20 || y < -20 || y > VIEW.height + 20) continue;
      const flicker = 0.72 + 0.28 * Math.sin(time * star.twinkle + star.phase);
      ctx.globalAlpha = star.shine * flicker;
      ctx.fillStyle = star.colour;
      if (streak > 0.05 && layer.depth > 0.1) {
        const length = streak * layer.depth * 150;
        ctx.strokeStyle = star.colour;
        ctx.lineWidth = star.size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(heading) * length, y - Math.sin(heading) * length);
        ctx.stroke();
      } else if (star.size > 1.9) {
        ctx.fillRect(x - star.size * 0.5, y - star.size * 0.5, star.size, star.size);
        ctx.globalAlpha *= 0.28;
        ctx.fillRect(x - star.size * 1.6, y - 0.4, star.size * 3.2, 0.8);
        ctx.fillRect(x - 0.4, y - star.size * 1.6, 0.8, star.size * 3.2);
      } else {
        ctx.fillRect(x, y, star.size, star.size);
      }
    }
  }
  ctx.globalAlpha = 1;
}
