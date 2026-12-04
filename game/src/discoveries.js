// What the Reach holds and what finding it does: analysis results, the Whisper fragments, and the
// event cards offered on a landing or a wreck. Every outcome is rolled from a seed built from the
// body and the choice, so a world always gives the same answer however often the game restarts.
import { COLORS, FRAGMENTS_NEEDED, GOODS, TIERS } from './config.js';
import { addEntry, addToast, announce } from './journal.js';
import { addRing, addShake, emitSparks } from './effects.js';
import { stow } from './economy.js';
import { createRng, hashString } from './rng.js';

const BIOME_LABEL = { ocean: 'OCEAN WORLD', ice: 'ICE WORLD', desert: 'DESERT WORLD', rocky: 'ROCKY WORLD', lava: 'LAVA WORLD', toxic: 'TOXIC WORLD', crystal: 'CRYSTAL WORLD', barren: 'BARREN WORLD' };

const TRAIT_LABEL = {
  'ore-veins': 'ore veins', caves: 'caves', craters: 'crater fields', dunes: 'dune seas', ruins: 'ancient ruins', life: 'life signs', archipelago: 'island chains',
  'ice-caps': 'ice caps', geysers: 'geysers', volcanic: 'volcanism', 'crystal-vents': 'crystal vents', 'acid-seas': 'acid seas', 'spore-fields': 'spore fields',
  'crystal-forest': 'crystal forests', resonance: 'a resonance', 'skim-zone': 'a fuel skim zone', 'great-storm': 'a great storm', 'banded-clouds': 'banded clouds',
  corona: 'a bright corona', flares: 'flares', 'accretion-disc': 'an accretion disc', 'tidal-shear': 'tidal shear', 'ore-rich': 'rich ore', 'hull-breach': 'a hull breach',
  'data-core': 'an intact data core', 'fuel-cache': 'a fuel cache', 'signal-source': 'a signal source', 'ring-structure': 'a ring structure', dock: 'a dock', market: 'a market', drydock: 'a drydock', 'fuel-pumps': 'fuel pumps',
};

/** The short type line of a body: "OCEAN WORLD", "GAS GIANT", "ASTEROID BELT"... */
export function kindLabel(poi) {
  switch (poi.kind) {
    case 'planet': return BIOME_LABEL[poi.biome];
    case 'moon': return `MOON · ${poi.biome.toUpperCase()}`;
    case 'gas': return 'GAS GIANT';
    case 'star': return `${poi.biome.toUpperCase()} STAR`;
    case 'hole': return 'BLACK HOLE';
    case 'belt': return 'ASTEROID BELT';
    case 'derelict': return 'DERELICT';
    case 'relay': return 'WHISPER RELAY';
    case 'gate': return 'LANTERN GATE';
    case 'depot': return 'FUEL DEPOT';
    default: return 'STATION';
  }
}

/** Whether the pilot knows what a body is: analysed, or a kind the Whisper and the chart name outright. */
export function isNamed(poi) {
  return poi.level >= 2 || poi.kind === 'relay' || poi.kind === 'gate' || poi.kind === 'depot' || poi.kind === 'station';
}

export function traitText(poi) {
  return poi.traits.map((trait) => TRAIT_LABEL[trait] ?? trait).join(', ');
}

const WHISPERS = [
  'The lanterns were never beacons. They were anchors, hung one by one to hold the dark in place.',
  'Each light you kindle pushes the Veil back, and something at the rim listens to the glow.',
  'It is not hostile. It is patient. It has waited a long time for a lantern to come all the way out.',
  'The Gate opens for a light that has heard all four relays. Carry yours to the edge of the Reach.',
];

function seeded(game, poi, label) {
  return createRng(hashString(`${game.seed}:${poi.id}:${label}`));
}

/** Add goods to the hold, telling the pilot if some did not fit; returns the report fragment. */
function gain(game, good, count) {
  const taken = stow(game, good, count);
  if (taken === 0) return `hold full: ${count} ${GOODS[good].name} left behind`;
  return taken < count ? `+${taken} ${GOODS[good].name} (hold full, ${count - taken} left)` : `+${count} ${GOODS[good].name}`;
}

function spend(game, field, amount) {
  game.ship[field] = Math.max(0, game.ship[field] - amount);
}

