// Credits, cargo and upgrades: what docking at Lantern Station or a depot lets the pilot do.
// Survey data is uploaded for credits on arrival; ore, ice, crystal and relics are sold from the
// hold; fuel, air and hull are bought back; the station (not the depots) sells upgrades.
import { GOODS, PRICES, UPGRADES } from './config.js';
import { cargoCount, shipStats } from './ship.js';
import { addEntry } from './journal.js';

/** Recompute the ship's derived specs after an upgrade. */
export function refreshSpecs(game) {
  game.specs = shipStats(game.ship.upgrades);
}

export function fuelPriceAt(poi) {
  return poi.kind === 'depot' ? PRICES.depotFuel : PRICES.fuel;
}

/** What the hold would fetch at the dock. */
export function cargoValue(ship) {
  let total = 0;
  for (const [key, good] of Object.entries(GOODS)) total += ship.cargo[key] * good.price;
  return total;
}

/** Turn the survey data on board into credits (data is paid at face value, already ring-scaled). */
export function uploadData(game) {
  const ship = game.ship;
  const amount = Math.round(ship.data);
  if (amount <= 0) return 0;
  ship.credits += amount;
  ship.data = 0;
  addEntry(game, 'loot', `Survey data uploaded: +${amount} cr`);
  return amount;
}

/** Sell everything in the hold; returns the credits earned. */
export function sellCargo(game) {
  const ship = game.ship;
  const earned = cargoValue(ship);
  if (earned <= 0) return 0;
  const parts = [];
  for (const key of Object.keys(GOODS)) {
    if (ship.cargo[key] > 0) parts.push(`${ship.cargo[key]} ${GOODS[key].name.toLowerCase()}`);
    ship.cargo[key] = 0;
  }
  ship.credits += earned;
  addEntry(game, 'loot', `Sold ${parts.join(', ')}: +${earned} cr`);
  return earned;
}

/** Units of fuel that fit the tank and what they cost here. */
export function quoteFuel(game, poi) {
  const units = Math.max(0, Math.floor(game.specs.fuelMax - game.ship.fuel));
  return { units, cost: units * fuelPriceAt(poi) };
}

/** Buy up to `units` of fuel (as many as fit and as the credits allow); returns the units bought. */
export function buyFuel(game, poi, units) {
  const ship = game.ship;
  const price = fuelPriceAt(poi);
  const bought = Math.min(units, Math.floor(game.specs.fuelMax - ship.fuel), Math.floor(ship.credits / price));
  if (bought <= 0) return 0;
  ship.fuel += bought;
  ship.credits -= bought * price;
  return bought;
}

/** Fill the air tank at 2 cr a point; returns the points bought. */
export function buyAir(game) {
  const ship = game.ship;
  const bought = Math.min(Math.ceil(100 - ship.air), Math.floor(ship.credits / PRICES.air));
  if (bought <= 0) return 0;
  ship.air = Math.min(100, ship.air + bought);
  ship.credits -= bought * PRICES.air;
  return bought;
}

/** Patch the hull at 4 cr a point; returns the points repaired. */
export function repairHull(game) {
  const ship = game.ship;
  const fixed = Math.min(Math.ceil(game.specs.hullMax - ship.hull), Math.floor(ship.credits / PRICES.repair));
  if (fixed <= 0) return 0;
  ship.hull = Math.min(game.specs.hullMax, ship.hull + fixed);
  ship.credits -= fixed * PRICES.repair;
  return fixed;
}

/** The credits the next level of an upgrade costs, or null when it is at its top level. */
export function upgradeCost(ship, key) {
  const costs = UPGRADES[key].costs;
  const level = ship.upgrades[key];
  return level >= costs.length ? null : costs[level];
}

/** Buy the next level of an upgrade at the station; true when it went through. */
export function buyUpgrade(game, key) {
  const ship = game.ship;
  const cost = upgradeCost(ship, key);
  if (cost === null || ship.credits < cost) return false;
  ship.credits -= cost;
  ship.upgrades[key] += 1;
  refreshSpecs(game);
  if (key === 'tank') ship.fuel = Math.min(game.specs.fuelMax, ship.fuel + 20);
  if (key === 'hull') ship.hull = Math.min(game.specs.hullMax, ship.hull + 30);
  addEntry(game, 'info', `${UPGRADES[key].name} upgraded to level ${ship.upgrades[key]}`);
  return true;
}

/** Whether the refinery can turn ice into fuel right now (ice in the hold, room in the tank). */
export function canRefine(game) {
  return game.ship.cargo.ice >= PRICES.refineIce && game.ship.fuel + 1 <= game.specs.fuelMax;
}

/** Boil ice into fuel in the hold's little refinery: 3 ice make 8 fuel. */
export function refineIce(game) {
  if (!canRefine(game)) return false;
  const ship = game.ship;
  ship.cargo.ice -= PRICES.refineIce;
  ship.fuel = Math.min(game.specs.fuelMax, ship.fuel + PRICES.refineFuel);
  addEntry(game, 'info', `Refined ${PRICES.refineIce} ice into ${PRICES.refineFuel} fuel`);
  return true;
}

/**
 * The Guild tug: a ship that is lost or helpless is hauled back to the station. The fee is 30% of
 * the credits and the hold is forfeited, but the survey data on board survives and the ship comes
 * back patched, with a little fuel and air. Nothing in the Reach is a dead end.
 */
export function towToStation(game, reason) {
  const ship = game.ship;
  const station = game.world.pois[0];
  const fee = Math.round(ship.credits * 0.3);
  ship.credits -= fee;
  for (const key of Object.keys(ship.cargo)) ship.cargo[key] = 0;
  ship.x = station.x;
  ship.y = station.y - station.r - 150;
  ship.vx = 0;
  ship.vy = 0;
  ship.angle = -Math.PI / 2;
  ship.angVel = 0;
  ship.hull = Math.max(ship.hull, game.specs.hullMax * 0.5);
  ship.fuel = Math.max(ship.fuel, game.specs.fuelMax * 0.4);
  ship.air = Math.max(ship.air, 60);
  game.nav.auto = false;
  game.nav.arrived = false;
  game.status = 'flying';
  game.airless = 0;
  game.tally.tows += 1;
  game.ui.mode = 'play';
  game.ui.card = null;
  addEntry(game, 'warn', `Towed home (${reason}): -${fee} cr, hold forfeited`);
  game.toasts.push({ title: 'GUILD TUG', text: `${reason}. Towed to Lantern Station (-${fee} cr)`, color: '#ff9a7a', age: 0, life: 4.2 });
}

/** Add `count` of a good to the hold as far as there is room; returns how many fit. */
export function stow(game, good, count) {
  const room = Math.max(0, game.specs.cargoMax - cargoCount(game.ship));
  const taken = Math.min(room, count);
  game.ship.cargo[good] += taken;
  return taken;
}
