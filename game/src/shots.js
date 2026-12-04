// The screenshot scenes behind ?shot=discovery|station|cover|chart. Each one plays the real rules
// forward from a fresh world: the same expedition is flown by the nav-assist and a few scripted key
// presses (ping, analyse a wreck, land on the ocean world, dock and sell, mine the belt, skim up to the
// gas giant), and the scene stops at the moment it is named for. The same seed always gives the same
// frame, and nothing is painted or composed outside the game's own renderer.
import { STEP } from './config.js';
import { createGame, launchFromDock, leaveCard, setTarget, stepGame } from './game.js';
import { idleInput } from './input.js';
import { chooseOption } from './discoveries.js';
import { createCamera, snapCamera, updateCamera } from './camera.js';
import { createChart, fitChart } from './chart.js';
import { stationAction } from './station-ui.js';

/** Step the game `seconds` forward, steering the camera along and letting `tweak` set the input each step. */
function advance(scene, seconds, tweak) {
  const frames = Math.round(seconds / STEP);
  for (let frame = 0; frame < frames && scene.game.ui.mode === 'play'; frame += 1) {
    const input = idleInput();
    if (tweak) tweak(input, frame);
    stepGame(scene.game, input, STEP);
    updateCamera(scene.camera, scene.game.ship, STEP, scene.game.fx.shake, undefined);
  }
}

function press(scene, command) {
  const input = idleInput();
  input.pressed[command] = true;
  stepGame(scene.game, input, STEP);
  updateCamera(scene.camera, scene.game.ship, STEP, scene.game.fx.shake, undefined);
}

/** Target a body and let the autopilot fly to it; gives up after two minutes. */
function flyTo(scene, poi, mode) {
  setTarget(scene.game, poi);
  scene.game.nav.mode = mode;
  press(scene, 'autopilot');
  for (let frame = 0; frame < 120 / STEP && !scene.game.nav.arrived && scene.game.ui.mode === 'play'; frame += 1) advance(scene, STEP);
}

/** Hold the scan key near a body until it is analysed (at most ten seconds). */
function analyse(scene, poi) {
  for (let frame = 0; frame < 10 / STEP && poi.level < 2 && scene.game.ui.mode === 'play'; frame += 1) advance(scene, STEP, (input) => (input.analyzeHeld = true));
}

/**
 * Sweep round a body on the main engine, tangent to its pull, with the scan key held: a pilot flying
 * a loose arc past a world while the lantern works on it. The engine pulses so it holds its speed.
 */
function sweepPast(scene, poi, seconds) {
  const { game } = scene;
  advance(scene, seconds, (input, frame) => {
    const ship = game.ship;
    const radial = Math.atan2(ship.y - poi.y, ship.x - poi.x);
    const heading = radial + Math.PI / 2 - 0.22;
    input.turn = Math.max(-1, Math.min(1, Math.atan2(Math.sin(heading - ship.angle), Math.cos(heading - ship.angle)) * 3));
    input.thrust = frame % 3 === 0;
    input.analyzeHeld = true;
  });
}

function takeOptions(game, count) {
  for (let index = 0; index < count; index += 1) chooseOption(game, index);
}

/** Build the named scene: returns { game, camera, chart, chartOpen } with the game stopped at that moment. */
export function stageShot(name, seed) {
  const game = createGame(seed);
  const camera = createCamera(game.ship);
  snapCamera(camera, game.ship);
  const scene = { game, camera, chart: createChart(), chartOpen: false };
  const planet = game.world.pois.find((poi) => poi.kind === 'planet');
  const derelict = game.world.pois.find((poi) => poi.kind === 'derelict');
  const belt = game.world.pois.find((poi) => poi.kind === 'belt');
  const gas = game.world.pois.find((poi) => poi.kind === 'gas');
  const station = game.world.pois[0];

  press(scene, 'ping');
  advance(scene, 2.4);
  // The wreck: board it, cut the hull, pull the core.
  flyTo(scene, derelict, 'eco');
  analyse(scene, derelict);
  press(scene, 'interact');
  takeOptions(game, 2);
  leaveCard(game);
  // The ocean world: analyse from orbit, land, and take what the surface offers.
  flyTo(scene, planet, 'eco');
  analyse(scene, planet);
  press(scene, 'interact');
  if (name === 'discovery') {
    takeOptions(game, 2);
    return scene;
  }
  takeOptions(game, 3);
  leaveCard(game);
  // Home: dock (the dock screen is the station scene), sell, refuel, buy a better lens, launch.
  flyTo(scene, station, 'eco');
  press(scene, 'interact');
  if (name === 'station') return scene;
  stationAction(game, 'sell');
  stationAction(game, 'up:tank');
  stationAction(game, 'fuel');
  launchFromDock(game);
  // The belt: hold the mining laser on rocks for a while, then analyse the field.
  flyTo(scene, belt, 'eco');
  advance(scene, 9, (input) => (input.interactHeld = true));
  analyse(scene, belt);
  // The gas giant: fly up to it, then sweep past it with the lantern on it until the scan lands, and ping.
  flyTo(scene, gas, 'eco');
  setTarget(game, game.world.depots[0]);
  game.nav.mode = 'eco';
  sweepPast(scene, gas, 3.0);
  press(scene, 'ping');
  sweepPast(scene, gas, 0.15);
  if (name === 'cover') return scene;
  // On to the first depot for fuel, then the chart with the second relay selected.
  flyTo(scene, game.world.depots[0], 'eco');
  press(scene, 'interact');
  stationAction(game, 'fuel');
  launchFromDock(game);
  setTarget(game, game.world.relays[1]);
  fitChart(game, scene.chart);
  scene.chartOpen = true;
  return scene;
}
