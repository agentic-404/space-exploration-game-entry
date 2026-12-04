// Draws the sky as the pilot sees it: the starfield, every body in view with its label, scan pulses,
// particles, mining and analysis beams, the ship with its predicted drift line, off-screen arrows to
// signals, and the screen-edge warnings. Reads the game state, never changes it.
import { COLORS, SHIP, VIEW } from './config.js';
import { onScreen, toScreenX, toScreenY } from './camera.js';
import { drawStarfield } from './starfield.js';
import { atmosphereOf, getPlanetSprite } from './planet-art.js';
import { drawBelt, drawBlackHole, drawDepot, drawDerelict, drawGate, drawRelay, drawRing, drawStar, drawStation } from './body-art.js';
import { drawShip } from './ship-art.js';
import { gravityAt, integrateShip, speedOf } from './ship.js';
import { text } from './ui-kit.js';
import { isNamed, kindLabel } from './discoveries.js';
import { targetOf } from './game.js';

const TAU = Math.PI * 2;

/** Colour of a body's marker (arrows, radar, chart) by what it is. */
export function markerColor(poi) {
  switch (poi.kind) {
    case 'station': return '#ffffff';
    case 'depot': return '#ffa94d';
    case 'relay': return COLORS.relay;
    case 'gate': return '#fff1b0';
    case 'derelict': return '#b4bccc';
    case 'star': return '#ffd36b';
    case 'hole': return '#ff9a5a';
    case 'belt': return '#c9a27a';
    case 'gas': return '#ffcf8a';
    default: return '#8fd3ff';
  }
}

function halo(ctx, x, y, inner, outer, rgb, alpha) {
  const gradient = ctx.createRadialGradient(x, y, inner, x, y, outer);
  gradient.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`);
  gradient.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, outer, 0, TAU);
  ctx.fill();
}

/** One body at a screen point and scale: the same drawing the world view, the cards and the title use. */
export function drawBodyAt(ctx, poi, x, y, scale, time, game) {
  switch (poi.kind) {
    case 'star': drawStar(ctx, poi, x, y, scale, time); break;
    case 'hole': drawBlackHole(ctx, poi, x, y, scale, time); break;
    case 'belt': drawBelt(ctx, poi, x, y, scale, time, VIEW); break;
    case 'derelict': drawDerelict(ctx, poi, x, y, scale, time); break;
    case 'relay': drawRelay(ctx, poi, x, y, scale, time); break;
    case 'station': drawStation(ctx, poi, x, y, scale, time); break;
    case 'depot': drawDepot(ctx, poi, x, y, scale, time); break;
    case 'gate': drawGate(ctx, poi, x, y, scale, time, game ? game.fragments >= 4 : false); break;
    default: {
      const radius = poi.r * scale;
      const atmosphere = atmosphereOf(poi);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, x, y, radius * 0.92, radius * 1.3, atmosphere.color, 0.38 * atmosphere.strength);
      ctx.restore();
      if (poi.rings) drawRing(ctx, poi, x, y, scale, 'back');
      ctx.drawImage(getPlanetSprite(poi), x - radius, y - radius, radius * 2, radius * 2);
      if (poi.rings) drawRing(ctx, poi, x, y, scale, 'front');
    }
  }
}

const DRAW_ORDER = { star: 0, hole: 0, belt: 1, gas: 2, planet: 3, moon: 4, derelict: 5, relay: 5, depot: 5, station: 5, gate: 5 };

function drawMoonOrbits(ctx, game, cam) {
  ctx.save();
  ctx.setLineDash([3, 9]);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(150,185,255,0.14)';
  for (const poi of game.world.pois) {
    if (poi.parent === null) continue;
    const parent = game.world.byId.get(poi.parent);
    if (!onScreen(cam, parent.x, parent.y, poi.orbitRadius + 100, 0)) continue;
    ctx.beginPath();
    ctx.arc(toScreenX(cam, parent.x), toScreenY(cam, parent.y), poi.orbitRadius * cam.zoom, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** The amber band of a gas giant where the scoop works, shown when the ship is near. */
function drawSkimBand(ctx, game, cam, poi, x, y) {
  const ship = game.ship;
  if (Math.hypot(ship.x - poi.x, ship.y - poi.y) > poi.r * 4) return;
  ctx.save();
  ctx.setLineDash([10, 10]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(255,190,90,${game.harvest.skimming ? 0.8 : 0.32})`;
  ctx.beginPath();
  ctx.arc(x, y, poi.r * 1.5 * cam.zoom, 0, TAU);
  ctx.stroke();
  ctx.restore();
  // The label sits on the band at the point nearest the ship, where the pilot is looking.
  const toward = Math.atan2(ship.y - poi.y, ship.x - poi.x);
  const lx = x + Math.cos(toward) * poi.r * 1.5 * cam.zoom;
  const ly = y + Math.sin(toward) * poi.r * 1.5 * cam.zoom;
  if (lx > 380 && lx < 900 && ly > 170 && ly < 480) text(ctx, 'FUEL SKIM ZONE', lx, ly - 10, { size: 14, weight: 800, color: '#ffcf8a', align: 'center', spacing: 2, shadow: true, alpha: 0.9 });
}

