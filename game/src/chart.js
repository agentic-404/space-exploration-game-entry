// The chart (M): the whole Reach on one screen. Lit regions are what the lantern has swept, the four
// rings show where finds pay more, the amber circle is how far the fuel goes, and the selected body
// shows its route priced three ways. Click a signal to select it; the right panel can engage the autopilot.
import { COLORS, FRAGMENTS_NEEDED, TIERS, VIEW, WORLD } from './config.js';
import { MODES, MODE_LABEL } from './autopilot.js';
import { drawRouteRows } from './hud.js';
import { isNamed, kindLabel, traitText } from './discoveries.js';
import { markerColor } from './render-world.js';
import { button, grouped, panel, roundRect, text, textWidth } from './ui-kit.js';
import { targetOf } from './game.js';

const TAU = Math.PI * 2;
const MAP = { x: 16, y: 64, w: 832, h: 640 };
const SIDE = { x: 864, y: 64, w: 400, h: 640 };
/** Kilometres of one-way ECO flight per unit of fuel (measured on the autopilot's own plans). */
const KM_PER_FUEL = 400;

const BIOME_COLOUR = { ocean: '#4aa3ff', ice: '#cfeeff', desert: '#e0a860', rocky: '#a69683', lava: '#ff6a3a', toxic: '#b6d050', crystal: '#b678ff', barren: '#9a9aa4', amber: '#ffbf70', teal: '#6fd6d6', rose: '#ff94b4', slate: '#a8b4d8' };

export function createChart() {
  return { zoom: 1, focusX: 0, focusY: 0 };
}

export function zoomChart(chart, notches) {
  chart.zoom = Math.max(1, Math.min(6, chart.zoom * (notches < 0 ? 1.25 : 0.8)));
}

/** Frame the chart on what the pilot has charted (the known bodies and the ship), at least the Hearth ring. */
export function fitChart(game, chart) {
  let reach = 9000;
  for (const poi of game.world.pois) if (poi.level >= 1) reach = Math.max(reach, Math.hypot(poi.x, poi.y) + poi.r);
  reach = Math.max(reach, Math.hypot(game.ship.x, game.ship.y));
  chart.zoom = Math.max(1, Math.min(6, (WORLD.radius * 1.04) / (reach * 1.18)));
  chart.focusX = 0;
  chart.focusY = 0;
}

export function panChart(chart, dx, dy) {
  const scale = chartScale(chart);
  chart.focusX -= dx / scale;
  chart.focusY -= dy / scale;
}

function chartScale(chart) {
  return (Math.min(MAP.w, MAP.h) / 2 / (WORLD.radius * 1.04)) * chart.zoom;
}

function toChartX(chart, x) {
  return MAP.x + MAP.w / 2 + (x - chart.focusX) * chartScale(chart);
}

function toChartY(chart, y) {
  return MAP.y + MAP.h / 2 + (y - chart.focusY) * chartScale(chart);
}

