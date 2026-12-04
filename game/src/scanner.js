// The Lantern: the ship's scanner. A tap of Space sends a ping that sweeps outward and marks every
// body it passes on the radar and the chart; holding Space near a marked body analyses it, which
// pays data and logs the find (see discoveries.js).
import { SHIP } from './config.js';
import { addEntry, announce } from './journal.js';
import { addRing } from './effects.js';
import { completeAnalysis } from './discoveries.js';

/** Fire a ping if the charge and the cooldown allow; true when one went out. */
export function tryPing(game) {
  const ship = game.ship;
  const scan = game.scan;
  if (scan.ring !== null || ship.charge < SHIP.pingCost || scan.cooldown > 0) return false;
  ship.charge -= SHIP.pingCost;
  scan.cooldown = SHIP.pingCooldown;
  scan.ring = { x: ship.x, y: ship.y, radius: 0, range: game.specs.pingRange, found: 0 };
  game.pings.push({ x: ship.x, y: ship.y, range: game.specs.pingRange });
  if (game.pings.length > 40) game.pings.shift();
  addRing(game.fx, ship.x, ship.y, game.specs.pingRange, SHIP.pingSpeed, [108, 199, 255], 5, false);
  announce(game, 'ping');
  return true;
}

/** Move the ping outward and mark each body it reaches. */
function stepPing(game, dt) {
  const ring = game.scan.ring;
  if (ring === null) return;
  ring.radius += SHIP.pingSpeed * dt;
  for (const poi of game.world.pois) {
    if (poi.level > 0) continue;
    if (Math.hypot(poi.x - ring.x, poi.y - ring.y) - poi.r > ring.radius) continue;
    poi.level = 1;
    ring.found += 1;
    addRing(game.fx, poi.x, poi.y, poi.r + 260, 380, [255, 226, 130], 3, false);
    announce(game, 'blip');
  }
  if (ring.radius >= ring.range) {
    const km = Math.round(ring.range).toLocaleString('en-US');
    addEntry(game, 'ping', ring.found > 0 ? `Ping: ${ring.found} new signal${ring.found === 1 ? '' : 's'} within ${km} km` : `Ping: nothing new within ${km} km`);
    game.scan.ring = null;
  }
}

/** The closest body still to be analysed that is within the analysis range of the ship. */
export function analysisFocus(game) {
  const ship = game.ship;
  let focus = null;
  let nearest = SHIP.analyzeRange;
  for (const poi of game.world.pois) {
    if (poi.level >= 2 || poi.kind === 'station' || poi.kind === 'depot') continue;
    const gap = Math.hypot(poi.x - ship.x, poi.y - ship.y) - poi.r;
    if (gap < nearest) {
      nearest = gap;
      focus = poi;
    }
  }
  return focus;
}

/** Hold Space near a body and the scan fills; let go and it drains back. */
function stepAnalysis(game, held, dt) {
  const scan = game.scan;
  const focus = analysisFocus(game);
  if ((focus?.id ?? null) !== scan.focusId) {
    scan.focusId = focus?.id ?? null;
    scan.progress = 0;
  }
  scan.active = false;
  if (focus === null) return;
  if (!held) {
    scan.progress = Math.max(0, scan.progress - dt * 0.8);
    return;
  }
  scan.active = true;
  scan.progress += dt / game.specs.analyzeTime;
  if (scan.progress >= 1) {
    scan.progress = 0;
    scan.active = false;
    completeAnalysis(game, focus);
  }
}

/** Per-step scanner upkeep: charge regeneration, cooldown, the ping sweep and the analysis. */
export function stepScanner(game, input, dt) {
  const ship = game.ship;
  ship.charge = Math.min(SHIP.chargeMax, ship.charge + SHIP.chargeRegen * dt);
  game.scan.cooldown = Math.max(0, game.scan.cooldown - dt);
  if (input.pressed.ping) tryPing(game);
  stepPing(game, dt);
  stepAnalysis(game, input.analyzeHeld, dt);
}
