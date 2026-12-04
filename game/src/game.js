// The simulation hub. createGame builds a whole expedition from a seed; stepGame advances it by one
// fixed step from the pilot's input: autopilot or hands, flight, hazards, the scanner, mining, air,
// prompts, the route estimate. It never draws and never touches the DOM, so the same code runs the
// browser loop, the screenshot scenes and a headless balance test.
import { COLORS, SHIP, tierAt } from './config.js';
import { MODES, autopilotControls, turnToward } from './autopilot.js';
import { createWorld, gravitySources, isDock, isLandable, obstaclesOf, poiVelocity, updateOrbits } from './universe.js';
import { createShip, integrateShip, shipStats, speedOf } from './ship.js';
import { addEntry, addToast, announce } from './journal.js';
import { addShake, createFx, emitExhaust, stepFx } from './effects.js';
import { canRefine, refineIce, towToStation, uploadData } from './economy.js';
import { closeCard, isNamed, openLandingCard, openSalvageCard } from './discoveries.js';
import { stepScanner } from './scanner.js';
import { stepMining, stepSkimming } from './harvest.js';
import { stepHazards } from './hazards.js';
import { routeSummary, standoffOf } from './navcomputer.js';

/** A fresh expedition: Lantern Station behind the ship, a full tank, nothing yet charted. */
export function createGame(seed) {
  const world = createWorld(seed);
  const ship = createShip();
  const station = world.pois[0];
  ship.y = station.y - station.r - 360;
  const game = {
    seed,
    time: 0,
    world,
    sources: gravitySources(world),
    obstacles: obstaclesOf(world),
    ship,
    specs: shipStats(ship.upgrades),
    status: 'flying',
    nav: { targetId: null, mode: 'fast', auto: false, arrived: false, summary: null, basis: null },
    scan: { ring: null, cooldown: 0, focusId: null, progress: 0, active: false },
    harvest: { rock: null, progress: 0, skimming: false, skimSeen: -100, warned: 0 },
    prompt: null,
    hazard: null,
    airless: 0,
    warned: { fuel: false, air: false, hull: false },
    journal: [],
    toasts: [],
    events: [],
    fx: createFx(seed),
    fragments: 0,
    region: 0,
    won: false,
    ui: { mode: 'play', card: null, station: null, ending: null },
    tally: { distance: 0, analyzed: 0, dataTotal: 0, mined: 0, actions: 0, landings: 0, docks: 0, tows: 0, topSpeed: 0 },
    trail: [],
    trailClock: 0,
    pings: [],
  };
  ship.fuel = game.specs.fuelMax;
  addEntry(game, 'info', 'Launched. Tap SPACE to ping the dark.');
  return game;
}

/** The body the nav computer is set on, or null. */
export function targetOf(game) {
  return game.nav.targetId === null ? null : game.world.byId.get(game.nav.targetId);
}

/** The route estimate to `poi`, from where the ship is now. */
function refreshRoute(game) {
  const target = targetOf(game);
  if (target === null) return;
  game.nav.summary = routeSummary(game, target);
  game.nav.basis = { x: game.ship.x, y: game.ship.y, fuel: game.ship.fuel, time: game.time };
}

export function setTarget(game, poi) {
  game.nav.targetId = poi === null ? null : poi.id;
  game.nav.auto = false;
  game.nav.arrived = false;
  game.nav.summary = null;
  game.nav.basis = null;
  if (poi !== null) refreshRoute(game);
}

/** Bodies the pilot knows about (pinged, charted or analysed), nearest first. */
export function knownTargets(game) {
  const ship = game.ship;
  const known = game.world.pois.filter((poi) => poi.level >= 1);
  known.sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y));
  return known;
}

function cycleTarget(game) {
  const known = knownTargets(game);
  if (known.length === 0) {
    addToast(game, 'NO SIGNALS', 'Tap SPACE to ping and find something to fly to', COLORS.dim);
    return;
  }
  const current = known.findIndex((poi) => poi.id === game.nav.targetId);
  setTarget(game, known[(current + 1) % known.length]);
}

