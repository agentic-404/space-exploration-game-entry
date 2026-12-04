// The dock screen: sell the hold, buy fuel, air and repairs, and (at Lantern Station only) buy
// upgrades. Every button has a hotkey; stationAction is the one place a purchase happens, whether it
// came from a click or a key.
import { COLORS, GOODS, UPGRADES, VIEW } from './config.js';
import { buyAir, buyFuel, buyUpgrade, canRefine, cargoValue, quoteFuel, refineIce, repairHull, sellCargo, upgradeCost } from './economy.js';
import { button, grouped, meter, panel, roundRect, text } from './ui-kit.js';

const BOX = { x: 60, y: 56, w: 1160, h: 610 };
const UPGRADE_KEYS = Object.keys(UPGRADES);

/** Hotkeys on the dock screen: key code to the action id of the button it presses. */
export const STATION_KEYS = { KeyS: 'sell', KeyF: 'fuel', KeyA: 'air', KeyH: 'repair', KeyR: 'refine', Enter: 'launch', Escape: 'launch' };
UPGRADE_KEYS.forEach((key, index) => {
  STATION_KEYS[`Digit${index + 1}`] = `up:${key}`;
});

function airCost(game, poi) {
  const points = Math.ceil(100 - game.ship.air);
  return poi.kind === 'station' ? 0 : points * 2;
}

/** Do the thing a dock button says; returns 'launch' when the pilot is leaving. The result line goes on the screen. */
export function stationAction(game, id) {
  const station = game.ui.station;
  const poi = station.poi;
  const ship = game.ship;
  if (id === 'launch') return 'launch';
  if (id === 'sell') {
    const earned = sellCargo(game);
    station.notice = earned > 0 ? `Sold the hold: +${grouped(earned)} cr` : 'The hold is empty.';
  } else if (id === 'fuel') {
    const bought = buyFuel(game, poi, 999);
    station.notice = bought > 0 ? `Bought ${bought} fuel` : ship.fuel >= game.specs.fuelMax - 0.5 ? 'The tank is full.' : 'Not enough credits.';
  } else if (id === 'air') {
    if (poi.kind === 'station') {
      ship.air = 100;
      station.notice = 'Air tanks topped up (free at the station).';
    } else {
      const bought = buyAir(game);
      station.notice = bought > 0 ? `Bought ${bought}% air` : ship.air >= 99.5 ? 'The air tank is full.' : 'Not enough credits.';
    }
  } else if (id === 'repair') {
    const fixed = repairHull(game);
    station.notice = fixed > 0 ? `Hull patched: +${fixed}` : ship.hull >= game.specs.hullMax - 0.5 ? 'The hull is sound.' : 'Not enough credits.';
  } else if (id === 'refine') {
    station.notice = refineIce(game) ? 'Ice boiled into fuel.' : 'Needs 3 ice in the hold and room in the tank.';
  } else if (id.startsWith('up:')) {
    const key = id.slice(3);
    if (poi.kind !== 'station') station.notice = 'Upgrades are sold at Lantern Station.';
    else if (upgradeCost(ship, key) === null) station.notice = `${UPGRADES[key].name} is at its top level.`;
    else station.notice = buyUpgrade(game, key) ? `${UPGRADES[key].name} upgraded to level ${ship.upgrades[key]}` : 'Not enough credits.';
  }
  return null;
}

