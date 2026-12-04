// The heads-up display: ship gauges and cargo (top left), radar and region (top right), toasts and
// warnings (top centre), the discovery log (bottom left), the nav computer's route table (bottom
// centre) and the objective (bottom right). Big numbers, high contrast: it has to read at a glance.
import { COLORS, FRAGMENTS_NEEDED, GOODS, SHIP, TIERS, VIEW, tierAt } from './config.js';
import { MODES, MODE_LABEL } from './autopilot.js';
import { analysisFocus } from './scanner.js';
import { missionClock, recentEntries, TONES } from './journal.js';
import { cargoCount, speedOf } from './ship.js';
import { isNamed, kindLabel } from './discoveries.js';
import { markerColor } from './render-world.js';
import { clock, grouped, meter, panel, roundRect, text, textWidth } from './ui-kit.js';
import { targetOf } from './game.js';

const TAU = Math.PI * 2;
const RADAR_RANGE = 6500;

function gauge(ctx, label, y, value, max, color, options = {}) {
  const fraction = max > 0 ? value / max : 0;
  const low = fraction < (options.warn ?? 0.2);
  text(ctx, label, 32, y + 13, { size: 15, weight: 800, color: low ? COLORS.warn : COLORS.dim, spacing: 2 });
  meter(ctx, 96, y, 176, options.height ?? 15, fraction, color, { warn: options.warn ?? 0.2 });
  text(ctx, options.format ? options.format(value) : String(Math.ceil(value)), 338, y + 15, { size: options.big ? 26 : 22, weight: 800, color: low ? COLORS.warn : COLORS.ink, align: 'right', mono: true });
}

function shipPanel(ctx, game, time) {
  const ship = game.ship;
  const specs = game.specs;
  panel(ctx, 16, 16, 340, 232, { title: 'SHIP · WICK' });
  gauge(ctx, 'FUEL', 50, ship.fuel, specs.fuelMax, COLORS.fuel, { big: true, format: (v) => `${Math.ceil(v)}/${specs.fuelMax}` });
  gauge(ctx, 'AIR', 84, ship.air, 100, COLORS.air, { format: (v) => `${Math.ceil(v)}%` });
  gauge(ctx, 'HULL', 114, ship.hull, specs.hullMax, COLORS.hull, { format: (v) => `${Math.ceil(v)}` });
  gauge(ctx, 'LENS', 144, ship.charge, SHIP.chargeMax, COLORS.charge, { height: 11, warn: 0, format: (v) => `${Math.floor(v)}` });
  ctx.fillStyle = 'rgba(140,175,255,0.2)';
  ctx.fillRect(30, 170, 304, 1.5);
  text(ctx, `${grouped(ship.credits)}`, 32, 206, { size: 28, weight: 900, color: COLORS.credit, mono: true });
  text(ctx, 'CR', 36 + textWidth(ctx, grouped(ship.credits), 28, 900, true), 206, { size: 15, weight: 800, color: COLORS.credit, spacing: 1.5 });
  text(ctx, `HOLD ${cargoCount(ship)}/${specs.cargoMax}`, 338, 206, { size: 20, weight: 800, color: cargoCount(ship) >= specs.cargoMax ? COLORS.warn : COLORS.ink, align: 'right', mono: true });
  let x = 32;
  for (const [key, good] of Object.entries(GOODS)) {
    if (ship.cargo[key] <= 0) continue;
    ctx.fillStyle = good.color;
    roundRect(ctx, x, 219, 10, 10, 3);
    ctx.fill();
    text(ctx, `${ship.cargo[key]}`, x + 14, 229, { size: 15, weight: 800, color: COLORS.ink, mono: true });
    x += 44;
  }
  if (ship.data > 0) text(ctx, `DATA +${grouped(ship.data)}`, 338, 229, { size: 15, weight: 800, color: COLORS.data, align: 'right', mono: true });
  if (ship.fuel / specs.fuelMax < 0.2 && Math.sin(time * 8) > 0) {
    ctx.strokeStyle = COLORS.warn;
    ctx.lineWidth = 2;
    roundRect(ctx, 16, 16, 340, 232, 10);
    ctx.stroke();
  }
}

