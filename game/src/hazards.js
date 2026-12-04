// What hurts the ship: solid worlds and rocks, a star's heat, a black hole's tides, and a hull or an
// air tank that runs out. Hull at zero means the Guild tug (economy.js towToStation), never game over.
import { SHIP } from './config.js';
import { addShake, emitSparks } from './effects.js';
import { addEntry, addToast, announce } from './journal.js';
import { towToStation } from './economy.js';
import { rockPosition } from './harvest.js';
import { speedOf } from './ship.js';

const HEAT_DEPTH = 0.55;
const TIDE_REACH = 430;

/** Bounce the ship off a round obstacle and charge the hull for a hard hit. Returns the damage. */
function bounce(game, nx, ny, restitution, soft, scale) {
  const ship = game.ship;
  const into = ship.vx * nx + ship.vy * ny;
  if (into >= 0) return 0;
  ship.vx -= (1 + restitution) * into * nx;
  ship.vy -= (1 + restitution) * into * ny;
  const damage = Math.max(0, -into - soft) * scale;
  if (damage > 0.4) {
    ship.hull = Math.max(0, ship.hull - damage);
    addShake(game.fx, Math.min(1, damage / 14));
    announce(game, 'hit');
  }
  return damage;
}

function solidBody(game, poi) {
  const ship = game.ship;
  const dx = ship.x - poi.x;
  const dy = ship.y - poi.y;
  const d = Math.max(Math.hypot(dx, dy), 1);
  const surface = poi.r * (poi.kind === 'gas' ? 0.97 : 1) + SHIP.hitRadius * 0.6;
  if (d >= surface) return;
  const nx = dx / d;
  const ny = dy / d;
  ship.x = poi.x + nx * surface;
  ship.y = poi.y + ny * surface;
  const damage = bounce(game, nx, ny, 0.35, 110, 0.09);
  if (damage > 0.4) {
    emitSparks(game.fx, ship.x - nx * 20, ship.y - ny * 20, 10, [255, 190, 120], 180);
    addEntry(game, 'warn', `Hard contact with ${poi.name}: -${Math.round(damage)} hull`);
  }
}

function belt(game, poi) {
  const ship = game.ship;
  if (Math.hypot(poi.x - ship.x, poi.y - ship.y) > poi.r + 80) return;
  for (const rock of poi.rocks) {
    if (rock.mined) continue;
    const at = rockPosition(poi, rock);
    const dx = ship.x - at.x;
    const dy = ship.y - at.y;
    const reach = rock.r + SHIP.hitRadius * 0.7;
    if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
    const d = Math.max(Math.hypot(dx, dy), 1);
    if (d >= reach) continue;
    const nx = dx / d;
    const ny = dy / d;
    ship.x = at.x + nx * reach;
    ship.y = at.y + ny * reach;
    const damage = bounce(game, nx, ny, 0.45, 70, 0.07);
    if (damage > 0.4) {
      emitSparks(game.fx, ship.x - nx * 18, ship.y - ny * 18, 8, [220, 200, 170], 150);
      addEntry(game, 'warn', `Rock strike in ${poi.name}: -${Math.round(damage)} hull`);
    }
  }
}

/** Heat, tides and impacts for one step; also the air tank and the hull running out. */
export function stepHazards(game, dt) {
  const ship = game.ship;
  if (game.status !== 'flying') return;
  game.hazard = null;
  for (const poi of game.world.pois) {
    const near = Math.hypot(poi.x - ship.x, poi.y - ship.y);
    if (poi.kind === 'planet' || poi.kind === 'moon' || poi.kind === 'gas') {
      if (near < poi.r + 80) solidBody(game, poi);
    } else if (poi.kind === 'star') {
      if (near < poi.r + SHIP.hitRadius * 0.6) solidBody(game, poi);
      const gap = near - poi.r;
      const depth = poi.r * HEAT_DEPTH;
      if (gap < depth) {
        const heat = Math.pow(1 - Math.max(gap, 0) / depth, 1.2);
        ship.hull = Math.max(0, ship.hull - 22 * heat * dt);
        addShake(game.fx, 0.03 * heat);
        game.hazard = { kind: 'heat', level: heat, name: poi.name };
      }
    } else if (poi.kind === 'hole') {
      if (near < poi.r * 0.8) {
        towToStation(game, `swallowed by ${poi.name}`);
        return;
      }
      if (near < TIDE_REACH) {
        const shear = 1 - near / TIDE_REACH;
        ship.hull = Math.max(0, ship.hull - 28 * shear * dt);
        addShake(game.fx, 0.05 * shear);
        game.hazard = { kind: 'tide', level: shear, name: poi.name };
      }
    } else if (poi.kind === 'belt') {
      belt(game, poi);
    }
  }
  if (ship.air <= 0) {
    game.airless += dt;
    ship.hull = Math.max(0, ship.hull - 3 * dt);
    game.hazard = { kind: 'air', level: 1, name: 'cabin' };
    if (game.airless > 0 && game.airless - dt <= 0) addToast(game, 'OUT OF AIR', 'Hull is failing. Dock, land on a living world, or call the tug (T).', '#ff6a6a');
  } else {
    game.airless = 0;
  }
  if (ship.hull <= 0) towToStation(game, ship.air <= 0 ? 'suffocation' : 'hull failure');
  else if (speedOf(ship) > 1250) ship.hull = Math.max(0, ship.hull - 4 * dt);
}