function drawLabel(ctx, game, cam, poi, x, y, radius) {
  if (poi.level < 1) return;
  const target = poi.id === game.nav.targetId;
  let ly = y - radius - 16;
  if (radius > 150) {
    // A big body: the label sits on its face, toward the middle of the screen, clear of the panels.
    const dx = VIEW.width / 2 - x;
    const dy = VIEW.height / 2 - y;
    const d = Math.hypot(dx, dy) || 1;
    const inset = Math.min(d, radius * 0.55);
    x = Math.max(340, Math.min(940, x + (dx / d) * inset));
    ly = Math.max(200, Math.min(420, y + (dy / d) * inset));
    if (Math.hypot(x - toScreenX(cam, poi.x), ly - toScreenY(cam, poi.y)) > radius * 0.92) return;
  } else if (ly < 74) ly = Math.min(y - 8, VIEW.height - 250);
  if (x < 40 || x > VIEW.width - 40 || ly > VIEW.height - 120) return;
  const distance = Math.max(0, Math.hypot(poi.x - game.ship.x, poi.y - game.ship.y) - poi.r);
  if (!isNamed(poi)) {
    text(ctx, `? UNKNOWN SIGNAL · ${Math.round(distance).toLocaleString('en-US')} km`, x, ly, { size: 17, weight: 700, color: COLORS.signal, align: 'center', shadow: true, spacing: 0.5 });
    return;
  }
  text(ctx, poi.name, x, ly - 20, { size: 21, weight: 800, color: target ? '#ffffff' : COLORS.ink, align: 'center', shadow: true });
  text(ctx, `${kindLabel(poi)} · ${Math.round(distance).toLocaleString('en-US')} km`, x, ly, { size: 15, weight: 700, color: markerColor(poi), align: 'center', shadow: true, spacing: 1 });
}