function hurt(game, amount) {
  spend(game, 'hull', amount);
  addShake(game.fx, 0.7);
  announce(game, 'hit');
}

const sparkle = (game, poi, count) => emitSparks(game.fx, poi.x, poi.y, count, [255, 226, 130], 260);

/** Surface and wreck actions by trait: label, a promise of what it gives, and what it does. */
const ACTIONS = {
  'ore-veins': { label: 'Mine the ore veins', detail: '+ORE 5-9 · -6 AIR', run: (g, p, r) => { spend(g, 'air', 6); return [gain(g, 'ore', r.int(5, 9))]; } },
  'ice-caps': { label: 'Drill the ice caps', detail: '+ICE 5-8 · -6 AIR', run: (g, p, r) => { spend(g, 'air', 6); return [gain(g, 'ice', r.int(5, 8))]; } },
  geysers: { label: 'Capture geyser vapour', detail: '+ICE 3-5, +FUEL 6 · -5 AIR', run: (g, p, r) => { spend(g, 'air', 5); g.ship.fuel = Math.min(g.specs.fuelMax, g.ship.fuel + 6); return [gain(g, 'ice', r.int(3, 5)), '+6 FUEL']; } },
  caves: {
    label: 'Explore the caves', detail: 'CRYSTAL, a cave-in risk · -8 AIR',
    run: (g, p, r) => {
      spend(g, 'air', 8);
      const roll = r.next();
      if (roll < 0.58) return [gain(g, 'crystal', r.int(1, 3)), 'Crystal seams glitter in your lamps.'];
      if (roll < 0.84) { hurt(g, 14); return ['The roof gives way. -14 HULL', gain(g, 'ore', 3)]; }
      return [gain(g, 'ore', 4), 'Nothing but dust and echoes.'];
    },
  },
  life: { label: 'Sample the biosphere', detail: '+CRYSTAL 2, +AIR 25', run: (g, p, r) => { g.ship.air = Math.min(100, g.ship.air + 25); g.ship.data += Math.round(p.value * 0.4); return [gain(g, 'crystal', 2), '+25 AIR (breathable)', `+${Math.round(p.value * 0.4)} data`]; } },
  archipelago: { label: 'Rest on the shore', detail: '+AIR 35, +HULL 12', run: (g) => { g.ship.air = Math.min(100, g.ship.air + 35); g.ship.hull = Math.min(g.specs.hullMax, g.ship.hull + 12); return ['+35 AIR', '+12 HULL — hull patched with beach glass']; } },
  ruins: {
    label: 'Excavate the ruins', detail: 'RELIC chance, a trap risk · -10 AIR',
    run: (g, p, r) => {
      spend(g, 'air', 10);
      const roll = r.next();
      if (roll < 0.5) return [gain(g, 'relic', 1), 'A sealed vault, still warm.'];
      if (roll < 0.8) { const bonus = Math.round(p.value * 0.9); g.ship.data += bonus; return [`Wall inscriptions copied: +${bonus} data`]; }
      hurt(g, 18);
      return ['A defence turret wakes. -18 HULL', gain(g, 'ore', 2)];
    },
  },
  volcanic: { label: 'Harvest lava crystals', detail: '+CRYSTAL 2-4 · -10 HULL', run: (g, p, r) => { hurt(g, 10); return [gain(g, 'crystal', r.int(2, 4))]; } },
  'crystal-vents': { label: 'Cut the vent crystals', detail: '+CRYSTAL 2-3 · -5 AIR', run: (g, p, r) => { spend(g, 'air', 5); return [gain(g, 'crystal', r.int(2, 3))]; } },
  'crystal-forest': { label: 'Fell the crystal forest', detail: '+CRYSTAL 3-5 · -8 AIR', run: (g, p, r) => { spend(g, 'air', 8); return [gain(g, 'crystal', r.int(3, 5))]; } },
  resonance: { label: 'Tune to the resonance', detail: '+DATA, charts a neighbour', run: (g, p) => { const bonus = Math.round(p.value * 1.2); g.ship.data += bonus; const found = revealNeighbours(g, p, 2); return [`+${bonus} data`, found]; } },
  'spore-fields': { label: 'Gather the spores', detail: '+CRYSTAL 1 · -8 AIR', run: (g, p, r) => { spend(g, 'air', 8); return [gain(g, 'crystal', 1), 'The filters clog, the readings sing.']; } },
  dunes: { label: 'Survey the dune sea', detail: '+DATA · -4 AIR', run: (g, p) => { spend(g, 'air', 4); const bonus = Math.round(p.value * 0.5); g.ship.data += bonus; return [`+${bonus} data`]; } },
  craters: { label: 'Scan the crater fields', detail: '+DATA, ORE 2-3 · -4 AIR', run: (g, p, r) => { spend(g, 'air', 4); const bonus = Math.round(p.value * 0.4); g.ship.data += bonus; return [`+${bonus} data`, gain(g, 'ore', r.int(2, 3))]; } },
  'acid-seas': { label: 'Distil the acid seas', detail: '+ICE 3-4 · -6 HULL', run: (g, p, r) => { hurt(g, 6); return [gain(g, 'ice', r.int(3, 4))]; } },
  'hull-breach': {
    label: 'Cut into the hull', detail: '+ORE 4-6, a reactor-leak risk',
    run: (g, p, r) => (r.chance(0.25) ? (hurt(g, 12), ['The reactor vents. -12 HULL', gain(g, 'ore', 2)]) : [gain(g, 'ore', r.int(4, 6))]),
  },
  'data-core': { label: 'Pull the data core', detail: '+DATA, RELIC chance', run: (g, p, r) => { const bonus = Math.round(p.value * 0.7); g.ship.data += bonus; return r.chance(0.3) ? [`+${bonus} data`, gain(g, 'relic', 1)] : [`+${bonus} data`]; } },
  'fuel-cache': { label: 'Siphon the fuel cache', detail: '+FUEL 14-22', run: (g, p, r) => { const amount = r.int(14, 22); g.ship.fuel = Math.min(g.specs.fuelMax, g.ship.fuel + amount); return [`+${amount} FUEL`]; } },
};

