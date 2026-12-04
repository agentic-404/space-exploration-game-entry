// Everything in the sky that is not a painted planet: stars, black holes, belts and their rocks,
// wrecks, relays, depots, Lantern Station and the Lantern Gate. Each draws itself at a screen point
// and scale, so the world view, the chart cards and the title screen can all reuse them.
import { createRng } from './rng.js';

const TAU = Math.PI * 2;

function glow(ctx, x, y, radius, rgb, alpha) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`);
  gradient.addColorStop(0.4, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * 0.35})`);
  gradient.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

const STAR_COLOURS = { gold: [255, 214, 120], red: [255, 120, 80], blue: [150, 190, 255] };

/** A star: a white-hot disc, layered corona and long soft spikes that slowly turn. */
export function drawStar(ctx, poi, x, y, scale, time) {
  const radius = poi.r * scale;
  const rgb = STAR_COLOURS[poi.biome] ?? STAR_COLOURS.gold;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, radius * 4.2, rgb, 0.22);
  glow(ctx, x, y, radius * 2.3, rgb, 0.4);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 0.03 + poi.seed);
  for (let index = 0; index < 4; index += 1) {
    ctx.rotate(Math.PI / 4);
    const spike = ctx.createLinearGradient(-radius * 3.2, 0, radius * 3.2, 0);
    spike.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    spike.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.28)`);
    spike.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    ctx.fillStyle = spike;
    ctx.fillRect(-radius * 3.2, -radius * 0.04, radius * 6.4, radius * 0.08);
  }
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
  const disc = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius);
  disc.addColorStop(0, '#ffffff');
  disc.addColorStop(0.7, `rgb(${Math.min(255, rgb[0] + 20)},${Math.min(255, rgb[1] + 30)},${Math.min(255, rgb[2] + 40)})`);
  disc.addColorStop(1, `rgb(${rgb[0]},${Math.round(rgb[1] * 0.75)},${Math.round(rgb[2] * 0.6)})`);
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** A black hole: a lensed ring of light, a turning accretion disc and a black centre. */
export function drawBlackHole(ctx, poi, x, y, scale, time) {
  const radius = poi.r * scale;
  const disk = poi.diskRadius * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, disk * 1.5, [255, 150, 70], 0.2);
  ctx.rotate(-0.35);
  for (let index = 0; index < 14; index += 1) {
    const t = index / 13;
    const reach = radius * 1.35 + (disk - radius * 1.35) * t;
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.rotate(time * (0.7 - t * 0.5) + index);
    ctx.strokeStyle = `rgba(255,${Math.round(230 - t * 120)},${Math.round(190 - t * 150)},${0.5 * (1 - t) + 0.06})`;
    ctx.lineWidth = Math.max(1.5, (disk / 60) * (1 - t * 0.5));
    ctx.beginPath();
    ctx.arc(0, 0, reach, 0.1, 1.9 + (index % 3) * 0.8);
    ctx.arc(0, 0, reach, 3.3, 5.0 + (index % 4) * 0.35);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(0.35);
  ctx.strokeStyle = 'rgba(255,224,170,0.95)';
  ctx.lineWidth = Math.max(2, radius * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** The shape of one rock: a lumpy polygon from its seed, as unit-radius offsets. */
function rockShape(rock) {
  if (rock.shape) return rock.shape;
  const rng = createRng(rock.seed);
  const points = [];
  const count = rng.int(8, 11);
  for (let index = 0; index < count; index += 1) points.push([Math.cos((index / count) * TAU), Math.sin((index / count) * TAU), rng.range(0.72, 1.12)]);
  rock.shape = points;
  rock.tint = rng.range(0, 1);
  return points;
}

/** A belt: a haze of dust and every rock still in it, lit from the upper left. */
export function drawBelt(ctx, poi, x, y, scale, time, view) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, poi.r * scale * 1.15, [150, 120, 90], 0.12);
  ctx.globalCompositeOperation = 'source-over';
  for (const rock of poi.rocks) {
    if (rock.mined) continue;
    const rx = x + rock.x * scale;
    const ry = y + rock.y * scale;
    const radius = rock.r * scale;
    if (rx < -radius - 10 || rx > view.width + radius + 10 || ry < -radius - 10 || ry > view.height + radius + 10) continue;
    const shape = rockShape(rock);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(time * rock.spin + rock.seed);
    ctx.beginPath();
    shape.forEach(([ux, uy, k], index) => (index === 0 ? ctx.moveTo(ux * k * radius, uy * k * radius) : ctx.lineTo(ux * k * radius, uy * k * radius)));
    ctx.closePath();
    const shade = ctx.createLinearGradient(-radius, -radius, radius, radius);
    const base = rock.crystal ? [150, 120, 210] : [150 + 40 * rock.tint, 128 + 30 * rock.tint, 108 + 24 * rock.tint];
    shade.addColorStop(0, `rgb(${Math.round(base[0] * 1.15)},${Math.round(base[1] * 1.15)},${Math.round(base[2] * 1.15)})`);
    shade.addColorStop(1, `rgb(${Math.round(base[0] * 0.38)},${Math.round(base[1] * 0.38)},${Math.round(base[2] * 0.42)})`);
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(20,16,12,0.7)';
    ctx.stroke();
    if (rock.crystal) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, 0, 0, radius * 1.6, [200, 140, 255], 0.35 + 0.15 * Math.sin(time * 3 + rock.seed));
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }
  ctx.restore();
}

/** A wreck: a broken hull in three pieces, a blinking beacon and a trail of debris. */
export function drawDerelict(ctx, poi, x, y, scale, time) {
  const s = poi.r * scale * 0.9;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.5 + time * 0.03);
  const pieces = [
    { dx: -0.9, dy: -0.1, w: 1.5, h: 0.55, tilt: -0.08 },
    { dx: 0.7, dy: 0.15, w: 1.0, h: 0.5, tilt: 0.2 },
    { dx: 1.7, dy: -0.35, w: 0.45, h: 0.3, tilt: 0.7 },
  ];
  for (const piece of pieces) {
    ctx.save();
    ctx.translate(piece.dx * s, piece.dy * s);
    ctx.rotate(piece.tilt);
    const hull = ctx.createLinearGradient(0, -piece.h * s, 0, piece.h * s);
    hull.addColorStop(0, '#8d97aa');
    hull.addColorStop(1, '#2c3445');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-piece.w * s * 0.5, -piece.h * s * 0.5);
    ctx.lineTo(piece.w * s * 0.5, -piece.h * s * 0.38);
    ctx.lineTo(piece.w * s * 0.42, piece.h * s * 0.5);
    ctx.lineTo(-piece.w * s * 0.5, piece.h * s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#141a26';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const blink = Math.sin(time * 2.4) > 0.6 ? 1 : 0.2;
  glow(ctx, x, y, 22 * Math.max(0.6, scale) + 8, [255, 90, 70], 0.8 * blink);
  ctx.restore();
}

/** A whisper relay: a slim spire with a ring that breathes outward in magenta and white. */
export function drawRelay(ctx, poi, x, y, scale, time) {
  const s = poi.r * scale;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, s * 3.2, [255, 110, 220], 0.22);
  for (let index = 0; index < 3; index += 1) {
    const phase = ((time * 0.45 + index / 3) % 1);
    ctx.strokeStyle = `rgba(255,150,235,${0.7 * (1 - phase)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, s * (0.8 + phase * 2.6), 0, TAU);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.translate(x, y);
  ctx.rotate(time * 0.15);
  const spire = ctx.createLinearGradient(-s * 0.3, 0, s * 0.3, 0);
  spire.addColorStop(0, '#59638a');
  spire.addColorStop(0.5, '#e9edff');
  spire.addColorStop(1, '#46507a');
  ctx.fillStyle = spire;
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.15);
  ctx.lineTo(s * 0.26, 0);
  ctx.lineTo(0, s * 1.15);
  ctx.lineTo(-s * 0.26, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1c2340';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = '#ff9ae8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.8, s * 0.22, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Lantern Station: a slowly turning ring with spokes, lit windows and a bright dock mouth. */
export function drawStation(ctx, poi, x, y, scale, time) {
  const s = poi.r * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, s * 2.6, [255, 196, 110], 0.22);
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(time * 0.05);
  const ring = ctx.createLinearGradient(-s, -s, s, s);
  ring.addColorStop(0, '#dfe7f7');
  ring.addColorStop(1, '#5b6b8f');
  ctx.strokeStyle = ring;
  ctx.lineWidth = s * 0.26;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.9, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.03, 0, TAU);
  ctx.arc(0, 0, s * 0.77, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#9fb0d4';
  ctx.lineWidth = s * 0.07;
  for (let index = 0; index < 4; index += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(s * 0.78, 0);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd98a';
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * TAU;
    ctx.fillRect(Math.cos(angle) * s * 0.9 - s * 0.03, Math.sin(angle) * s * 0.9 - s * 0.03, s * 0.06, s * 0.06);
  }
  ctx.restore();
  const hub = ctx.createRadialGradient(x - s * 0.1, y - s * 0.1, 0, x, y, s * 0.34);
  hub.addColorStop(0, '#ffffff');
  hub.addColorStop(1, '#8da0c8');
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(x, y, s * 0.3, 0, TAU);
  ctx.fill();
  // The lantern on top: a steady amber beacon.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, s * 0.9, [255, 190, 90], 0.55 + 0.15 * Math.sin(time * 2));
  ctx.restore();
}

