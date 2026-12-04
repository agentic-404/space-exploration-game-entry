// Every tuning number, palette and table of Lantern Reach in one place. Distances are world
// units ("km" on screen), time is seconds, the logical screen is a fixed 1280x720 that the
// renderer scales to the window.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
export const MAX_FRAME = 0.25;

export const WORLD = { radius: 30500, stationRadius: 96 };

/** Rings of the map, centre out. A deeper ring pays more for every find and is further from fuel. */
export const TIERS = [
  { id: 0, name: 'HEARTH', blurb: 'charted and quiet', from: 0, to: 6200, mult: 1, hue: 214 },
  { id: 1, name: 'AMBER VERGE', blurb: 'old trade lanes', from: 6200, to: 12600, mult: 1.8, hue: 32 },
  { id: 2, name: 'CINDER DEEP', blurb: 'hot and unmapped', from: 12600, to: 20200, mult: 3, hue: 352 },
  { id: 3, name: 'THE VEIL', blurb: 'where the lanterns end', from: 20200, to: 31000, mult: 5, hue: 272 },
];

export function tierAt(distance) {
  for (let index = TIERS.length - 1; index > 0; index -= 1) {
    if (distance >= TIERS[index].from) return TIERS[index];
  }
  return TIERS[0];
}

/** The survey skiff "Wick": flight model, tanks and scanner. */
export const SHIP = {
  length: 78,
  hitRadius: 26,
  turnRate: 3.6,
  mainThrust: 330,
  boostThrust: 580,
  retroThrust: 210,
  // Drag is a light linear term plus a quadratic one, so speed costs fuel faster than distance
  // does: cruising at half speed uses about half the fuel per kilometre. Main engine tops out near
  // 700 u/s, the afterburner near 940.
  dragLinear: 0.05,
  dragQuad: 0.0006,
  burnMain: 2.9,
  burnBoost: 9.5,
  burnRetro: 1.4,
  speedCap: 1300,
  fuelStart: 44,
  fuelPerTank: 20,
  airStart: 100,
  airDrain: 0.3,
  hullStart: 100,
  hullPerPlate: 30,
  chargeMax: 100,
  chargeRegen: 7,
  cargoStart: 12,
  cargoPerHold: 6,
  pingCost: 32,
  pingSpeed: 2600,
  pingRange: 4200,
  pingCooldown: 1.1,
  analyzeRange: 780,
  analyzeTime: 2.6,
  landClearance: 200,
  landSpeed: 170,
  dockRange: 230,
  dockSpeed: 190,
  mineRange: 320,
  mineTime: 1.3,
  skimFuelPerSecond: 5.2,
  skimHullPerSecond: 2.2,
  engineBurnCut: 0.12,
  recyclerCut: 0.2,
  scannerBoost: 0.3,
};

/** Cargo goods: what the hold carries and what the station pays. */
export const GOODS = {
  ore: { name: 'ORE', price: 14, color: '#c9a27a' },
  ice: { name: 'ICE', price: 18, color: '#9fe6ff' },
  crystal: { name: 'CRYSTAL', price: 62, color: '#e08cff' },
  relic: { name: 'RELIC', price: 240, color: '#ffd166' },
};

export const PRICES = { fuel: 5, depotFuel: 8, repair: 4, air: 2, refineIce: 3, refineFuel: 8 };

export const UPGRADES = {
  tank: { name: 'FUEL TANK', effect: '+20 fuel', costs: [320, 700, 1250] },
  engine: { name: 'ECO DRIVE', effect: '-12% fuel burn', costs: [380, 800, 1400] },
  hull: { name: 'HULL PLATES', effect: '+30 hull', costs: [260, 560, 980] },
  hold: { name: 'CARGO HOLD', effect: '+6 slots', costs: [260, 560, 980] },
  scanner: { name: 'LANTERN LENS', effect: '+30% range, faster scans', costs: [340, 720, 1300] },
  recycler: { name: 'AIR RECYCLER', effect: '-20% air use', costs: [240, 520, 900] },
};

/** What a find is worth before the ring multiplier. */
export const BASE_VALUE = { planet: 95, moon: 55, gas: 115, belt: 60, derelict: 135, star: 150, hole: 280, relay: 260, gate: 900, depot: 80 };

export const FRAGMENTS_NEEDED = 4;

export const COLORS = {
  ink: '#eef4ff',
  dim: '#8da2c4',
  faint: '#53688a',
  panel: 'rgba(7, 12, 28, 0.74)',
  panelEdge: 'rgba(120, 175, 255, 0.38)',
  fuel: '#ffb040',
  air: '#55d8ff',
  hull: '#79f2a0',
  charge: '#b79cff',
  credit: '#ffd86b',
  data: '#6fe8d2',
  warn: '#ff6a6a',
  good: '#8dff9f',
  signal: '#ffe27a',
  relay: '#ff7ad9',
  accent: '#4fb4ff',
};

export const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, "Liberation Sans", sans-serif';
export const MONO = 'Consolas, "SF Mono", Menlo, "Liberation Mono", monospace';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'lantern-reach.best';