/** Chart up to `count` of the nearest bodies nobody has seen yet; returns a sentence for the log. */
export function revealNeighbours(game, from, count) {
  const unseen = game.world.pois.filter((poi) => poi.level === 0 && poi.kind !== 'moon');
  unseen.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
  const found = unseen.slice(0, count);
  for (const poi of found) poi.level = 1;
  if (found.length === 0) return 'No unseen signals remain nearby.';
  addEntry(game, 'ping', `Chart cross-check: ${found.map((poi) => poi.name).join(' and ')} marked on the chart`);
  return `Charted: ${found.map((poi) => poi.name).join(', ')}`;
}

function openCard(game, card) {
  game.ui.mode = 'card';
  game.ui.card = { result: [], ...card };
}

/** The story card: a plain page of text with one button. */
function storyCard(game, title, subtitle, lines, poi) {
  openCard(game, { kind: 'story', poi, title, subtitle, lines, options: [], footer: 'CONTINUE' });
}

function collectFragment(game, relay) {
  game.fragments += 1;
  const next = game.world.byId.get(relay.nextId);
  next.level = Math.max(next.level, 1);
  const bearing = Math.round(((Math.atan2(next.x - relay.x, -(next.y - relay.y)) * 180) / Math.PI + 360) % 360);
  const km = Math.round(Math.hypot(next.x - relay.x, next.y - relay.y)).toLocaleString('en-US');
  game.fx.flash = 0.8;
  announce(game, 'fragment');
  addEntry(game, 'story', `WHISPER ${game.fragments}/${FRAGMENTS_NEEDED}: "${WHISPERS[game.fragments - 1].slice(0, 54)}..."`);
  addEntry(game, 'ping', `The Whisper points to ${next.name}: bearing ${String(bearing).padStart(3, '0')}°, ${km} km`);
  const lines = [WHISPERS[game.fragments - 1], '', game.fragments < FRAGMENTS_NEEDED ? `The next source is marked on your chart: bearing ${String(bearing).padStart(3, '0')}°, ${km} km from here.` : `The Lantern Gate is marked on your chart: bearing ${String(bearing).padStart(3, '0')}°, ${km} km from here.`];
  storyCard(game, `WHISPER FRAGMENT ${game.fragments} / ${FRAGMENTS_NEEDED}`, relay.name, lines, relay);
}

/**
 * The scan on `poi` is done: pay its data, log it, flare the screen, and play out anything the
 * body does on being understood (a relay gives up a fragment, a world may chart a neighbour).
 */
