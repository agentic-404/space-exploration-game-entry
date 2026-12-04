// The map: a seeded, tiered sky. createWorld(seed) lays out Lantern Station at the centre, then
// four rings of worlds, belts, wrecks, stars and relays. Depots between the rings are the
// stepping stones that make a deeper trip possible; the relays form a spiral to the Lantern Gate.
import { BASE_VALUE, TIERS, WORLD, tierAt } from './config.js';
import { createRng } from './rng.js';
import { createNamer, romanNumeral } from './names.js';

const TAU = Math.PI * 2;

/** Kinds whose mass bends the ship's path. */
const HEAVY = new Set(['planet', 'moon', 'gas', 'star', 'hole']);

const PLANET_BIOMES = [
  { tier: 0, weights: { rocky: 30, desert: 20, ocean: 25, ice: 25 } },
  { tier: 1, weights: { ocean: 24, ice: 20, desert: 20, toxic: 18, rocky: 18 } },
  { tier: 2, weights: { lava: 30, toxic: 22, barren: 18, crystal: 15, desert: 15 } },
  { tier: 3, weights: { crystal: 30, ice: 20, barren: 20, lava: 15, ocean: 15 } },
];

const BIOME_TRAITS = {
  rocky: [['ore-veins', 0.65], ['caves', 0.35], ['craters', 0.4]],
  desert: [['dunes', 0.7], ['ruins', 0.3], ['ore-veins', 0.3]],
  ocean: [['life', 0.55], ['archipelago', 0.5], ['ruins', 0.15]],
  ice: [['ice-caps', 0.9], ['geysers', 0.45], ['caves', 0.3]],
  lava: [['volcanic', 0.9], ['crystal-vents', 0.5]],
  toxic: [['acid-seas', 0.6], ['spore-fields', 0.45]],
  crystal: [['crystal-forest', 0.9], ['resonance', 0.45]],
  barren: [['craters', 0.8], ['ore-veins', 0.4], ['ruins', 0.12]],
};

const GAS_PALETTES = ['amber', 'teal', 'rose', 'slate'];
const STAR_CLASSES = ['gold', 'red', 'blue'];

/** Surface gravity (units/s^2 at the surface) by kind: the pull is mu / d^2 with mu = g * r^2. */
const SURFACE_GRAVITY = { planet: 150, moon: 80, gas: 190, star: 260 };