/** A fuel depot: a squat platform with two tanks and a beacon. */
export function drawDepot(ctx, poi, x, y, scale, time) {
  const s = poi.r * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, s * 2.4, [255, 150, 60], 0.2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(0.3);
  ctx.fillStyle = '#6a7794';
  ctx.fillRect(-s * 1.1, -s * 0.12, s * 2.2, s * 0.24);
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-s * 1.1, -s * 0.12, s * 2.2, s * 0.24);
  for (const dx of [-0.6, 0.6]) {
    const tank = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
    tank.addColorStop(0, '#ffb25a');
    tank.addColorStop(1, '#a8501a');
    ctx.fillStyle = tank;
    ctx.beginPath();
    ctx.roundRect(dx * s - s * 0.28, -s * 0.5, s * 0.56, s, s * 0.22);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y - s * 0.75, s * 0.8, [255, 210, 120], 0.5 + 0.4 * Math.sin(time * 3));
  ctx.restore();
}

/** The Lantern Gate: a vast ring of pale stone with a dark, shimmering mouth, runes lighting in a circle. */
export function drawGate(ctx, poi, x, y, scale, time, awake) {
  const s = poi.r * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, s * 3, awake ? [255, 220, 150] : [140, 160, 255], awake ? 0.38 : 0.2);
  ctx.globalCompositeOperation = 'source-over';
  const stone = ctx.createLinearGradient(-s, -s, s, s);
  stone.addColorStop(0, '#e8ecf8');
  stone.addColorStop(1, '#6a7396');
  ctx.strokeStyle = stone;
  ctx.lineWidth = s * 0.3;
  ctx.beginPath();
  ctx.arc(0, 0, s, 0, TAU);
  ctx.stroke();
  const mouth = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.85);
  mouth.addColorStop(0, awake ? 'rgba(255,240,200,0.9)' : 'rgba(10,14,40,0.9)');
  mouth.addColorStop(1, awake ? 'rgba(255,170,90,0.2)' : 'rgba(60,70,160,0.25)');
  ctx.fillStyle = mouth;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.85, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * TAU;
    const lit = (Math.sin(time * 1.6 - index * 0.55) + 1) / 2;
    ctx.fillStyle = `rgba(255,${Math.round(190 + 50 * lit)},${Math.round(110 + 80 * lit)},${0.25 + 0.7 * lit})`;
    ctx.fillRect(Math.cos(angle) * s - s * 0.04, Math.sin(angle) * s - s * 0.04, s * 0.08, s * 0.08);
  }
  ctx.restore();
}

