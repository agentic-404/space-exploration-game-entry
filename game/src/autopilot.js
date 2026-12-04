// Nav-assist: the same controls a pilot has (turn, thrust, boost, retro), computed from a goal.
// The player can engage it on a target, the route planner flies it on a copy of the ship to price
// a trip, and the mouse pilot reuses turnToward. Three cruise speeds are the route decision:
// ECO sips fuel and spends air, BURN lights the afterburner and spends fuel to save time.
import { SHIP } from './config.js';
import { angleDelta, gravityAt } from './ship.js';

/** Cruise speed limits (units/s) of the three route modes, and their names on the HUD. */
export const CRUISE = { eco: 360, fast: 620, burn: 960 };
export const MODES = ['eco', 'fast', 'burn'];
export const MODE_LABEL = { eco: 'ECO', fast: 'CRUISE', burn: 'BURN' };

/** A turn input in [-1, 1] that swings `angle` toward `desired`, easing off as it lines up. */
export function turnToward(angle, desired) {
  return Math.max(-1, Math.min(1, angleDelta(angle, desired) * 3.2));
}

const pull = { ax: 0, ay: 0, gap: 0 };
const steer = { angle: 0, limit: Infinity };

/** The acceleration drag takes from a ship moving at `speed`. */
function dragDecel(speed) {
  return (SHIP.dragLinear + SHIP.dragQuad * speed) * speed;
}

/**
 * Bend the wanted heading `angle` round every body that sits across it: when the heading falls
 * inside the cone a body's clear radius subtends, it is swung to the tangent on the side the goal
 * already lies, so the ship skims the clear circle instead of cutting through. A ship already inside
 * one is sent straight out. Close to a body the speed is limited to what the engines can turn at.
 * The result is left in `steer` ({ angle, limit }).
 */
function steerAround(ship, angle, remaining, goalPoi, obstacles) {
  steer.angle = angle;
  steer.limit = Infinity;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < obstacles.length; index += 1) {
      const obstacle = obstacles[index];
      const poi = obstacle.poi;
      if (goalPoi && poi === goalPoi) continue;
      // The parent of a goal moon only has to be missed, not given a wide berth: the goal is close to it.
      const clear = (goalPoi && poi.id === goalPoi.parent ? poi.r + 70 : obstacle.clear) * 1.2;
      const ox = poi.x - ship.x;
      const oy = poi.y - ship.y;
      const away = Math.max(Math.hypot(ox, oy), 1);
      if (away - clear > remaining + 60) continue;
      const toward = Math.atan2(oy, ox);
      if (away <= clear) {
        steer.angle = toward + Math.PI;
        steer.limit = Math.min(steer.limit, 180);
        continue;
      }
      const half = Math.asin(Math.min(1, clear / away)) + 0.1;
      const delta = angleDelta(toward, steer.angle);
      if (Math.abs(delta) < half) {
        steer.angle = toward + (delta >= 0 ? 1 : -1) * half;
        steer.limit = Math.min(steer.limit, Math.sqrt(240 * clear) * Math.max(0.55, Math.min(1, (away - clear) / 800 + 0.55)));
      }
    }
  }
  return steer;
}

/**
 * Controls that fly `ship` to `goal` ({ poi, x, y, vx, vy, standoff }): a velocity wanted along the
 * line to the goal (capped by the cruise speed and by what the retro thrusters can still stop), then
 * an acceleration that closes the velocity gap, holds the drag and cancels the pull of nearby worlds.
 * The ship steers for the nearest point of the standoff circle round the goal, so a heavy world's
 * pull can never drag it through the middle, and round any body in the way (`obstacles`). Braking
 * along the line is done with the retro thrusters, nose still on the goal. `arrived` is true once the
 * ship sits inside the standoff nearly at rest against the goal.
 */
export function autopilotControls(ship, goal, mode, sources, obstacles) {
  const cx = goal.x - ship.x;
  const cy = goal.y - ship.y;
  const relative = Math.hypot(ship.vx - goal.vx, ship.vy - goal.vy);
  const arrived = Math.abs(Math.hypot(cx, cy) - goal.standoff) <= 50 && relative < 50;
  const controls = flyToward(ship, goal, mode, sources, obstacles);
  controls.arrived = arrived;
  return controls;
}

/** The control law itself; the caller adds whether the ship has arrived (it keeps holding station after that). */
function flyToward(ship, goal, mode, sources, obstacles) {
  const cx = goal.x - ship.x;
  const cy = goal.y - ship.y;
  const centre = Math.max(Math.hypot(cx, cy), 1);
  const gap = centre - goal.standoff;
  const remaining = Math.abs(gap);

  const side = gap >= 0 ? 1 : -1;
  let ux = (cx / centre) * side;
  let uy = (cy / centre) * side;
  let speedLimit = Infinity;
  if (obstacles) {
    const around = steerAround(ship, Math.atan2(uy, ux), remaining, goal.poi, obstacles);
    ux = Math.cos(around.angle);
    uy = Math.sin(around.angle);
    speedLimit = around.limit;
  }
  gravityAt(sources, ship.x, ship.y, pull);
  // How hard the ship can brake along the line: the retro thrusters minus any pull toward the goal.
  const pullToward = Math.max(0, pull.ax * ux + pull.ay * uy);
  const brakeCap = Math.max(110, SHIP.retroThrust * 0.85 - pullToward);
  // The wanted speed shrinks smoothly to nothing at the standoff circle (never a jump when the
  // ship crosses it), so the last stretch settles instead of chattering.
  const wanted = Math.max(8, Math.min(CRUISE[mode], speedLimit, Math.sqrt(2 * brakeCap * remaining), remaining * 0.6 + 8));
  const targetVx = ux * wanted + goal.vx;
  const targetVy = uy * wanted + goal.vy;
  const targetSpeed = Math.hypot(targetVx, targetVy);
  const holdScale = targetSpeed > 0 ? dragDecel(targetSpeed) / targetSpeed : 0;
  const ax = (targetVx - ship.vx) * 2.2 + holdScale * targetVx - pull.ax;
  const ay = (targetVy - ship.vy) * 2.2 + holdScale * targetVy - pull.ay;
  const magnitude = Math.hypot(ax, ay);
  const along = ax * ux + ay * uy;
  const braking = along < -0.5 * magnitude && magnitude > 24;
  // A light brake is done with the retro thrusters, nose on the goal; a hard one (a deep well) flips the ship and burns.
  const retroBrake = braking && magnitude <= SHIP.retroThrust * 0.9;
  const heading = retroBrake ? Math.atan2(uy, ux) : Math.atan2(ay, ax);
  const off = Math.abs(angleDelta(ship.angle, heading));
  const aligned = off < 0.3;
  if (retroBrake) return { turn: turnToward(ship.angle, heading), thrust: 0, boost: false, retro: aligned && magnitude > 40, arrived: false };
  if (magnitude < 12) return { turn: 0, thrust: 0, boost: false, retro: false, arrived: false };
  const boost = mode === 'burn' && aligned && magnitude > SHIP.mainThrust * 1.02;
  const limit = boost ? SHIP.boostThrust : SHIP.mainThrust;
  return { turn: turnToward(ship.angle, heading), thrust: aligned ? Math.min(1, magnitude / limit) : 0, boost: boost && aligned, retro: false, arrived: false };
}