function pickWeighted(rng, weights) {
  const entries = Object.entries(weights);
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = rng.next() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function newPoi(world, fields) {
  const poi = {
    id: `p${String(world.pois.length).padStart(2, '0')}`,
    kind: 'planet',
    biome: 'rocky',
    name: 'Unnamed',
    tier: 0,
    x: 0,
    y: 0,
    r: 100,
    parent: null,
    traits: [],
    value: 0,
    seed: 0,
    light: -1.1,
    level: 0,
    surveyed: false,
    depleted: false,
    ...fields,
  };
  poi.tier = tierAt(Math.hypot(poi.x, poi.y)).id;
  world.pois.push(poi);
  world.byId.set(poi.id, poi);
  return poi;
}

function valueOf(rng, kind, tier) {
  return Math.round((BASE_VALUE[kind] ?? 60) * TIERS[tier].mult * rng.range(0.85, 1.25));
}

function rollTraits(rng, biome, tier) {
  const traits = [];
  for (const [name, chance] of BIOME_TRAITS[biome] ?? []) if (rng.chance(chance)) traits.push(name);
  if (traits.length === 0) traits.push(BIOME_TRAITS[biome]?.[0]?.[0] ?? 'craters');
  if (!traits.includes('ruins') && rng.chance(0.05 + tier * 0.06)) traits.push('ruins');
  return traits;
}

function makePlanet(world, rng, namer, x, y, forced) {
  const tier = tierAt(Math.hypot(x, y)).id;
  const biome = forced?.biome ?? pickWeighted(rng, PLANET_BIOMES[tier].weights);
  const poi = newPoi(world, {
    kind: 'planet',
    biome,
    name: namer.system(),
    x,
    y,
    r: Math.round(rng.range(125, 205) + tier * 8),
    traits: forced?.traits ?? rollTraits(rng, biome, tier),
    seed: rng.int(1, 1e9),
    light: rng.range(-2.5, -0.35),
    rings: forced?.rings ?? rng.chance(0.08 + tier * 0.05),
    ringTilt: rng.range(-0.5, 0.5),
  });
  poi.value = valueOf(rng, 'planet', poi.tier);
  addMoons(world, rng, namer, poi, forced?.moons ?? (rng.chance(0.55) ? rng.int(1, 2) : 0));
  return poi;
}

function makeGasGiant(world, rng, namer, x, y, forced) {
  const poi = newPoi(world, {
    kind: 'gas',
    biome: forced?.palette ?? rng.pick(GAS_PALETTES),
    name: namer.system(),
    x,
    y,
    r: Math.round(rng.range(330, 470)),
    traits: ['skim-zone', rng.chance(0.5) ? 'great-storm' : 'banded-clouds'],
    seed: rng.int(1, 1e9),
    light: rng.range(-2.4, -0.4),
    rings: forced?.rings ?? rng.chance(0.55),
    ringTilt: rng.range(-0.45, 0.45),
  });
  poi.value = valueOf(rng, 'gas', poi.tier);
  addMoons(world, rng, namer, poi, forced?.moons ?? rng.int(1, 3));
  return poi;
}

function addMoons(world, rng, namer, parent, count) {
  const biomes = ['ice', 'rocky', 'barren', 'rocky', 'ice'];
  for (let index = 0; index < count; index += 1) {
    const biome = rng.pick(biomes);
    const orbit = parent.r * (2.2 + index * 0.85) + rng.range(60, 150);
    const moon = newPoi(world, {
      kind: 'moon',
      biome,
      name: namer.moon(parent.name, index),
      x: parent.x + orbit,
      y: parent.y,
      r: Math.round(rng.range(38, 68)),
      parent: parent.id,
      orbitRadius: orbit,
      orbitSpeed: rng.range(0.03, 0.065) * rng.sign(),
      orbitPhase: rng.range(0, TAU),
      traits: rollTraits(rng, biome, parent.tier),
      seed: rng.int(1, 1e9),
      light: parent.light,
    });
    moon.value = valueOf(rng, 'moon', moon.tier);
  }
}

function makeStar(world, rng, namer, x, y) {
  const poi = newPoi(world, {
    kind: 'star',
    biome: rng.pick(STAR_CLASSES),
    name: `${namer.system()} Prime`,
    x,
    y,
    r: Math.round(rng.range(620, 820)),
    traits: ['corona', 'flares'],
    seed: rng.int(1, 1e9),
  });
  poi.value = valueOf(rng, 'star', poi.tier);
  return poi;
}

function makeBlackHole(world, rng, namer, x, y) {
  const poi = newPoi(world, {
    kind: 'hole',
    biome: 'singularity',
    name: `${namer.system()} Maw`,
    x,
    y,
    r: 120,
    traits: ['accretion-disc', 'tidal-shear'],
    seed: rng.int(1, 1e9),
    diskRadius: 560,
  });
  poi.value = valueOf(rng, 'hole', poi.tier);
  return poi;
}

function makeBelt(world, rng, namer, x, y) {
  const poi = newPoi(world, {
    kind: 'belt',
    biome: 'rubble',
    name: `${namer.system()} Belt`,
    x,
    y,
    r: Math.round(rng.range(520, 720)),
    traits: ['ore-rich'],
    seed: rng.int(1, 1e9),
  });
  poi.rocks = [];
  const count = rng.int(20, 28);
  for (let index = 0; index < count; index += 1) {
    const angle = rng.range(0, TAU);
    const reach = Math.sqrt(rng.next()) * poi.r;
    poi.rocks.push({ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, r: Math.round(rng.range(16, 46)), seed: rng.int(1, 1e9), spin: rng.range(-0.3, 0.3), crystal: rng.chance(0.08 + poi.tier * 0.05), mined: false });
  }
  poi.value = valueOf(rng, 'belt', poi.tier);
  return poi;
}

function makeDerelict(world, rng, namer, x, y) {
  const poi = newPoi(world, {
    kind: 'derelict',
    biome: 'wreck',
    name: namer.wreck(),
    x,
    y,
    r: 52,
    traits: ['hull-breach', rng.chance(0.5) ? 'data-core' : 'fuel-cache'],
    seed: rng.int(1, 1e9),
  });
  poi.value = valueOf(rng, 'derelict', poi.tier);
  return poi;
}

function makeRelay(world, rng, index, x, y) {
  const poi = newPoi(world, {
    kind: 'relay',
    biome: 'beacon',
    name: `Whisper Relay ${romanNumeral(index)}`,
    x,
    y,
    r: 70,
    traits: ['signal-source'],
    seed: rng.int(1, 1e9),
    relayIndex: index,
  });
  poi.value = valueOf(rng, 'relay', poi.tier);
  return poi;
}

function makeDepot(world, rng, name, x, y) {
  const poi = newPoi(world, { kind: 'depot', biome: 'outpost', name, x, y, r: 84, traits: ['fuel-pumps'], seed: rng.int(1, 1e9) });
  poi.value = valueOf(rng, 'depot', poi.tier);
  return poi;
}

/** A free spot between `from` and `to` from the origin, `gap` clear of every non-moon body so far. */
function freeSpot(world, rng, from, to, gap, angle) {
  let best = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const reach = rng.range(from, to);
    const bearing = angle !== undefined && attempt < 30 ? angle + rng.range(-0.25, 0.25) * (1 + attempt / 6) : rng.range(0, TAU);
    const x = Math.cos(bearing) * reach;
    const y = Math.sin(bearing) * reach;
    let nearest = Infinity;
    for (const poi of world.pois) {
      if (poi.kind === 'moon') continue;
      nearest = Math.min(nearest, Math.hypot(poi.x - x, poi.y - y) - (poi.kind === 'star' ? poi.r : 0));
    }
    if (nearest >= gap) return { x, y };
    if (best === null || nearest > best.nearest) best = { x, y, nearest };
  }
  return best;
}