function cargoColumn(ctx, game, hits, hover, x, y) {
  const ship = game.ship;
  text(ctx, 'CARGO', x, y, { size: 15, weight: 900, color: COLORS.signal, spacing: 2.4 });
  let row = y + 36;
  for (const [key, good] of Object.entries(GOODS)) {
    const count = ship.cargo[key];
    ctx.fillStyle = good.color;
    roundRect(ctx, x, row - 14, 14, 14, 4);
    ctx.fill();
    text(ctx, good.name, x + 26, row, { size: 18, weight: 800, color: count > 0 ? COLORS.ink : COLORS.faint });
    text(ctx, `x${count}`, x + 170, row, { size: 18, weight: 800, color: count > 0 ? COLORS.ink : COLORS.faint, align: 'right', mono: true });
    text(ctx, `${good.price * count}`, x + 270, row, { size: 18, weight: 800, color: count > 0 ? COLORS.credit : COLORS.faint, align: 'right', mono: true });
    row += 32;
  }
  text(ctx, `Hold value`, x, row + 12, { size: 16, weight: 700, color: COLORS.dim });
  text(ctx, `${grouped(cargoValue(ship))} cr`, x + 270, row + 12, { size: 20, weight: 900, color: COLORS.credit, align: 'right', mono: true });
  button(ctx, hits, 'sell', x, row + 34, 280, 54, 'SELL ALL', { sub: cargoValue(ship) > 0 ? `+${grouped(cargoValue(ship))} cr` : 'nothing to sell', key: 'S', hover: hover === 'sell', disabled: cargoValue(ship) <= 0, accent: COLORS.credit });
}

function servicesColumn(ctx, game, hits, hover, x, y) {
  const poi = game.ui.station.poi;
  const ship = game.ship;
  const fuel = quoteFuel(game, poi);
  text(ctx, 'SERVICES', x, y, { size: 15, weight: 900, color: COLORS.signal, spacing: 2.4 });
  button(ctx, hits, 'fuel', x, y + 18, 300, 58, 'REFUEL TO FULL', { sub: fuel.units > 0 ? `+${fuel.units} fuel for ${grouped(fuel.cost)} cr (${poi.kind === 'depot' ? 8 : 5} cr each)` : 'tank is full', key: 'F', hover: hover === 'fuel', disabled: fuel.units <= 0 || ship.credits < 5, accent: COLORS.fuel });
  const air = airCost(game, poi);
  button(ctx, hits, 'air', x, y + 86, 300, 58, 'REFILL AIR', { sub: ship.air >= 99.5 ? 'air tank is full' : poi.kind === 'station' ? 'free at the station' : `${grouped(air)} cr`, key: 'A', hover: hover === 'air', disabled: ship.air >= 99.5, accent: COLORS.air });
  const repair = Math.ceil(game.specs.hullMax - ship.hull);
  button(ctx, hits, 'repair', x, y + 154, 300, 58, 'REPAIR HULL', { sub: repair > 0 ? `+${repair} hull for ${grouped(repair * 4)} cr` : 'hull is sound', key: 'H', hover: hover === 'repair', disabled: repair <= 0, accent: COLORS.hull });
  button(ctx, hits, 'refine', x, y + 222, 300, 58, 'REFINE ICE', { sub: '3 ice make 8 fuel (also R in flight)', key: 'R', hover: hover === 'refine', disabled: !canRefine(game), accent: '#9fe6ff' });
  text(ctx, 'Air at the station is always free.', x, y + 310, { size: 14, weight: 600, color: COLORS.dim });
  text(ctx, 'Depots sell fuel dearer (8 cr).', x, y + 332, { size: 14, weight: 600, color: COLORS.dim });
}

function upgradesColumn(ctx, game, hits, hover, x, y) {
  const ship = game.ship;
  const isStation = game.ui.station.poi.kind === 'station';
  text(ctx, 'UPGRADES', x, y, { size: 15, weight: 900, color: COLORS.signal, spacing: 2.4 });
  if (!isStation) {
    text(ctx, 'Upgrades are sold at Lantern Station.', x, y + 44, { size: 18, weight: 700, color: COLORS.dim });
    text(ctx, 'Bring credits home to buy range,', x, y + 78, { size: 16, weight: 600, color: COLORS.dim });
    text(ctx, 'cargo, hull and scanner power.', x, y + 102, { size: 16, weight: 600, color: COLORS.dim });
    return;
  }
  UPGRADE_KEYS.forEach((key, index) => {
    const upgrade = UPGRADES[key];
    const level = ship.upgrades[key];
    const cost = upgradeCost(ship, key);
    const rowY = y + 4 + index * 58;
    text(ctx, upgrade.name, x, rowY + 16, { size: 18, weight: 900, color: COLORS.ink });
    text(ctx, upgrade.effect, x, rowY + 34, { size: 14, weight: 600, color: COLORS.dim });
    for (let pip = 0; pip < upgrade.costs.length; pip += 1) {
      ctx.fillStyle = pip < level ? COLORS.good : 'rgba(255,255,255,0.14)';
      roundRect(ctx, x + pip * 34, rowY + 41, 28, 7, 3);
      ctx.fill();
    }
    button(ctx, hits, `up:${key}`, x + 220, rowY, 150, 50, cost === null ? 'MAX' : `${grouped(cost)} cr`, { key: String(index + 1), hover: hover === `up:${key}`, disabled: cost === null || ship.credits < cost, size: 18, accent: COLORS.credit });
  });
}