/** The goal the autopilot flies to for a body: its place and drift, and where to park. */
export function goalFor(game, poi) {
  const velocity = { vx: 0, vy: 0 };
  poiVelocity(game.world, poi, velocity);
  return { poi, x: poi.x, y: poi.y, vx: velocity.vx, vy: velocity.vy, standoff: standoffOf(poi) };
}

/** Controls for this step: hands (keys or the mouse) win; with none, the autopilot flies. */
function pilot(game, input) {
  const ship = game.ship;
  const hands = { turn: input.turn, thrust: input.thrust ? 1 : 0, boost: input.boost && input.thrust, retro: input.retro };
  if (input.pointer.active) {
    hands.turn = turnToward(ship.angle, input.pointer.angle);
    hands.thrust = input.pointer.thrust ? 1 : 0;
    hands.boost = input.boost && hands.thrust > 0;
  }
  const manual = hands.turn !== 0 || hands.thrust > 0 || hands.retro || input.pointer.active;
  const target = targetOf(game);
  if (!game.nav.auto) return hands;
  if (target === null || manual) {
    game.nav.auto = false;
    game.nav.arrived = false;
    if (manual) addToast(game, 'AUTOPILOT OFF', 'Hands on the controls', COLORS.dim);
    return hands;
  }
  // On arrival the autopilot does not let go: it holds station (against a world's pull too) until the
  // pilot takes the controls, so a scan or a landing approach starts from a steady ship.
  const flown = autopilotControls(ship, goalFor(game, target), game.nav.mode, game.sources, game.obstacles);
  if (flown.arrived && !game.nav.arrived) {
    game.nav.arrived = true;
    addToast(game, 'ARRIVED', `${isNamed(target) ? target.name : 'The signal'}: holding station`, COLORS.good);
    announce(game, 'arrive');
  }
  return flown;
}

function enterDock(game, poi) {
  const ship = game.ship;
  ship.vx = 0;
  ship.vy = 0;
  game.nav.auto = false;
  game.nav.arrived = false;
  game.status = 'docked';
  poi.level = 2;
  game.tally.docks += 1;
  const uploaded = uploadData(game);
  if (poi.kind === 'station') ship.air = 100;
  game.ui.mode = 'station';
  game.ui.station = { poi, uploaded, notice: '' };
  announce(game, 'dock');
}

/** Leave the dock: the ship drifts out of the bay, nose away from the station. */
export function launchFromDock(game) {
  const ship = game.ship;
  const poi = game.ui.station.poi;
  const out = ship.y - poi.y === 0 && ship.x - poi.x === 0 ? -Math.PI / 2 : Math.atan2(ship.y - poi.y, ship.x - poi.x);
  ship.x = poi.x + Math.cos(out) * (poi.r + 190);
  ship.y = poi.y + Math.sin(out) * (poi.r + 190);
  ship.angle = out;
  ship.vx = Math.cos(out) * 60;
  ship.vy = Math.sin(out) * 60;
  game.status = 'flying';
  game.ui.mode = 'play';
  game.ui.station = null;
  announce(game, 'launch');
}

function setDown(game, poi) {
  const ship = game.ship;
  poi.landAngle = Math.atan2(ship.y - poi.y, ship.x - poi.x);
  ship.vx = 0;
  ship.vy = 0;
  game.nav.auto = false;
  game.nav.arrived = false;
  game.status = 'landed';
  poi.surveyed = true;
  poi.level = Math.max(poi.level, 1);
  game.tally.landings += 1;
  ship.air = Math.max(0, ship.air - 2);
  announce(game, 'land');
  openLandingCard(game, poi);
}

