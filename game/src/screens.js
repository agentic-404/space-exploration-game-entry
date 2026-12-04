// The full-screen pages outside the cockpit: the title, the pause menu and the ending. The title
// paints its own little scene (the world sprite of the first planet, the ship, the starfield), so the
// first thing on screen already looks like the game.
import { COLORS, VIEW } from './config.js';
import { drawStarfield } from './starfield.js';
import { getPlanetSprite } from './planet-art.js';
import { drawShip } from './ship-art.js';
import { drawGate, drawRing } from './body-art.js';
import { button, clock, grouped, panel, roundRect, text, textWidth } from './ui-kit.js';
import { surveyScore } from './game.js';

const CONTROLS = [
  ['W / UP', 'main engine'],
  ['A D / ARROWS', 'turn'],
  ['S / DOWN', 'retro brake'],
  ['SHIFT', 'afterburner'],
  ['SPACE', 'tap: ping · hold: analyse'],
  ['E', 'dock, land, board, mine'],
  ['TAB T C', 'target, autopilot, mode'],
  ['M', 'the chart'],
  ['R', 'refine ice into fuel'],
  ['G', 'call the Guild tug'],
  ['MOUSE', 'hold left: fly to cursor'],
  ['P', 'pause'],
];

/** The title page: scene, name, the two big buttons and the key list. */
export function drawTitle(ctx, game, field, hits, time, hover, best) {
  const camera = { x: time * 26, y: time * 6 };
  drawStarfield(ctx, field, camera, { x: 0, y: 0, vx: 0, vy: 0 }, time);
  const planet = game.world.pois.find((poi) => poi.kind === 'planet');
  const gas = game.world.pois.find((poi) => poi.kind === 'gas');
  // The title shows the planets large, so it paints its own sharper sprites (once) instead of stretching the game's.
  const planetSprite = getPlanetSprite(planet, 760);
  ctx.drawImage(planetSprite, 1010 - 380, 600 - 380, 760, 760);
  ctx.save();
  ctx.globalAlpha = 0.92;
  drawRing(ctx, gas, 1150, 40, 150 / gas.r, 'back');
  ctx.drawImage(getPlanetSprite(gas, 400), 1150 - 150, 40 - 150, 300, 300);
  drawRing(ctx, gas, 1150, 40, 150 / gas.r, 'front');
  ctx.restore();
  const bob = Math.sin(time * 0.9) * 6;
  // The ship flies clear of the tagline (which ends near x≈740): keep it right of that.
  drawShip(ctx, { angle: -0.28 + Math.sin(time * 0.6) * 0.04 }, 870, 300 + bob, 2.1, { burn: { thrusting: true, boosting: false, retro: false, power: 0.6 }, scanning: Math.sin(time * 0.7) > 0.4, time });
  text(ctx, 'LANTERN', 88, 188, { size: 92, weight: 900, color: '#ffffff', spacing: 16 });
  text(ctx, 'REACH', 94, 276, { size: 92, weight: 900, color: COLORS.fuel, spacing: 16 });
  text(ctx, 'A DEEP-SPACE SURVEY', 96, 326, { size: 25, weight: 800, color: COLORS.accent, spacing: 8 });
  text(ctx, 'Ping the dark. Chart the worlds. Follow the Whisper to the edge.', 96, 372, { size: 21, weight: 600, color: COLORS.ink, shadow: true });
  button(ctx, hits, 'start', 96, 406, 330, 66, 'LAUNCH', { key: 'ENTER', hover: hover === 'start', size: 26, accent: COLORS.fuel });
  if (best > 0) text(ctx, `BEST SURVEY  ${grouped(best)} pts`, 96, 506, { size: 18, weight: 800, color: COLORS.credit, spacing: 2 });
  panel(ctx, 96, 528, 640, 176, { title: 'HOW TO FLY', accent: COLORS.accent });
  CONTROLS.forEach(([keys, what], index) => {
    const column = index < 6 ? 0 : 1;
    const row = index % 6;
    const x = 116 + column * 320;
    text(ctx, keys, x, 566 + row * 22, { size: 14, weight: 900, color: COLORS.signal, mono: true });
    text(ctx, what, x + 118, 566 + row * 22, { size: 15, weight: 600, color: COLORS.ink, maxWidth: 190 });
  });
}