function radarPanel(ctx, game, time) {
  const cx = VIEW.width - 16 - 104;
  const cy = 16 + 130;
  const radius = 84;
  panel(ctx, VIEW.width - 16 - 208, 16, 208, 288, { title: 'RADAR', accent: COLORS.accent });
  text(ctx, `${(RADAR_RANGE / 1000).toFixed(1)}k km`, VIEW.width - 16 - 14, 40, { size: 14, weight: 700, color: COLORS.dim, align: 'right', mono: true });
  const ship = game.ship;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.fillStyle = 'rgba(8,24,44,0.85)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(110,200,255,0.25)';
  ctx.lineWidth = 1;
  for (const k of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * k, 0, TAU);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();
  const sweep = (time * 1.4) % TAU;
  const wedge = ctx.createConicGradient(sweep - 1.1, cx, cy);
  wedge.addColorStop(0, 'rgba(90,220,255,0)');
  wedge.addColorStop(0.17, 'rgba(90,220,255,0.28)');
  wedge.addColorStop(0.175, 'rgba(90,220,255,0)');
  ctx.fillStyle = wedge;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  const target = targetOf(game);
  for (const poi of game.world.pois) {
    if (poi.level < 1) continue;
    const dx = poi.x - ship.x;
    const dy = poi.y - ship.y;
    const distance = Math.hypot(dx, dy);
    const k = Math.min(distance, RADAR_RANGE * 1.02) / RADAR_RANGE;
    const angle = Math.atan2(dy, dx);
    const px = cx + Math.cos(angle) * k * radius * 0.96;
    const py = cy + Math.sin(angle) * k * radius * 0.96;
    const edge = distance > RADAR_RANGE;
    ctx.fillStyle = isNamed(poi) ? markerColor(poi) : COLORS.signal;
    ctx.globalAlpha = edge ? 0.45 : 1;
    const size = poi.kind === 'moon' ? 2.4 : poi.kind === 'gas' || poi.kind === 'star' ? 5 : poi.kind === 'station' || poi.kind === 'depot' ? 4.5 : 3.6;
    ctx.beginPath();
    if (poi.kind === 'relay' || poi.kind === 'gate') {
      ctx.moveTo(px, py - size - 1);
      ctx.lineTo(px + size + 1, py);
      ctx.lineTo(px, py + size + 1);
      ctx.lineTo(px - size - 1, py);
      ctx.closePath();
    } else ctx.arc(px, py, size, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (target && target.id === poi.id) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, size + 4.5 + Math.sin(time * 5), 0, TAU);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,200,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-5, -5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const tier = tierAt(Math.hypot(ship.x, ship.y));
  const right = VIEW.width - 16 - 14;
  const left = VIEW.width - 16 - 208 + 14;
  text(ctx, tier.name, left, 252, { size: 19, weight: 900, color: COLORS.ink, spacing: 1.5 });
  text(ctx, `x${tier.mult}`, right, 252, { size: 19, weight: 900, color: COLORS.credit, align: 'right', mono: true });
  text(ctx, `SPD ${Math.round(speedOf(ship))}`, left, 276, { size: 16, weight: 800, color: COLORS.dim, mono: true });
  text(ctx, `${(Math.hypot(ship.x, ship.y) / 1000).toFixed(1)}k km out`, right, 276, { size: 16, weight: 800, color: COLORS.dim, align: 'right', mono: true });
}

function toastStack(ctx, game) {
  let y = 22;
  for (const toast of game.toasts) {
    const fadeIn = Math.min(1, toast.age / 0.25);
    const fadeOut = Math.min(1, (toast.life - toast.age) / 0.6);
    const alpha = Math.min(fadeIn, fadeOut);
    const width = 560;
    const x = (VIEW.width - width) / 2;
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, x, y - (1 - fadeIn) * 14, width, 56, { accent: toast.color, radius: 14, fill: 'rgba(7,12,28,0.88)' });
    text(ctx, toast.title, x + 20, y + 24 - (1 - fadeIn) * 14, { size: 15, weight: 900, color: toast.color, spacing: 2.4 });
    text(ctx, toast.text, x + 20, y + 46 - (1 - fadeIn) * 14, { size: 19, weight: 700, color: COLORS.ink, maxWidth: width - 40 });
    ctx.restore();
    y += 64;
  }
  return y;
}

function hazardBanner(ctx, game, y, time) {
  const hazard = game.hazard;
  if (!hazard) return;
  const label = hazard.kind === 'heat' ? 'OVERHEATING: PULL AWAY FROM THE STAR' : hazard.kind === 'tide' ? 'TIDAL SHEAR: ESCAPE THE SINGULARITY' : 'OUT OF AIR: HULL FAILING';
  if (Math.sin(time * 9) < -0.3) return;
  const width = 560;
  const x = (VIEW.width - width) / 2;
  roundRect(ctx, x, y, width, 40, 12);
  ctx.fillStyle = 'rgba(120,12,12,0.85)';
  ctx.fill();
  ctx.strokeStyle = '#ff6a6a';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, `⚠ ${label}`, VIEW.width / 2, y + 27, { size: 19, weight: 900, color: '#ffd0d0', align: 'center', spacing: 1 });
}

