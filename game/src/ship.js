// The survey skiff's flight model: a heavy ship in thin dust. Turning is free, thrust burns fuel,
// everything drifts under a light drag and the pull of nearby worlds. integrateShip works on any
// object with x, y, vx, vy, angle, angVel and fuel, so the route planner can fly a copy of the
// ship through exactly the physics the real ship flies.
import { SHIP } from './config.js';

const TAU = Math.PI * 2;

export function createShip() {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    angVel: 0,
    fuel: SHIP.fuelStart,
    air: SHIP.airStart,
    hull: SHIP.hullStart,
    charge: SHIP.chargeMax,
    cargo: { ore: 0, ice: 0, crystal: 0, relic: 0 },
    credits: 180,
    data: 0,
    upgrades: { tank: 0, engine: 0, hull: 0, hold: 0, scanner: 0, recycler: 0 },
    // What the engines did this step, for the flame, the sound and the HUD.
    burn: { thrusting: false, boosting: false, retro: false, power: 0 },
  };
}

/** Everything the upgrades change, derived in one place. */
export function shipStats(upgrades) {
  return {
    fuelMax: SHIP.fuelStart + SHIP.fuelPerTank * upgrades.tank,
    hullMax: SHIP.hullStart + SHIP.hullPerPlate * upgrades.hull,
    cargoMax: SHIP.cargoStart + SHIP.cargoPerHold * upgrades.hold,
    burnScale: 1 - SHIP.engineBurnCut * upgrades.engine,
    airScale: 1 - SHIP.recyclerCut * upgrades.recycler,
    pingRange: SHIP.pingRange * (1 + SHIP.scannerBoost * upgrades.scanner),
    analyzeTime: SHIP.analyzeTime / (1 + 0.25 * upgrades.scanner),
  };
}

export function cargoCount(ship) {
  return ship.cargo.ore + ship.cargo.ice + ship.cargo.crystal + ship.cargo.relic;
}

export function speedOf(body) {
  return Math.hypot(body.vx, body.vy);
}

/** The shortest signed turn from angle `from` to angle `to`, in (-pi, pi]. */
export function angleDelta(from, to) {
  let delta = (to - from) % TAU;
  if (delta > Math.PI) delta -= TAU;
  else if (delta <= -Math.PI) delta += TAU;
  return delta;
}

/** The pull of every heavy body at (x, y), written into `out` as ax, ay; the nearest source's surface gap too. */
export function gravityAt(sources, x, y, out) {
  let ax = 0;
  let ay = 0;
  let gap = Infinity;
  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    const dx = source.poi.x - x;
    const dy = source.poi.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > source.reach * source.reach) continue;
    const d = Math.sqrt(d2);
    gap = Math.min(gap, d - source.poi.r);
    const soft = Math.max(d, source.poi.r * 0.75);
    const fade = Math.min(1, (source.reach - d) / (source.reach * 0.3));
    const pull = (source.mu / (soft * soft)) * fade;
    ax += (dx / soft) * pull;
    ay += (dy / soft) * pull;
  }
  out.ax = ax;
  out.ay = ay;
  out.gap = gap;
  return out;
}

const pull = { ax: 0, ay: 0, gap: 0 };

/**
 * One physics step of `body` under controls `ctl` ({ turn, thrust, boost, retro }): rotate, burn,
 * feel gravity, drag, move. Returns what the engines did. Out of fuel there is no thrust at all.
 */
export function integrateShip(body, ctl, dt, sources, stats) {
  const turnWanted = Math.max(-1, Math.min(1, ctl.turn)) * SHIP.turnRate;
  body.angVel += (turnWanted - body.angVel) * Math.min(1, 14 * dt);
  body.angle += body.angVel * dt;
  if (body.angle > Math.PI) body.angle -= TAU;
  else if (body.angle < -Math.PI) body.angle += TAU;

  let accel = 0;
  let burn = 0;
  let boosting = false;
  let retro = false;
  if (body.fuel > 0) {
    if (ctl.thrust > 0) {
      const power = Math.min(1, ctl.thrust);
      if (ctl.boost) {
        accel = SHIP.boostThrust;
        burn = SHIP.burnBoost;
        boosting = true;
      } else {
        accel = SHIP.mainThrust * power;
        burn = SHIP.burnMain * power;
      }
    } else if (ctl.retro) {
      accel = -SHIP.retroThrust;
      burn = SHIP.burnRetro;
      retro = true;
    }
  }
  gravityAt(sources, body.x, body.y, pull);
  body.vx += (Math.cos(body.angle) * accel + pull.ax) * dt;
  body.vy += (Math.sin(body.angle) * accel + pull.ay) * dt;
  // Implicit drag: stable at any step, and the drag grows with speed (linear plus quadratic).
  const damp = 1 / (1 + (SHIP.dragLinear + SHIP.dragQuad * Math.hypot(body.vx, body.vy)) * dt);
  body.vx *= damp;
  body.vy *= damp;
  const speed = Math.hypot(body.vx, body.vy);
  if (speed > SHIP.speedCap) {
    body.vx *= SHIP.speedCap / speed;
    body.vy *= SHIP.speedCap / speed;
  }
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.fuel = Math.max(0, body.fuel - burn * stats.burnScale * dt);
  return { thrusting: accel > 0, boosting, retro, power: accel === 0 ? 0 : Math.abs(accel) / SHIP.boostThrust };
}