/** An asteroid-free dust ring round a planet or gas giant: `half` is 'back' (behind the planet) or 'front'. */
export function drawRing(ctx, poi, x, y, scale, half) {
  const inner = poi.r * (poi.kind === 'gas' ? 1.5 : 1.45) * scale;
  const outer = poi.r * (poi.kind === 'gas' ? 2.2 : 2.0) * scale;
  const palette = poi.kind === 'gas' ? ['rgba(235,214,176,', 'rgba(180,150,110,'] : ['rgba(220,226,240,', 'rgba(150,160,190,'];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(poi.ringTilt);
  ctx.beginPath();
  if (half === 'back') ctx.rect(-outer * 1.2, -outer * 1.2, outer * 2.4, outer * 1.2);
  else ctx.rect(-outer * 1.2, 0, outer * 2.4, outer * 1.2);
  ctx.clip();
  ctx.scale(1, 0.26);
  const bands = [
    [0.0, 0.18, 0.38],
    [0.2, 0.34, 0.2],
    [0.38, 0.62, 0.55],
    [0.64, 0.74, 0.14],
    [0.76, 1.0, 0.4],
  ];
  for (let index = 0; index < bands.length; index += 1) {
    const [from, to, alpha] = bands[index];
    const middle = inner + (outer - inner) * ((from + to) / 2);
    ctx.strokeStyle = `${palette[index % 2]}${alpha})`;
    ctx.lineWidth = (outer - inner) * (to - from);
    ctx.beginPath();
    ctx.arc(0, 0, middle, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