function logPanel(ctx, game) {
  const height = 218;
  const y = VIEW.height - 16 - height;
  panel(ctx, 16, y, 420, height, { title: 'DISCOVERY LOG', accent: COLORS.data });
  text(ctx, `${game.tally.analyzed} charted · ${missionClock(game.time)}`, 420, y + 24, { size: 14, weight: 700, color: COLORS.dim, align: 'right', mono: true });
  const lines = recentEntries(game, 6);
  lines.forEach((entry, index) => {
    const tone = TONES[entry.tone] ?? TONES.info;
    const row = y + 52 + index * 26.5;
    const age = lines.length - 1 - index;
    const alpha = Math.max(0.55, 1 - age * 0.09);
    text(ctx, tone.icon, 32, row, { size: 17, weight: 900, color: tone.color, alpha });
    text(ctx, entry.text, 54, row, { size: 17, weight: 600, color: entry.tone === 'find' || entry.tone === 'story' ? '#ffffff' : '#c9d6ee', maxWidth: 372, alpha });
  });
}

/** One route row: the cruise mode, the fuel and time the nav computer prices it at, and whether the fuel gets home. */
function routeRow(ctx, x, y, game, mode, summary) {
  const selected = game.nav.mode === mode;
  const plan = summary.plans[mode];
  const verdict = summary.verdicts[mode];
  if (selected) {
    roundRect(ctx, x + 8, y - 20, 384, 28, 7);
    ctx.fillStyle = 'rgba(79,180,255,0.2)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,200,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  text(ctx, MODE_LABEL[mode], x + 20, y, { size: 18, weight: 900, color: selected ? '#ffffff' : COLORS.dim, spacing: 1.5 });
  text(ctx, plan.ok ? `-${Math.ceil(plan.fuel)} fuel` : 'no route', x + 186, y, { size: 18, weight: 800, color: verdict === 'short' ? COLORS.warn : COLORS.fuel, align: 'right', mono: true });
  text(ctx, plan.ok ? clock(plan.seconds) : '--', x + 262, y, { size: 18, weight: 800, color: COLORS.ink, align: 'right', mono: true });
  const label = verdict === 'return' ? '✓ HOME OK' : verdict === 'strand' ? '⚠ NO RETURN' : '✕ SHORT';
  text(ctx, label, x + 382, y, { size: 15, weight: 900, color: verdict === 'return' ? COLORS.good : verdict === 'strand' ? COLORS.fuel : COLORS.warn, align: 'right', spacing: 0.5 });
}

/** The three route rows (ECO, CRUISE, BURN) for a priced trip, the first baseline at `y`. Used by the HUD and the chart. */
export function drawRouteRows(ctx, game, x, y, summary) {
  MODES.forEach((mode, index) => routeRow(ctx, x, y + index * 27, game, mode, summary));
}

/** Height of the nav computer panel (the prompt line sits just above it). */
const NAV_HEIGHT = 200;

function navPanel(ctx, game) {
  const target = targetOf(game);
  const width = 400;
  const height = NAV_HEIGHT;
  const x = (VIEW.width - width) / 2;
  const y = VIEW.height - 16 - height;
  panel(ctx, x, y, width, height, { title: 'NAV COMPUTER', accent: COLORS.fuel });
  const state = game.nav.auto ? (game.nav.arrived ? 'HOLDING STATION' : 'AUTOPILOT ON') : 'HANDS ON';
  text(ctx, state, x + width - 16, y + 24, { size: 14, weight: 900, color: game.nav.auto ? COLORS.good : COLORS.dim, align: 'right', spacing: 1.5 });
  if (target === null) {
    text(ctx, 'NO TARGET SET', x + 20, y + 70, { size: 24, weight: 900, color: COLORS.dim });
    text(ctx, 'SPACE: ping the dark for signals', x + 20, y + 102, { size: 18, weight: 600, color: COLORS.ink });
    text(ctx, 'TAB: pick a signal   M: open the chart', x + 20, y + 128, { size: 18, weight: 600, color: COLORS.ink });
    text(ctx, 'The nav computer prices every route in fuel and time.', x + 20, y + 156, { size: 14, weight: 600, color: COLORS.dim });
    return;
  }
  const distance = Math.max(0, Math.hypot(target.x - game.ship.x, target.y - game.ship.y) - target.r);
  text(ctx, isNamed(target) ? target.name : 'Unknown signal', x + 20, y + 54, { size: 23, weight: 900, color: '#ffffff', maxWidth: 250 });
  text(ctx, `${grouped(distance)} km`, x + width - 16, y + 54, { size: 23, weight: 900, color: COLORS.signal, align: 'right', mono: true });
  text(ctx, isNamed(target) ? kindLabel(target) : 'ANALYSE IT TO LEARN MORE', x + 20, y + 74, { size: 14, weight: 800, color: markerColor(target), spacing: 1.5 });
  const summary = game.nav.summary;
  if (summary === null) return;
  drawRouteRows(ctx, game, x, y + 112, summary);
  text(ctx, summary.home ? `way home from there: ~${Math.ceil(summary.back.fuel)} fuel` : '', x + 20, y + height - 12, { size: 14, weight: 700, color: COLORS.dim });
  text(ctx, 'T autopilot · C mode', x + width - 16, y + height - 12, { size: 14, weight: 800, color: COLORS.dim, align: 'right', spacing: 0.5 });
}

function promptLine(ctx, game, time) {
  let line = null;
  let color = '#ffffff';
  if (game.prompt) {
    line = game.prompt.text;
    color = game.prompt.ready ? COLORS.good : COLORS.fuel;
  } else if (game.harvest.rock) line = 'HOLD [E] TO MINE';
  else if (analysisFocus(game)) {
    const focus = analysisFocus(game);
    line = game.scan.active ? `SCANNING ${focus.name.toUpperCase()}...` : `HOLD [SPACE] TO ANALYZE ${focus.name.toUpperCase()}`;
    color = COLORS.data;
  } else if (game.harvest.skimming) {
    line = 'SKIMMING: FUEL +5/s, HULL TAKING TURBULENCE';
    color = COLORS.fuel;
  }
  if (line === null) return;
  const width = Math.max(300, textWidth(ctx, line, 22, 900, false, 1) + 56);
  const x = (VIEW.width - width) / 2;
  const y = VIEW.height - 16 - NAV_HEIGHT - 56;
  roundRect(ctx, x, y, width, 42, 21);
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 + (game.prompt?.ready ? 0.8 * Math.sin(time * 6) : 0);
  ctx.stroke();
  text(ctx, line, VIEW.width / 2, y + 28, { size: 22, weight: 900, color, align: 'center', spacing: 1 });
}

function objectivePanel(ctx, game) {
  const width = 408;
  const height = 176;
  const x = VIEW.width - 16 - width;
  const y = VIEW.height - 16 - height;
  panel(ctx, x, y, width, height, { title: 'THE WHISPER', accent: COLORS.relay });
  for (let index = 0; index < FRAGMENTS_NEEDED; index += 1) {
    const lit = index < game.fragments;
    ctx.fillStyle = lit ? COLORS.relay : 'rgba(255,255,255,0.12)';
    ctx.strokeStyle = lit ? '#ffd0f2' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    const px = x + width - 112 + index * 24;
    ctx.beginPath();
    ctx.moveTo(px, y + 12);
    ctx.lineTo(px + 8, y + 20);
    ctx.lineTo(px, y + 28);
    ctx.lineTo(px - 8, y + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const next = game.fragments >= FRAGMENTS_NEEDED ? game.world.gate : game.world.relays[game.fragments];
  const known = next.level >= 1;
  const bearing = Math.round(((Math.atan2(next.x - game.ship.x, -(next.y - game.ship.y)) * 180) / Math.PI + 360) % 360);
  text(ctx, game.fragments >= FRAGMENTS_NEEDED ? 'Carry the light to the Gate' : `Find ${next.name}`, x + 20, y + 58, { size: 22, weight: 900, color: '#ffffff', maxWidth: width - 40 });
  text(ctx, known ? `bearing ${String(bearing).padStart(3, '0')}° · ${grouped(Math.hypot(next.x - game.ship.x, next.y - game.ship.y))} km` : 'location unknown: ping and chart outward', x + 20, y + 84, { size: 17, weight: 700, color: known ? COLORS.signal : COLORS.dim, maxWidth: width - 40 });
  const tier = TIERS[next.tier];
  text(ctx, `${tier.name} · finds pay x${tier.mult}`, x + 20, y + 108, { size: 15, weight: 700, color: COLORS.dim });
  ctx.fillStyle = 'rgba(140,175,255,0.2)';
  ctx.fillRect(x + 18, y + 120, width - 36, 1.5);
  text(ctx, 'WASD fly · SHIFT burn · SPACE scan · E use', x + 20, y + 144, { size: 15, weight: 700, color: COLORS.dim });
  text(ctx, 'TAB target · T autopilot · M chart · R refine ice', x + 20, y + 166, { size: 15, weight: 700, color: COLORS.dim });
}

/** Draw the whole HUD for one frame. */
export function renderHud(ctx, game, time) {
  shipPanel(ctx, game, time);
  radarPanel(ctx, game, time);
  const below = toastStack(ctx, game);
  hazardBanner(ctx, game, Math.max(22, below), time);
  logPanel(ctx, game);
  navPanel(ctx, game);
  objectivePanel(ctx, game);
  promptLine(ctx, game, time);
}