function icon(ctx, poi, x, y, time) {
  const known = isNamed(poi);
  if (!known) {
    ctx.strokeStyle = COLORS.signal;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, TAU);
    ctx.stroke();
    text(ctx, '?', x, y + 4.5, { size: 11, weight: 900, color: COLORS.signal, align: 'center' });
    return;
  }
  const colour = poi.kind === 'planet' || poi.kind === 'moon' || poi.kind === 'gas' ? BIOME_COLOUR[poi.biome] ?? '#9ad' : markerColor(poi);
  ctx.fillStyle = colour;
  ctx.strokeStyle = 'rgba(2,6,16,0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  switch (poi.kind) {
    case 'station':
      ctx.arc(x, y, 8, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 12.5, 0, TAU);
      ctx.stroke();
      return;
    case 'depot':
      roundRect(ctx, x - 6.5, y - 6.5, 13, 13, 3);
      break;
    case 'moon':
      ctx.arc(x, y, 2.8, 0, TAU);
      break;
    case 'gas':
      ctx.arc(x, y, 7.5, 0, TAU);
      break;
    case 'star':
      ctx.arc(x, y, 8, 0, TAU);
      break;
    case 'hole':
      ctx.arc(x, y, 6, 0, TAU);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.strokeStyle = '#ff9a5a';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      return;
    case 'belt':
      for (let index = 0; index < 7; index += 1) {
        const angle = (index / 7) * TAU;
        ctx.moveTo(x + Math.cos(angle) * 8 + 2, y + Math.sin(angle) * 8);
        ctx.arc(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8, 2, 0, TAU);
      }
      break;
    case 'derelict':
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y + 5);
      ctx.lineTo(x - 6, y + 5);
      ctx.closePath();
      break;
    case 'relay': {
      const pulse = 1 + 0.18 * Math.sin(time * 3);
      ctx.moveTo(x, y - 9 * pulse);
      ctx.lineTo(x + 7 * pulse, y);
      ctx.lineTo(x, y + 9 * pulse);
      ctx.lineTo(x - 7 * pulse, y);
      ctx.closePath();
      break;
    }
    case 'gate':
      ctx.arc(x, y, 11, 0, TAU);
      ctx.fillStyle = 'rgba(255,241,176,0.25)';
      ctx.fill();
      ctx.strokeStyle = '#fff1b0';
      ctx.lineWidth = 3;
      ctx.stroke();
      return;
    default:
      ctx.arc(x, y, 5.5, 0, TAU);
  }
  ctx.fill();
  ctx.stroke();
  if (poi.kind === 'gas') {
    ctx.strokeStyle = BIOME_COLOUR[poi.biome];
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y, 12, 3.5, -0.4, 0, TAU);
    ctx.stroke();
  }
}

