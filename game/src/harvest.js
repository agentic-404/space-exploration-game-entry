// Turning flying into resources outside the cards: the mining laser on asteroid belts (hold E near
// a rock) and fuel skimming in the upper air of a gas giant (fly fast through the amber band).
import { COLORS, SHIP } from './config.js';
import { addFloater, addShake, emitSparks, emit } from './effects.js';
import { addEntry, addToast, announce } from './journal.js';
import { stow } from './economy.js';
import { cargoCount, speedOf } from './ship.js';

/** Where a rock of a belt currently is (belts do not move; rocks drift in place as they spin). */
export function rockPosition(belt, rock) {
  return { x: belt.x + rock.x, y: belt.y + rock.y };
}

/** The nearest unmined rock within the laser's reach of the ship, or null. */
export function nearestRock(game) {
  const ship = game.ship;
  let best = null;
  let nearest = SHIP.mineRange;
  for (const poi of game.world.pois) {
    if (poi.kind !== 'belt' || poi.depleted) continue;
    if (Math.hypot(poi.x - ship.x, poi.y - ship.y) > poi.r + SHIP.mineRange) continue;
    for (let index = 0; index < poi.rocks.length; index += 1) {
      const rock = poi.rocks[index];
      if (rock.mined) continue;
      const at = rockPosition(poi, rock);
      const gap = Math.hypot(at.x - ship.x, at.y - ship.y) - rock.r;
      if (gap < nearest) {
        nearest = gap;
        best = { poi, rock, x: at.x, y: at.y };
      }
    }
  }
  return best;
}

/** Hold E within reach of a rock: the beam cuts it, ore (and sometimes crystal) goes in the hold. */
export function stepMining(game, holding, dt) {
  const harvest = game.harvest;
  const target = game.status === 'flying' && speedOf(game.ship) < 260 ? nearestRock(game) : null;
  harvest.rock = target;
  game.fx.beam = null;
  if (target === null || !holding) {
    harvest.progress = Math.max(0, harvest.progress - dt * 2);
    return;
  }
  if (cargoCount(game.ship) >= game.specs.cargoMax) {
    if (harvest.warned <= 0) {
      addFloater(game.fx, game.ship.x, game.ship.y - 50, 'HOLD FULL', COLORS.warn);
      harvest.warned = 1.5;
    }
    return;
  }
  game.fx.beam = { x1: game.ship.x + Math.cos(game.ship.angle) * 30, y1: game.ship.y + Math.sin(game.ship.angle) * 30, x2: target.x, y2: target.y };
  harvest.progress += dt / SHIP.mineTime;
  if (game.fx.rng.chance(0.5)) emitSparks(game.fx, target.x, target.y, 1, [255, 190, 110], 140);
  if (harvest.progress < 1) return;
  harvest.progress = 0;
  target.rock.mined = true;
  const rng = game.fx.rng;
  const ore = stow(game, 'ore', rng.int(1, 3));
  const crystal = target.rock.crystal ? stow(game, 'crystal', 1) : 0;
  game.tally.mined += 1;
  emitSparks(game.fx, target.x, target.y, 16, [255, 205, 140], 220);
  addFloater(game.fx, target.x, target.y - target.rock.r, crystal > 0 ? `+${ore} ORE  +1 CRYSTAL` : `+${ore} ORE`, crystal > 0 ? GOODS_CRYSTAL : COLORS.credit);
  announce(game, 'mine');
  if (crystal > 0) addEntry(game, 'loot', `Cut a crystal-veined rock free in ${target.poi.name}`);
  if (target.poi.rocks.every((rock) => rock.mined)) {
    target.poi.depleted = true;
    addToast(game, 'BELT CLEARED', `${target.poi.name} is mined out`, COLORS.dim);
  }
}

const GOODS_CRYSTAL = '#e08cff';

/** In the amber band of a gas giant, moving fast: fuel in, hull paid out. */
export function stepSkimming(game, dt) {
  const ship = game.ship;
  const harvest = game.harvest;
  harvest.skimming = false;
  if (game.status !== 'flying') return;
  for (const poi of game.world.pois) {
    if (poi.kind !== 'gas') continue;
    const d = Math.hypot(poi.x - ship.x, poi.y - ship.y);
    if (d < poi.r * 1.04 || d > poi.r * 1.5) continue;
    if (speedOf(ship) < 90) continue;
    harvest.skimming = true;
    ship.fuel = Math.min(game.specs.fuelMax, ship.fuel + SHIP.skimFuelPerSecond * dt);
    ship.hull = Math.max(0, ship.hull - SHIP.skimHullPerSecond * dt);
    addShake(game.fx, 0.04);
    if (game.fx.rng.chance(0.6)) {
      emit(game.fx, { x: ship.x + game.fx.rng.range(-16, 16), y: ship.y + game.fx.rng.range(-16, 16), vx: -ship.vx * 0.6, vy: -ship.vy * 0.6, life: 0.5, size: 6, grow: -8, color: [255, 150, 60] });
    }
    // Said once per pass: not again until the ship has been out of the band for a while.
    if (game.time - harvest.skimSeen > 20) addEntry(game, 'info', `Skimming ${poi.name}: scooping fuel, hull taking turbulence`);
    harvest.skimSeen = game.time;
    return;
  }
}