export function completeAnalysis(game, poi) {
  if (poi.kind === 'gate' && game.fragments < FRAGMENTS_NEEDED) {
    addToast(game, 'THE GATE IS SILENT', `The Whisper has more to say (${game.fragments}/${FRAGMENTS_NEEDED} fragments)`, COLORS.warn);
    addEntry(game, 'warn', `The Gate does not answer yet: ${game.fragments}/${FRAGMENTS_NEEDED} fragments`);
    return;
  }
  poi.level = 2;
  game.ship.data += poi.value;
  game.tally.analyzed += 1;
  game.tally.dataTotal += poi.value;
  const detail = traitText(poi);
  addEntry(game, 'find', `${poi.name}: ${kindLabel(poi).toLowerCase()}${detail ? `, ${detail}` : ''} (+${poi.value} data)`);
  addToast(game, 'DISCOVERY', `${poi.name} · ${kindLabel(poi)} · +${poi.value} data`, COLORS.signal);
  announce(game, 'discovery');
  addRing(game.fx, poi.x, poi.y, poi.r * 2.6 + 300, 520, [255, 226, 130], 5, false);
  sparkle(game, poi, 26);
  if (poi.kind === 'relay') collectFragment(game, poi);
  else if (poi.kind === 'gate') openEnding(game, poi);
  else if (poi.kind !== 'moon' && poi.kind !== 'belt' && seeded(game, poi, 'chart').chance(0.4)) revealNeighbours(game, poi, 2);
}

function openEnding(game, gate) {
  game.ui.mode = 'ending';
  game.ui.ending = { poi: gate };
  game.fx.flash = 1;
  announce(game, 'fragment');
  addEntry(game, 'story', 'The Lantern Gate wakes. Your light joins the others.');
}

/** Options for a body, from its traits that have not been used yet, richest first. */
function optionsFor(game, poi, traitFilter) {
  const used = poi.used ?? (poi.used = new Set());
  const options = [];
  for (const trait of poi.traits) {
    const action = ACTIONS[trait];
    if (!action || !traitFilter(trait)) continue;
    options.push({ id: trait, label: action.label, detail: action.detail, done: used.has(trait), run: action.run });
  }
  return options.slice(0, 3);
}

/** Card for setting down on a planet or moon. */
export function openLandingCard(game, poi) {
  const options = optionsFor(game, poi, (trait) => !['hull-breach', 'data-core', 'fuel-cache'].includes(trait));
  const tier = TIERS[poi.tier];
  const lines = [`${kindLabel(poi)} · ${tier.name} (x${tier.mult} rewards)`, poi.level >= 2 ? `Known features: ${traitText(poi)}.` : 'Features unknown: analyse it from orbit next time for more.'];
  if (options.length === 0) lines.push('Barren ground. Nothing here is worth the lift-off fuel.');
  openCard(game, { kind: 'landing', poi, title: poi.name, subtitle: 'SURFACE SURVEY', lines, options, footer: 'LIFT OFF' });
}

/** Card for boarding a derelict. */
export function openSalvageCard(game, poi) {
  const options = optionsFor(game, poi, (trait) => ['hull-breach', 'data-core', 'fuel-cache'].includes(trait));
  openCard(game, { kind: 'salvage', poi, title: poi.name, subtitle: 'DERELICT SALVAGE', lines: [`${kindLabel(poi)} · adrift for longer than any record`, 'The airlock still cycles. Take what you can carry.'], options, footer: 'CAST OFF' });
  if (poi.level < 2) completeAnalysis(game, poi);
}

/** Run option `index` of the open card (each option works once per body); returns false if it could not. */
export function chooseOption(game, index) {
  const card = game.ui.card;
  const option = card?.options[index];
  if (!option || option.done) return false;
  option.done = true;
  card.poi.used.add(option.id);
  const lines = option.run(game, card.poi, seeded(game, card.poi, option.id));
  card.result = lines;
  addEntry(game, 'loot', `${card.poi.name}: ${option.label.toLowerCase()} — ${lines[0]}`);
  announce(game, 'loot');
  game.tally.actions += 1;
  return true;
}

export function closeCard(game) {
  game.ui.mode = 'play';
  game.ui.card = null;
}