/** Lit regions: what the lantern and the ship's wake have shown, as soft light on the dark. */
function drawLight(ctx, game, chart) {
  const scale = chartScale(chart);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lamp = (x, y, radius, alpha, rgb) => {
    const px = toChartX(chart, x);
    const py = toChartY(chart, y);
    const gradient = ctx.createRadialGradient(px, py, 0, px, py, radius * scale);
    gradient.addColorStop(0, `rgba(${rgb},${alpha})`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(px - radius * scale, py - radius * scale, radius * scale * 2, radius * scale * 2);
  };
  for (let index = 0; index < game.trail.length; index += 3) lamp(game.trail[index].x, game.trail[index].y, 1500, 0.13, '90,170,255');
  for (const poi of game.world.pois) if (poi.level >= 2 && poi.kind !== 'moon') lamp(poi.x, poi.y, 2200, 0.16, '255,214,140');
  lamp(0, 0, 3600, 0.2, '255,214,140');
  ctx.restore();
  ctx.save();
  ctx.lineWidth = 1.4;
  for (const ping of game.pings) {
    ctx.strokeStyle = 'rgba(108,199,255,0.3)';
    ctx.beginPath();
    ctx.arc(toChartX(chart, ping.x), toChartY(chart, ping.y), ping.range * scale, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRings(ctx, chart) {
  const scale = chartScale(chart);
  const cx = toChartX(chart, 0);
  const cy = toChartY(chart, 0);
  ctx.save();
  ctx.lineWidth = 1.6;
  TIERS.forEach((tier, index) => {
    const radius = tier.to * scale;
    ctx.strokeStyle = `hsla(${tier.hue}, 70%, 65%, 0.45)`;
    ctx.setLineDash(index === TIERS.length - 1 ? [2, 6] : [10, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(radius, WORLD.radius * 1.03 * scale), 0, TAU);
    ctx.stroke();
    const label = `${tier.name} ×${tier.mult}`;
    const ly = cy - Math.min(radius, WORLD.radius * 1.03 * scale) + 18;
    if (ly > MAP.y + 14 && ly < MAP.y + MAP.h) text(ctx, label, cx, ly, { size: 15, weight: 900, color: `hsl(${tier.hue}, 85%, 72%)`, align: 'center', spacing: 2, shadow: true });
  });
  ctx.restore();
}

function drawRange(ctx, game, chart) {
  const scale = chartScale(chart);
  const ship = game.ship;
  const x = toChartX(chart, ship.x);
  const y = toChartY(chart, ship.y);
  const reach = ship.fuel * KM_PER_FUEL;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(255,176,64,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, reach * scale, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([2, 6]);
  ctx.strokeStyle = 'rgba(255,176,64,0.5)';
  ctx.beginPath();
  ctx.arc(x, y, (reach / 2) * scale, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** A small key at the foot of the map: what the lines and circles mean. */
function drawLegend(ctx, game) {
  const x = MAP.x + 14;
  const y = MAP.y + MAP.h - 102;
  roundRect(ctx, x, y, 292, 90, 10);
  ctx.fillStyle = 'rgba(4,10,28,0.88)';
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  const rows = [
    ['rgba(255,176,64,0.95)', [6, 6], `fuel range ${grouped(game.ship.fuel * KM_PER_FUEL)} km one way`],
    ['rgba(255,176,64,0.6)', [2, 6], 'half of it: there and back'],
    ['rgba(130,220,255,0.9)', [4, 5], 'your trail (lit by the lantern)'],
    ['rgba(255,122,217,0.9)', [3, 7], 'the Whisper, relay to relay'],
  ];
  rows.forEach(([colour, dash, label], index) => {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 18 + index * 20);
    ctx.lineTo(x + 52, y + 18 + index * 20);
    ctx.stroke();
    ctx.restore();
    text(ctx, label, x + 62, y + 23 + index * 20, { size: 13, weight: 700, color: COLORS.ink });
  });
}

function drawWhisper(ctx, game, chart) {
  const known = game.world.relays.filter((relay) => relay.level >= 1);
  ctx.save();
  ctx.setLineDash([3, 7]);
  ctx.strokeStyle = 'rgba(255,122,217,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(toChartX(chart, 0), toChartY(chart, 0));
  for (const relay of known) ctx.lineTo(toChartX(chart, relay.x), toChartY(chart, relay.y));
  if (game.fragments >= FRAGMENTS_NEEDED && game.world.gate.level >= 1) ctx.lineTo(toChartX(chart, game.world.gate.x), toChartY(chart, game.world.gate.y));
  ctx.stroke();
  ctx.restore();
}

function drawTrail(ctx, game, chart) {
  if (game.trail.length < 2) return;
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = 'rgba(130,220,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  game.trail.forEach((point, index) => (index === 0 ? ctx.moveTo(toChartX(chart, point.x), toChartY(chart, point.y)) : ctx.lineTo(toChartX(chart, point.x), toChartY(chart, point.y))));
  ctx.lineTo(toChartX(chart, game.ship.x), toChartY(chart, game.ship.y));
  ctx.stroke();
  ctx.restore();
}

function drawShipMark(ctx, game, chart) {
  const ship = game.ship;
  ctx.save();
  ctx.translate(toChartX(chart, ship.x), toChartY(chart, ship.y));
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0a1226';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-9, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, 'YOU', toChartX(chart, ship.x), toChartY(chart, ship.y) - 16, { size: 13, weight: 900, color: '#ffffff', align: 'center', shadow: true, spacing: 1.5 });
}

function drawSidePanel(ctx, game, hits, hover) {
  panel(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h, { title: 'SELECTED', accent: COLORS.signal });
  const target = targetOf(game);
  if (target === null) {
    text(ctx, 'Nothing selected', SIDE.x + 20, SIDE.y + 66, { size: 24, weight: 900, color: COLORS.dim });
    text(ctx, 'Click a signal on the chart.', SIDE.x + 20, SIDE.y + 98, { size: 18, weight: 600, color: COLORS.ink });
    text(ctx, 'Rings pay more the further', SIDE.x + 20, SIDE.y + 140, { size: 17, weight: 600, color: COLORS.dim });
    text(ctx, 'out they sit, but fuel and air', SIDE.x + 20, SIDE.y + 164, { size: 17, weight: 600, color: COLORS.dim });
    text(ctx, 'are what let you get there.', SIDE.x + 20, SIDE.y + 188, { size: 17, weight: 600, color: COLORS.dim });
  } else {
    const tier = TIERS[target.tier];
    const distance = Math.max(0, Math.hypot(target.x - game.ship.x, target.y - game.ship.y) - target.r);
    text(ctx, isNamed(target) ? target.name : 'Unknown signal', SIDE.x + 20, SIDE.y + 66, { size: 26, weight: 900, color: '#ffffff', maxWidth: SIDE.w - 40 });
    text(ctx, isNamed(target) ? kindLabel(target) : 'ANALYSE IT UP CLOSE TO LEARN MORE', SIDE.x + 20, SIDE.y + 90, { size: 14, weight: 800, color: markerColor(target), spacing: 1.5 });
    text(ctx, `${grouped(distance)} km`, SIDE.x + SIDE.w - 20, SIDE.y + 66, { size: 24, weight: 900, color: COLORS.signal, align: 'right', mono: true });
    text(ctx, `${tier.name} · finds pay x${tier.mult}`, SIDE.x + 20, SIDE.y + 118, { size: 16, weight: 700, color: `hsl(${tier.hue}, 85%, 72%)` });
    if (target.level >= 2) text(ctx, traitText(target), SIDE.x + 20, SIDE.y + 142, { size: 15, weight: 600, color: COLORS.dim, maxWidth: SIDE.w - 40 });
    text(ctx, 'ROUTE (click a mode to choose it)', SIDE.x + 20, SIDE.y + 178, { size: 13, weight: 900, color: COLORS.dim, spacing: 2 });
    const summary = game.nav.summary;
    if (summary !== null) {
      drawRouteRows(ctx, game, SIDE.x, SIDE.y + 210, summary);
      MODES.forEach((mode, index) => hits.push({ id: `mode:${mode}`, x: SIDE.x + 6, y: SIDE.y + 190 + index * 27, w: SIDE.w - 12, h: 28 }));
      text(ctx, `Way home from there: ~${Math.ceil(summary.back.fuel)} fuel (${MODE_LABEL.eco})`, SIDE.x + 20, SIDE.y + 306, { size: 15, weight: 700, color: COLORS.dim });
      const verdict = summary.verdicts[game.nav.mode];
      const advice = verdict === 'return' ? 'Fuel covers the trip and the way home.' : verdict === 'strand' ? 'You would arrive, but not get home.' : 'Not enough fuel: try ECO or refuel first.';
      text(ctx, advice, SIDE.x + 20, SIDE.y + 334, { size: 15, weight: 700, color: verdict === 'return' ? COLORS.good : verdict === 'strand' ? COLORS.fuel : COLORS.warn, maxWidth: SIDE.w - 40 });
    }
    button(ctx, hits, 'engage', SIDE.x + 20, SIDE.y + 360, SIDE.w - 40, 60, game.nav.auto ? 'AUTOPILOT ENGAGED' : 'ENGAGE AUTOPILOT', { sub: `${MODE_LABEL[game.nav.mode]} flight to ${isNamed(target) ? target.name : 'the signal'}`, hover: hover === 'engage', key: 'ENTER', accent: COLORS.good });
    button(ctx, hits, 'clear', SIDE.x + 20, SIDE.y + 428, SIDE.w - 40, 40, 'CLEAR TARGET', { hover: hover === 'clear', size: 16, key: 'BKSP' });
  }
  ctx.fillStyle = 'rgba(140,175,255,0.2)';
  ctx.fillRect(SIDE.x + 18, SIDE.y + 490, SIDE.w - 36, 1.5);
  const found = game.world.pois.filter((poi) => poi.level >= 2).length;
  text(ctx, `${found}/${game.world.pois.length} bodies analysed`, SIDE.x + 20, SIDE.y + 520, { size: 17, weight: 800, color: COLORS.data });
  text(ctx, `Whisper fragments ${game.fragments}/${FRAGMENTS_NEEDED}`, SIDE.x + 20, SIDE.y + 546, { size: 17, weight: 800, color: COLORS.relay });
  text(ctx, 'wheel: zoom · drag: pan', SIDE.x + 20, SIDE.y + 578, { size: 14, weight: 700, color: COLORS.dim });
  button(ctx, hits, 'close', SIDE.x + 20, SIDE.y + SIDE.h - 56, SIDE.w - 40, 42, 'CLOSE CHART', { hover: hover === 'close', size: 16, key: 'M' });
}

/** Paint the chart over the game; `hits` collects the clickable rectangles, `hover` is the id under the mouse. */
export function drawChart(ctx, game, chart, hits, time, hover) {
  ctx.fillStyle = 'rgb(2,5,15)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'LANTERN CHART', 20, 44, { size: 30, weight: 900, color: '#ffffff', spacing: 3 });
  text(ctx, 'light shows where the lantern has been', 330, 42, { size: 17, weight: 600, color: COLORS.dim });
  ctx.save();
  roundRect(ctx, MAP.x, MAP.y, MAP.w, MAP.h, 12);
  ctx.fillStyle = '#040a1c';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(90,130,200,0.1)';
  ctx.lineWidth = 1;
  for (let gx = MAP.x; gx < MAP.x + MAP.w; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, MAP.y);
    ctx.lineTo(gx, MAP.y + MAP.h);
    ctx.stroke();
  }
  for (let gy = MAP.y; gy < MAP.y + MAP.h; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(MAP.x, gy);
    ctx.lineTo(MAP.x + MAP.w, gy);
    ctx.stroke();
  }
  drawLight(ctx, game, chart);
  drawRings(ctx, chart);
  drawWhisper(ctx, game, chart);
  drawTrail(ctx, game, chart);
  drawRange(ctx, game, chart);
  const target = targetOf(game);
  if (target !== null) {
    ctx.save();
    ctx.setLineDash([9, 7]);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toChartX(chart, game.ship.x), toChartY(chart, game.ship.y));
    ctx.lineTo(toChartX(chart, target.x), toChartY(chart, target.y));
    ctx.stroke();
    ctx.restore();
  }
  for (const poi of game.world.pois) {
    if (poi.level < 1) continue;
    const x = toChartX(chart, poi.x);
    const y = toChartY(chart, poi.y);
    if (x < MAP.x - 20 || x > MAP.x + MAP.w + 20 || y < MAP.y - 20 || y > MAP.y + MAP.h + 20) continue;
    icon(ctx, poi, x, y, time);
    const selected = target !== null && target.id === poi.id;
    if (selected) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 16 + 2 * Math.sin(time * 5), 0, TAU);
      ctx.stroke();
    }
    const label = isNamed(poi) && poi.kind !== 'moon' && (poi.kind !== 'derelict' || chart.zoom > 1.7);
    if (label || selected) text(ctx, isNamed(poi) ? poi.name : 'signal', x, y + 27, { size: poi.kind === 'relay' || poi.kind === 'station' || poi.kind === 'gate' ? 16 : 14, weight: 800, color: poi.kind === 'relay' ? COLORS.relay : '#e8f0ff', align: 'center', shadow: true });
  }
  drawShipMark(ctx, game, chart);
  drawLegend(ctx, game);
  ctx.restore();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, MAP.x, MAP.y, MAP.w, MAP.h, 12);
  ctx.stroke();
  drawSidePanel(ctx, game, hits, hover);
}

/** The known body under a click on the map, if any. */
export function chartPick(game, chart, x, y) {
  if (x < MAP.x || x > MAP.x + MAP.w || y < MAP.y || y > MAP.y + MAP.h) return null;
  let best = null;
  let nearest = 18;
  for (const poi of game.world.pois) {
    if (poi.level < 1) continue;
    const d = Math.hypot(toChartX(chart, poi.x) - x, toChartY(chart, poi.y) - y);
    if (d < nearest) {
      nearest = d;
      best = poi;
    }
  }
  return best;
}

/** Whether a point is on the map (not the side panel). */
export function onMap(x, y) {
  return x >= MAP.x && x <= MAP.x + MAP.w && y >= MAP.y && y <= MAP.y + MAP.h;
}