/** Close the open card. A landing costs lift-off fuel (the ice refinery covers a dry tank); false if the ship cannot go. */
export function leaveCard(game) {
  const card = game.ui.card;
  if (card === null) return true;
  const ship = game.ship;
  const poi = card.poi;
  if (card.kind === 'landing') {
    const cost = poi.kind === 'planet' ? 2.5 : 1;
    if (ship.fuel < cost && canRefine(game)) refineIce(game);
    if (ship.fuel < cost) {
      addToast(game, 'NO FUEL TO LIFT OFF', 'Refine ice (R) or call the Guild tug (T)', COLORS.warn);
      return false;
    }
    ship.fuel -= cost;
    ship.x = poi.x + Math.cos(poi.landAngle) * (poi.r + 150);
    ship.y = poi.y + Math.sin(poi.landAngle) * (poi.r + 150);
    ship.angle = poi.landAngle;
    ship.vx = Math.cos(poi.landAngle) * 70;
    ship.vy = Math.sin(poi.landAngle) * 70;
    game.status = 'flying';
    announce(game, 'launch');
  }
  closeCard(game);
  return true;
}

/** What E would do right now: dock, set down, board a wreck; or a hint to slow down. */
function updatePrompt(game) {
  const ship = game.ship;
  const speed = speedOf(ship);
  game.prompt = null;
  let nearest = Infinity;
  for (const poi of game.world.pois) {
    const gap = Math.hypot(poi.x - ship.x, poi.y - ship.y) - poi.r;
    let kind = null;
    let reach = 0;
    let limit = 0;
    if (isDock(poi)) {
      kind = 'dock';
      reach = SHIP.dockRange;
      limit = SHIP.dockSpeed;
    } else if (isLandable(poi)) {
      kind = 'land';
      reach = SHIP.landClearance;
      limit = SHIP.landSpeed;
    } else if (poi.kind === 'derelict') {
      kind = 'salvage';
      reach = 280;
      limit = 240;
    }
    if (kind === null || gap >= reach) continue;
    // The body the pilot has targeted wins over a nearer one (a moon beside its planet).
    const ranking = poi.id === game.nav.targetId ? gap - 10000 : gap;
    if (ranking >= nearest) continue;
    nearest = ranking;
    const verb = kind === 'dock' ? 'DOCK' : kind === 'land' ? 'LAND' : 'BOARD';
    game.prompt = { kind, poi, ready: speed < limit, text: speed < limit ? `${verb} AT ${poi.name.toUpperCase()}  [E]` : `SLOW DOWN TO ${verb} (${Math.round(speed)} > ${limit})` };
  }
}

function act(game) {
  const prompt = game.prompt;
  if (prompt === null || !prompt.ready) return;
  if (prompt.kind === 'dock') enterDock(game, prompt.poi);
  else if (prompt.kind === 'land') setDown(game, prompt.poi);
  else openSalvageCard(game, prompt.poi);
}

/** One warning each time a tank crosses into the red, and again only after it has been refilled. */
function watchGauges(game) {
  const ship = game.ship;
  const warned = game.warned;
  const checks = [
    ['fuel', ship.fuel / game.specs.fuelMax < 0.2, 'LOW FUEL', 'Refine ice (R), skim a gas giant, or head for a depot'],
    ['air', ship.air < 22, 'LOW AIR', 'Land on a living world or dock to breathe'],
    ['hull', ship.hull / game.specs.hullMax < 0.3, 'HULL CRITICAL', 'Another hard hit may call the tug'],
  ];
  for (const [key, low, title, text] of checks) {
    if (low && !warned[key]) addToast(game, title, text, COLORS.warn);
    if (low) announce(game, 'warn');
    warned[key] = low;
  }
}

function trackRegion(game) {
  const tier = tierAt(Math.hypot(game.ship.x, game.ship.y));
  if (tier.id === game.region) return;
  game.region = tier.id;
  addToast(game, tier.name, `finds pay x${tier.mult} · ${tier.blurb}`, COLORS.accent);
  addEntry(game, 'info', `Entering ${tier.name}: finds pay x${tier.mult}`);
  announce(game, 'region');
}

function recordTrail(game, dt) {
  game.trailClock += dt;
  if (game.trailClock < 0.5) return;
  game.trailClock = 0;
  const last = game.trail[game.trail.length - 1];
  if (last && Math.hypot(last.x - game.ship.x, last.y - game.ship.y) < 120) return;
  game.trail.push({ x: game.ship.x, y: game.ship.y });
  if (game.trail.length > 700) game.trail.shift();
}

