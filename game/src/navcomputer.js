// The nav computer: prices a trip before the pilot commits. It flies a copy of the ship through
// the very same physics and autopilot as the real flight, once for each cruise mode, then flies
// the way home from the target, and says whether the fuel covers it. This is the route decision.
import { autopilotControls, MODES } from './autopilot.js';
import { integrateShip } from './ship.js';
import { isDock, poiVelocity } from './universe.js';

const PLAN_STEP = 1 / 30;
const PLAN_LIMIT = 170;

/** A copy of the parts of the ship the physics needs, with the fuel measured from a full ledger. */
function flightCopy(from) {
  return { x: from.x, y: from.y, vx: from.vx, vy: from.vy, angle: from.angle, angVel: from.angVel, fuel: 1e6 };
}

/** How the autopilot would fly `from` to `poi` in `mode`: { seconds, fuel, ok } at the standoff circle. */
export function planFlight(game, from, poi, mode) {
  const ghost = flightCopy(from);
  const velocity = { vx: 0, vy: 0 };
  const specs = { burnScale: game.specs.burnScale };
  let elapsed = 0;
  while (elapsed < PLAN_LIMIT) {
    // Moons keep moving while the ghost flies: put them where they will be.
    const when = game.time + elapsed;
    const parent = poi.parent === null ? null : game.world.byId.get(poi.parent);
    let gx = poi.x;
    let gy = poi.y;
    if (parent !== null) {
      const angle = poi.orbitPhase + poi.orbitSpeed * when;
      gx = parent.x + Math.cos(angle) * poi.orbitRadius;
      gy = parent.y + Math.sin(angle) * poi.orbitRadius;
      velocity.vx = -Math.sin(angle) * poi.orbitRadius * poi.orbitSpeed;
      velocity.vy = Math.cos(angle) * poi.orbitRadius * poi.orbitSpeed;
    }
    const goal = { poi, x: gx, y: gy, vx: velocity.vx, vy: velocity.vy, standoff: standoffOf(poi) };
    const controls = autopilotControls(ghost, goal, mode, game.sources, game.obstacles);
    if (controls.arrived) return { seconds: elapsed, fuel: 1e6 - ghost.fuel, ok: true };
    integrateShip(ghost, controls, PLAN_STEP, game.sources, specs);
    elapsed += PLAN_STEP;
  }
  return { seconds: elapsed, fuel: 1e6 - ghost.fuel, ok: false };
}

/** How far from a body's centre the autopilot parks: far enough to land, dock, scan or mine from. */
export function standoffOf(poi) {
  if (poi.kind === 'belt') return poi.r + 120;
  if (poi.kind === 'gas') return poi.r * 1.9;
  if (poi.kind === 'star') return poi.r * 2.1;
  if (poi.kind === 'hole') return 1700;
  if (poi.kind === 'station' || poi.kind === 'depot') return poi.r + 150;
  return poi.r + 130;
}

/** The nearest dock (the station or a depot) to a point, for the way home. */
export function nearestDock(game, x, y) {
  let best = null;
  let nearest = Infinity;
  for (const poi of game.world.pois) {
    if (!isDock(poi)) continue;
    const d = Math.hypot(poi.x - x, poi.y - y);
    if (d < nearest) {
      nearest = d;
      best = poi;
    }
  }
  return best;
}

/**
 * The full price of going to `poi`: a plan per cruise mode (seconds, fuel), the fuel left on
 * arrival in the best mode, the cost of ECO flight home from there to the nearest dock, and a verdict.
 */
export function routeSummary(game, poi) {
  const ship = game.ship;
  const plans = {};
  for (const mode of MODES) plans[mode] = planFlight(game, ship, poi, mode);
  const home = nearestDock(game, poi.x, poi.y);
  const rest = { x: poi.x, y: poi.y, vx: 0, vy: 0, angle: ship.angle, angVel: 0 };
  const back = home === poi || isDock(poi) ? { seconds: 0, fuel: 0, ok: true } : planFlight(game, rest, home, 'eco');
  const verdicts = {};
  for (const mode of MODES) {
    const left = ship.fuel - plans[mode].fuel;
    verdicts[mode] = left < 0 ? 'short' : left - back.fuel * 1.05 - 1 >= 0 ? 'return' : 'strand';
  }
  return { poiId: poi.id, plans, back, home, verdicts, atFuel: ship.fuel };
}