function drawTargetBracket(ctx, poi, x, y, radius, time) {
  const reach = Math.max(radius + 22, 40) + 3 * Math.sin(time * 4);
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.9;
  const arm = Math.min(24, reach * 0.4);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(x + sx * reach, y + sy * (reach - arm));
    ctx.lineTo(x + sx * reach, y + sy * reach);
    ctx.lineTo(x + sx * (reach - arm), y + sy * reach);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Arrows on a ring round the ship toward known bodies that are out of view (the HUD panels never hide
 * the middle of the screen); the target's arrow is large and carries its name and distance.
 */
function drawEdgeArrows(ctx, game, cam) {
  const target = targetOf(game);
  const originX = toScreenX(cam, game.ship.x);
  const originY = toScreenY(cam, game.ship.y);
  for (const poi of game.world.pois) {
    if (poi.level < 1 || poi.kind === 'moon') continue;
    const isTarget = target !== null && poi.id === target.id;
    const distance = Math.hypot(poi.x - game.ship.x, poi.y - game.ship.y);
    if (!isTarget && distance > 7000) continue;
    if (onScreen(cam, poi.x, poi.y, poi.r, -30)) continue;
    const angle = Math.atan2(poi.y - game.ship.y, poi.x - game.ship.x);
    const reach = isTarget ? 150 : 128;
    const ax = originX + Math.cos(angle) * reach;
    const ay = originY + Math.sin(angle) * reach;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = isTarget ? '#ffffff' : markerColor(poi);
    ctx.globalAlpha = isTarget ? 1 : 0.7;
    const size = isTarget ? 15 : 10;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, -size * 0.8);
    ctx.lineTo(-size * 0.3, 0);
    ctx.lineTo(-size * 0.7, size * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (isTarget) {
      const side = Math.cos(angle) >= 0 ? 1 : -1;
      text(ctx, `${isNamed(poi) ? poi.name : 'SIGNAL'} · ${Math.round(distance).toLocaleString('en-US')} km`, ax + side * 24, ay + 6, { size: 17, weight: 800, align: side > 0 ? 'left' : 'right', shadow: true });
    }
  }
}

/** The drift line: where the ship goes if it stops burning, dots further apart where it is faster. */
function drawDriftLine(ctx, game, cam) {
  const ship = game.ship;
  if (speedOf(ship) < 30 || game.status !== 'flying') return;
  const ghost = { x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy, angle: ship.angle, angVel: 0, fuel: 0 };
  const idle = { turn: 0, thrust: 0, boost: false, retro: false };
  ctx.save();
  let dotted = 0;
  for (let step = 0; step < 90; step += 1) {
    integrateShip(ghost, idle, 0.06, game.sources, game.specs);
    dotted += 1;
    if (dotted % 2 !== 0) continue;
    const alpha = 0.75 * (1 - step / 90);
    const px = toScreenX(cam, ghost.x);
    const py = toScreenY(cam, ghost.y);
    if (px < -20 || px > VIEW.width + 20 || py < -20 || py > VIEW.height + 20) continue;
    ctx.fillStyle = `rgba(150,225,255,${alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, 2.6 * (1 - step / 140), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawRings(ctx, game, cam) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const ring of game.fx.rings) {
    const x = toScreenX(cam, ring.x);
    const y = toScreenY(cam, ring.y);
    const t = ring.radius / ring.maxRadius;
    const fade = Math.pow(1 - t, 0.8);
    const radius = ring.radius * cam.zoom;
    const rgb = ring.color;
    ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.09 * fade})`;
    ctx.lineWidth = ring.width * 7 * cam.zoom;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.85 * fade})`;
    ctx.lineWidth = ring.width * Math.max(0.5, cam.zoom);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, game, cam) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const particle of game.fx.particles) {
    const x = toScreenX(cam, particle.x);
    const y = toScreenY(cam, particle.y);
    if (x < -20 || x > VIEW.width + 20 || y < -20 || y > VIEW.height + 20) continue;
    const life = particle.life / particle.max;
    const radius = Math.max(0.6, particle.size * Math.max(0.6, cam.zoom));
    ctx.fillStyle = `rgba(${particle.color[0]},${particle.color[1]},${particle.color[2]},${particle.alpha * life * 0.8})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBeams(ctx, game, cam, time) {
  const beam = game.fx.beam;
  if (beam) {
    const x1 = toScreenX(cam, beam.x1);
    const y1 = toScreenY(cam, beam.y1);
    const x2 = toScreenX(cam, beam.x2);
    const y2 = toScreenY(cam, beam.y2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,120,40,0.35)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,${200 + 40 * Math.sin(time * 40)},140,0.95)`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
  const rock = game.harvest.rock;
  if (rock && game.harvest.progress > 0.02) {
    const x = toScreenX(cam, rock.x);
    const y = toScreenY(cam, rock.y);
    ring(ctx, x, y, rock.rock.r * cam.zoom + 10, game.harvest.progress, '#ffb066');
  }
}

/** A progress ring: an arc from the top, clockwise, over a faint full circle. */
function ring(ctx, x, y, radius, fraction, color) {
  ctx.save();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, fraction));
  ctx.stroke();
  ctx.restore();
}

function drawAnalysis(ctx, game, cam) {
  const scan = game.scan;
  if (scan.focusId === null) return;
  const poi = game.world.byId.get(scan.focusId);
  const x = toScreenX(cam, poi.x);
  const y = toScreenY(cam, poi.y);
  const radius = poi.r * cam.zoom + 14;
  if (scan.progress > 0.01) {
    ring(ctx, x, y, radius, scan.progress, '#7fffe6');
    const readoutX = Math.max(400, Math.min(880, x));
    const readoutY = Math.max(190, Math.min(440, y + radius + 24));
    text(ctx, `ANALYZING ${Math.round(scan.progress * 100)}%`, readoutX, readoutY, { size: 17, weight: 800, color: '#7fffe6', align: 'center', shadow: true, spacing: 1.5 });
  }
  if (scan.active) {
    const ship = game.ship;
    const sx = toScreenX(cam, ship.x + Math.cos(ship.angle) * 34);
    const sy = toScreenY(cam, ship.y + Math.sin(ship.angle) * 34);
    const angle = Math.atan2(y - sy, x - sx);
    const tx = x - Math.cos(angle) * (poi.r * cam.zoom);
    const ty = y - Math.sin(angle) * (poi.r * cam.zoom);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(sx, sy, tx, ty);
    beam.addColorStop(0, 'rgba(160,255,240,0.9)');
    beam.addColorStop(1, 'rgba(100,200,255,0.25)');
    ctx.strokeStyle = beam;
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 9]);
    ctx.lineDashOffset = -game.time * 120;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();
  }
}

function drawHazardGlow(ctx, game, time) {
  const hazard = game.hazard;
  if (!hazard) return;
  const pulse = 0.75 + 0.25 * Math.sin(time * 9);
  const rgb = hazard.kind === 'heat' ? [255, 90, 30] : hazard.kind === 'tide' ? [200, 60, 255] : [60, 100, 255];
  const gradient = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.28, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  gradient.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  gradient.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.55 * hazard.level * pulse})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function drawFloaters(ctx, game, cam) {
  for (const floater of game.fx.floaters) {
    const lift = floater.age * 46;
    text(ctx, floater.text, toScreenX(cam, floater.x), toScreenY(cam, floater.y) - lift, { size: 22, weight: 900, color: floater.color, align: 'center', shadow: true, alpha: Math.max(0, 1 - floater.age / 1.8) });
  }
}

/** Paint the whole sky for the camera; `field` is the starfield, `time` a steady clock in seconds. */
export function renderWorld(ctx, game, cam, field, time) {
  drawStarfield(ctx, field, cam, game.ship, time);
  drawMoonOrbits(ctx, game, cam);
  const visible = game.world.pois.filter((poi) => onScreen(cam, poi.x, poi.y, poi.kind === 'hole' ? poi.diskRadius : poi.kind === 'star' ? poi.r * 4 : poi.r * (poi.rings ? 2.3 : 1.4), 60));
  visible.sort((a, b) => DRAW_ORDER[a.kind] - DRAW_ORDER[b.kind]);
  for (const poi of visible) drawBodyAt(ctx, poi, toScreenX(cam, poi.x), toScreenY(cam, poi.y), cam.zoom, time, game);
  for (const poi of visible) {
    const x = toScreenX(cam, poi.x);
    const y = toScreenY(cam, poi.y);
    if (poi.kind === 'gas') drawSkimBand(ctx, game, cam, poi, x, y);
    drawLabel(ctx, game, cam, poi, x, y, poi.r * cam.zoom);
    if (poi.id === game.nav.targetId) drawTargetBracket(ctx, poi, x, y, poi.r * cam.zoom, time);
  }
  drawRings(ctx, game, cam);
  drawParticles(ctx, game, cam);
  drawDriftLine(ctx, game, cam);
  drawBeams(ctx, game, cam, time);
  drawAnalysis(ctx, game, cam);
  if (game.status === 'flying') {
    drawShip(ctx, game.ship, toScreenX(cam, game.ship.x), toScreenY(cam, game.ship.y), Math.max(0.85, cam.zoom), { burn: game.ship.burn, scanning: game.scan.active || game.scan.ring !== null, time });
  }
  drawFloaters(ctx, game, cam);
  drawEdgeArrows(ctx, game, cam);
  drawHazardGlow(ctx, game, time);
  if (game.fx.flash > 0.01) {
    ctx.fillStyle = `rgba(255,248,230,${game.fx.flash * 0.4})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
}

/** The known body nearest a click on the playfield, if the click is on or close to it. */
export function pickBody(game, cam, x, y) {
  let best = null;
  let nearest = Infinity;
  for (const poi of game.world.pois) {
    if (poi.level < 1) continue;
    const dx = toScreenX(cam, poi.x) - x;
    const dy = toScreenY(cam, poi.y) - y;
    const d = Math.hypot(dx, dy) - Math.max(poi.r * cam.zoom, 14);
    if (d < 26 && d < nearest) {
      nearest = d;
      best = poi;
    }
  }
  return best;
}