/** The pause menu over the dimmed game. */
export function drawPause(ctx, hits, hover, muted) {
  ctx.fillStyle = 'rgba(2,5,14,0.78)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 380, 150, 520, 430, { title: 'PAUSED', accent: COLORS.accent, radius: 16, fill: 'rgba(7,12,30,0.97)' });
  text(ctx, 'PAUSED', 640, 232, { size: 48, weight: 900, color: '#ffffff', align: 'center', spacing: 8 });
  button(ctx, hits, 'resume', 430, 270, 420, 56, 'RESUME', { key: 'P', hover: hover === 'resume', accent: COLORS.good });
  button(ctx, hits, 'sound', 430, 338, 420, 56, muted ? 'SOUND: OFF' : 'SOUND: ON', { key: 'X', hover: hover === 'sound' });
  button(ctx, hits, 'restart', 430, 406, 420, 56, 'NEW EXPEDITION', { sub: 'a new random sky', key: 'N', hover: hover === 'restart', accent: COLORS.warn });
  text(ctx, 'Hold the left mouse button to fly toward the cursor.', 640, 500, { size: 16, weight: 600, color: COLORS.dim, align: 'center' });
  text(ctx, 'Nothing here is a dead end: the Guild tug (G) tows you home.', 640, 526, { size: 16, weight: 600, color: COLORS.dim, align: 'center' });
}

/** The ending card: the Gate awake, what the expedition amounted to, and what to do next. */
export function drawEnding(ctx, game, hits, time, hover, best) {
  ctx.fillStyle = 'rgba(2,5,14,0.82)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 150, 80, 980, 560, { title: 'SURVEY COMPLETE', accent: COLORS.signal, radius: 16, fill: 'rgba(7,12,30,0.97)' });
  ctx.save();
  roundRect(ctx, 172, 136, 330, 330, 12);
  ctx.clip();
  const sky = ctx.createRadialGradient(337, 301, 20, 337, 301, 240);
  sky.addColorStop(0, '#2a2252');
  sky.addColorStop(1, '#050a1e');
  ctx.fillStyle = sky;
  ctx.fillRect(172, 136, 330, 330);
  drawGate(ctx, game.world.gate, 337, 301, 0.78, time, true);
  ctx.restore();
  const left = 540;
  text(ctx, 'THE LANTERN GATE WAKES', left, 156, { size: 34, weight: 900, color: '#ffffff', spacing: 1.5, maxWidth: 560 });
  const story = 'Beyond the ring the dark is not empty: it is hung with lanterns, lit by others who also came this far. Yours joins them.';
  let y = 196;
  const words = story.split(' ');
  let line = '';
  for (const word of words) {
    const trial = line === '' ? word : `${line} ${word}`;
    if (textWidth(ctx, trial, 19, 600) > 560) {
      text(ctx, line, left, y, { size: 19, weight: 600, color: COLORS.ink });
      y += 26;
      line = word;
    } else line = trial;
  }
  text(ctx, line, left, y, { size: 19, weight: 600, color: COLORS.ink });
  const rows = [
    ['Bodies analysed', String(game.tally.analyzed)],
    ['Distance flown', `${grouped(game.tally.distance)} km`],
    ['Survey data earned', grouped(game.tally.dataTotal)],
    ['Credits on hand', grouped(game.ship.credits)],
    ['Whisper fragments', `${game.fragments}/4`],
    ['Time', clock(game.time)],
  ];
  rows.forEach(([label, value], index) => {
    text(ctx, label, left, 300 + index * 32, { size: 19, weight: 600, color: COLORS.dim });
    text(ctx, value, left + 560, 300 + index * 32, { size: 20, weight: 900, color: COLORS.ink, align: 'right', mono: true });
  });
  text(ctx, 'SURVEY SCORE', left, 528, { size: 17, weight: 900, color: COLORS.signal, spacing: 3 });
  text(ctx, grouped(surveyScore(game)), left + 560, 530, { size: 40, weight: 900, color: COLORS.credit, align: 'right', mono: true });
  if (best > 0) text(ctx, `best ${grouped(best)}`, 172, 500, { size: 17, weight: 800, color: COLORS.credit, spacing: 2 });
  button(ctx, hits, 'continue', 172, 540, 330, 56, 'KEEP EXPLORING', { key: 'ENTER', hover: hover === 'continue', accent: COLORS.good });
  button(ctx, hits, 'restart', 540, 560, 270, 50, 'NEW EXPEDITION', { key: 'N', hover: hover === 'restart', accent: COLORS.warn, size: 17 });
}