/** Re-price the route when the target changed, the ship moved well away from where it was priced, or a while has passed. */
function keepRouteFresh(game) {
  const basis = game.nav.basis;
  if (game.nav.targetId === null) return;
  if (basis === null || Math.hypot(basis.x - game.ship.x, basis.y - game.ship.y) > 500 || Math.abs(basis.fuel - game.ship.fuel) > 6 || game.time - basis.time > 6) refreshRoute(game);
}

/** Switch the autopilot on or off for the targeted body (warns when the fuel will not last). */
export function toggleAutopilot(game) {
  if (targetOf(game) === null) {
    addToast(game, 'NO TARGET', 'Pick one with TAB or from the chart (M)', COLORS.dim);
    return;
  }
  game.nav.auto = !game.nav.auto;
  game.nav.arrived = false;
  const short = game.nav.auto && game.nav.summary !== null && game.nav.summary.verdicts[game.nav.mode] === 'short';
  if (short) addToast(game, 'FUEL WARNING', `${game.nav.mode.toUpperCase()} needs more fuel than the tank holds: try ECO (C)`, COLORS.warn);
  else addToast(game, game.nav.auto ? 'AUTOPILOT ON' : 'AUTOPILOT OFF', game.nav.auto ? `${game.nav.mode.toUpperCase()} to ${targetOf(game).name}` : 'Hands on the controls', COLORS.accent);
}

/** Step the route mode: ECO, then CRUISE, then BURN, then ECO again. */
export function cycleMode(game) {
  game.nav.mode = MODES[(MODES.indexOf(game.nav.mode) + 1) % MODES.length];
}

function handleCommands(game, input) {
  const pressed = input.pressed;
  if (pressed.selectId) {
    const picked = game.world.byId.get(pressed.selectId);
    if (picked && picked.level >= 1) setTarget(game, picked);
  }
  if (pressed.cycleTarget) cycleTarget(game);
  if (pressed.clearTarget) setTarget(game, null);
  if (pressed.mode) cycleMode(game);
  if (pressed.autopilot) toggleAutopilot(game);
  if (pressed.refine && !refineIce(game)) addToast(game, 'REFINERY', 'Needs 3 ice in the hold and room in the tank', COLORS.dim);
  if (pressed.tow) towToStation(game, 'called the Guild tug');
  if (pressed.interact) act(game);
}

/** Advance the expedition by `dt` seconds with the pilot's `input`. Does nothing while a card or the station screen is open. */
export function stepGame(game, input, dt) {
  const ship = game.ship;
  if (game.ui.mode !== 'play') return;
  game.time += dt;
  updateOrbits(game.world, game.time);
  handleCommands(game, input);
  if (game.ui.mode !== 'play') return;
  const controls = pilot(game, input);
  const burn = integrateShip(ship, controls, dt, game.sources, game.specs);
  ship.burn = burn;
  const speed = speedOf(ship);
  game.tally.distance += speed * dt;
  game.tally.topSpeed = Math.max(game.tally.topSpeed, speed);
  if (burn.thrusting || burn.retro) emitExhaust(game.fx, ship, burn);
  stepHazards(game, dt);
  stepScanner(game, input, dt);
  stepMining(game, input.interactHeld, dt);
  stepSkimming(game, dt);
  game.harvest.warned = Math.max(0, game.harvest.warned - dt);
  ship.air = Math.max(0, ship.air - SHIP.airDrain * game.specs.airScale * dt);
  updatePrompt(game);
  watchGauges(game);
  trackRegion(game);
  recordTrail(game, dt);
  keepRouteFresh(game);
  for (const toast of game.toasts) toast.age += dt;
  game.toasts = game.toasts.filter((toast) => toast.age < toast.life);
  if (burn.boosting) addShake(game.fx, 0.012);
  stepFx(game.fx, dt);
}

/** The survey score shown on the end card: finds, money and the fragments heard. */
export function surveyScore(game) {
  return Math.round(game.tally.dataTotal + game.ship.credits + game.fragments * 500 + (game.won ? 2500 : 0));
}

/** Leave the ending card and keep exploring. */
export function finishEnding(game) {
  game.won = true;
  game.ui.mode = 'play';
  game.ui.ending = null;
}