function makeSystem(world, rng, namer, kind, from, to, gap, angle) {
  const spot = freeSpot(world, rng, from, to, gap, angle);
  if (kind === 'gas') return makeGasGiant(world, rng, namer, spot.x, spot.y);
  if (kind === 'belt') return makeBelt(world, rng, namer, spot.x, spot.y);
  if (kind === 'derelict') return makeDerelict(world, rng, namer, spot.x, spot.y);
  if (kind === 'star') return makeStar(world, rng, namer, spot.x, spot.y);
  if (kind === 'hole') return makeBlackHole(world, rng, namer, spot.x, spot.y);
  return makePlanet(world, rng, namer, spot.x, spot.y);
}

const TIER_MIX = [
  null,
  { planet: 42, gas: 16, belt: 14, derelict: 14, star: 14 },
  { planet: 38, gas: 16, belt: 12, derelict: 10, star: 18 },
  { planet: 40, gas: 15, belt: 10, derelict: 12, star: 12, hole: 6 },
];

/** Lay out a whole sky from a seed. The first body is always Lantern Station at (0, 0). */
export function createWorld(seed) {
  const rng = createRng(seed ^ 0x51ed270b);
  const namer = createNamer(rng);
  const world = { seed, radius: WORLD.radius, pois: [], byId: new Map(), relays: [], depots: [], gate: null };

  const station = newPoi(world, { kind: 'station', biome: 'outpost', name: 'Lantern Station', x: 0, y: 0, r: WORLD.stationRadius, level: 2, traits: ['dock', 'market', 'drydock'], seed: 7 });
  station.value = 0;

  // The Hearth: a curated first ring, so the first minutes always hold a world to land on, a wreck,
  // a belt to mine, a ringed giant to skim and the first relay.
  const start = rng.range(0, TAU);
  makePlanet(world, rng, namer, Math.cos(start) * 2650, Math.sin(start) * 2650, { biome: 'ocean', moons: 1, traits: ['life', 'archipelago', 'ruins'] });
  makeDerelict(world, rng, namer, Math.cos(start + 2.45) * 2150, Math.sin(start + 2.45) * 2150);
  makeBelt(world, rng, namer, Math.cos(start + 4.0) * 3700, Math.sin(start + 4.0) * 3700);
  makeGasGiant(world, rng, namer, Math.cos(start + 1.35) * 4500, Math.sin(start + 1.35) * 4500, { rings: true, moons: 2, palette: 'amber' });
  const relayAngles = [start + 5.25];
  for (let index = 1; index < 4; index += 1) relayAngles.push(relayAngles[index - 1] + 1.25 + rng.range(-0.15, 0.2));
  const radii = [5250, 10300, 16800, 24100];
  const counts = [0, 6, 7, 7];
  const depotRadii = [0, 8300, 14600, 21400];
  const depotNames = ['', 'Verge Depot', 'Cinder Depot', 'Veil Depot'];

  for (let ring = 0; ring < 4; ring += 1) {
    const tier = TIERS[ring];
    if (ring > 0) {
      const mix = { ...TIER_MIX[ring] };
      for (let index = 0; index < counts[ring]; index += 1) {
        // The first body of the two middle rings is always a star: a hot, bright place to steer around.
        const kind = index === 0 && (ring === 1 || ring === 2) ? 'star' : pickWeighted(rng, mix);
        makeSystem(world, rng, namer, kind, tier.from + 400, tier.to - 300, 2300);
      }
      const depotSpot = freeSpot(world, rng, depotRadii[ring] - 400, depotRadii[ring] + 400, 1900, relayAngles[ring] - 0.6);
      world.depots.push(makeDepot(world, rng, depotNames[ring], depotSpot.x, depotSpot.y));
    }
    const relaySpot = freeSpot(world, rng, radii[ring] - 250, radii[ring] + 250, 1800, relayAngles[ring]);
    world.relays.push(makeRelay(world, rng, ring + 1, relaySpot.x, relaySpot.y));
  }
  makeSystem(world, rng, namer, 'hole', 13500, 19000, 2800);

  const gateAngle = relayAngles[3] + 1.2;
  world.gate = newPoi(world, { kind: 'gate', biome: 'megastructure', name: 'The Lantern Gate', x: Math.cos(gateAngle) * 29000, y: Math.sin(gateAngle) * 29000, r: 260, traits: ['ring-structure'], seed: rng.int(1, 1e9) });
  world.gate.value = valueOf(rng, 'gate', 3);
  for (let index = 0; index < world.relays.length; index += 1) world.relays[index].nextId = (world.relays[index + 1] ?? world.gate).id;

  updateOrbits(world, 0);
  return world;
}