/** Paint the dock screen; `hits` collects the buttons, `hover` is the id under the mouse. */
export function drawStation(ctx, game, hits, time, hover) {
  const station = game.ui.station;
  const poi = station.poi;
  ctx.fillStyle = 'rgba(2,5,14,0.8)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, BOX.x, BOX.y, BOX.w, BOX.h, { title: `DOCKED · ${poi.kind === 'station' ? 'HOME PORT' : 'DEPOT'}`, accent: COLORS.fuel, radius: 16, fill: 'rgba(7,12,30,0.97)' });
  text(ctx, poi.name.toUpperCase(), BOX.x + 28, BOX.y + 76, { size: 38, weight: 900, color: '#ffffff', spacing: 3 });
  text(ctx, `${grouped(game.ship.credits)} cr`, BOX.x + BOX.w - 28, BOX.y + 76, { size: 38, weight: 900, color: COLORS.credit, align: 'right', mono: true });
  const notice = station.notice || (station.uploaded > 0 ? `Survey data uploaded: +${grouped(station.uploaded)} cr` : 'Welcome back. Everything you carry can be sold here.');
  text(ctx, notice, BOX.x + 28, BOX.y + 108, { size: 19, weight: 700, color: station.notice || station.uploaded > 0 ? COLORS.good : COLORS.dim, maxWidth: BOX.w - 56 });
  ctx.fillStyle = 'rgba(140,175,255,0.22)';
  ctx.fillRect(BOX.x + 26, BOX.y + 124, BOX.w - 52, 1.5);
  const top = BOX.y + 158;
  cargoColumn(ctx, game, hits, hover, BOX.x + 28, top);
  servicesColumn(ctx, game, hits, hover, BOX.x + 380, top);
  upgradesColumn(ctx, game, hits, hover, BOX.x + 740, top);
  // The ship's gauges, so the pilot can see what a purchase fixes.
  const gauges = [['FUEL', game.ship.fuel / game.specs.fuelMax, COLORS.fuel, `${Math.ceil(game.ship.fuel)}/${game.specs.fuelMax}`], ['AIR', game.ship.air / 100, COLORS.air, `${Math.ceil(game.ship.air)}%`], ['HULL', game.ship.hull / game.specs.hullMax, COLORS.hull, `${Math.ceil(game.ship.hull)}/${game.specs.hullMax}`]];
  gauges.forEach(([label, value, color, readout], index) => {
    const gx = BOX.x + 28;
    const gy = BOX.y + BOX.h - 112 + index * 32;
    text(ctx, label, gx, gy, { size: 14, weight: 900, color: COLORS.dim, spacing: 2 });
    meter(ctx, gx + 54, gy - 13, 130, 14, value, color);
    text(ctx, readout, gx + 198, gy, { size: 18, weight: 800, color: COLORS.ink, mono: true });
  });
  button(ctx, hits, 'launch', BOX.x + BOX.w - 28 - 320, BOX.y + BOX.h - 76, 320, 56, 'LAUNCH', { key: 'ENTER', hover: hover === 'launch', accent: COLORS.good, size: 22 });
}