/** Put every moon where its orbit says it is at `time` (seconds since launch). */
export function updateOrbits(world, time) {
  for (const poi of world.pois) {
    if (poi.parent === null) continue;
    const parent = world.byId.get(poi.parent);
    const angle = poi.orbitPhase + poi.orbitSpeed * time;
    poi.x = parent.x + Math.cos(angle) * poi.orbitRadius;
    poi.y = parent.y + Math.sin(angle) * poi.orbitRadius;
  }
}

/** How fast a body moves, written into `out` as vx, vy: moons ride their orbit, everything else is still. */
export function poiVelocity(world, poi, out) {
  out.vx = 0;
  out.vy = 0;
  if (poi.parent === null) return out;
  const parent = world.byId.get(poi.parent);
  const angle = Math.atan2(poi.y - parent.y, poi.x - parent.x);
  out.vx = -Math.sin(angle) * poi.orbitRadius * poi.orbitSpeed;
  out.vy = Math.cos(angle) * poi.orbitRadius * poi.orbitSpeed;
  return out;
}

/** The pull of everything heavy: a list of { poi, mu, reach } the flight model sums each step. */
export function gravitySources(world) {
  const sources = [];
  for (const poi of world.pois) {
    if (!HEAVY.has(poi.kind)) continue;
    const mu = poi.kind === 'hole' ? 3.2e7 : SURFACE_GRAVITY[poi.kind] * poi.r * poi.r;
    const reach = poi.kind === 'hole' ? 3600 : poi.r * (poi.kind === 'star' ? 6 : 7);
    sources.push({ poi, mu, reach });
  }
  return sources;
}

/** Every body a ship should steer round, with the clear radius to keep: worlds, stars, holes and belts. */
export function obstaclesOf(world) {
  const obstacles = [];
  for (const poi of world.pois) {
    let clear = 0;
    if (poi.kind === 'planet' || poi.kind === 'moon') clear = poi.r + 170;
    else if (poi.kind === 'gas') clear = poi.r * 1.55;
    else if (poi.kind === 'star') clear = poi.r * 1.9;
    else if (poi.kind === 'hole') clear = 1500;
    else if (poi.kind === 'belt') clear = poi.r + 90;
    if (clear > 0) obstacles.push({ poi, clear });
  }
  return obstacles;
}

/** The nearest body to (x, y) that passes `accept` (all of them when omitted), or null. */
export function nearestPoi(world, x, y, accept) {
  let best = null;
  let bestDistance = Infinity;
  for (const poi of world.pois) {
    if (accept && !accept(poi)) continue;
    const d = Math.hypot(poi.x - x, poi.y - y) - poi.r;
    if (d < bestDistance) {
      bestDistance = d;
      best = poi;
    }
  }
  return best;
}

/** Whether a ship can set down on this kind of body. */
export function isLandable(poi) {
  return poi.kind === 'planet' || poi.kind === 'moon';
}

/** Whether a body is a place to dock: the station or a depot. */
export function isDock(poi) {
  return poi.kind === 'station' || poi.kind === 'depot';
}
