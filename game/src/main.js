// Boot and the one loop. Input is read every frame, the simulation advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game moves
// between the title page, the cockpit and its overlays: the chart, an event card, the dock screen, the
// ending and the pause menu.
//
// ?seed=N picks the map. ?shot=discovery|station|cover|chart (with &seed=N) stages a scene for a
// screenshot instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, MAX_FRAME, STEP } from './config.js';
import { createGame, cycleMode, finishEnding, launchFromDock, leaveCard, setTarget, stepGame, surveyScore, toggleAutopilot } from './game.js';
import { createInput } from './input.js';
import { createCamera, snapCamera, toScreenX, toScreenY, updateCamera } from './camera.js';
import { createStarfield } from './starfield.js';
import { pickBody, renderWorld } from './render-world.js';
import { renderHud } from './hud.js';
import { chartPick, createChart, drawChart, fitChart, onMap, panChart, zoomChart } from './chart.js';
import { drawCard } from './cards.js';
import { STATION_KEYS, drawStation, stationAction } from './station-ui.js';
import { drawEnding, drawPause, drawTitle } from './screens.js';
import { chooseOption } from './discoveries.js';
import { refineIce, towToStation } from './economy.js';
import { createHits, hitAt } from './ui-kit.js';
import { createAudio } from './audio.js';
import { warmPlanetSprites } from './planet-art.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const newSeed = () => Math.floor(Math.random() * 4294967296);
const firstSeed = Number.isInteger(seedParam) ? seedParam : newSeed();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** Fit the 1280x720 logical screen to the window: the canvas is that shape, centred, sharp on dense screens. */
function resize() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  const ratio = window.devicePixelRatio || 1;
  canvas.style.width = `${Math.floor(1280 * scale)}px`;
  canvas.style.height = `${Math.floor(720 * scale)}px`;
  canvas.width = Math.round(1280 * scale * ratio);
  canvas.height = Math.round(720 * scale * ratio);
  ctx.setTransform(canvas.width / 1280, 0, 0, canvas.height / 720, 0, 0);
}
resize();
window.addEventListener('resize', resize);

const app = {
  seed: firstSeed,
  screen: 'title',
  paused: false,
  chartOpen: false,
  game: createGame(firstSeed),
  camera: null,
  field: createStarfield(firstSeed),
  chart: createChart(),
  hits: [],
  hover: null,
  best: readBest(),
  suppressMouse: false,
  dragFrom: null,
};
app.camera = createCamera(app.game.ship);
snapCamera(app.camera, app.game.ship);
// A handle for the screenshot tool and for poking at the game from the console.
window.lanternReach = app;

/** Begin a new expedition on a fresh sky (or the given seed). */
function startExpedition(seed) {
  recordBest();
  app.seed = seed;
  app.game = createGame(seed);
  app.field = createStarfield(seed);
  app.camera = createCamera(app.game.ship);
  snapCamera(app.camera, app.game.ship);
  app.chart = createChart();
  app.chartOpen = false;
  app.paused = false;
  app.screen = 'game';
  input.flush();
}

function recordBest() {
  if (app.game.tally.analyzed === 0) return;
  const score = surveyScore(app.game);
  if (score > app.best) {
    app.best = score;
    saveBest(score);
  }
}

function clicked(clicks, id) {
  return clicks.some((click) => hitAt(app.hits, click.x, click.y) === id);
}

function cardInput(game, keys, clicks) {
  const card = game.ui.card;
  for (const key of keys) {
    const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(key);
    if (index >= 0 && chooseOption(game, index)) audio.play('loot');
    else if (key === 'Enter' || key === 'Escape' || (key === 'Space' && card.kind === 'story')) leaveCard(game);
    else if (key === 'KeyR') refineIce(game);
    else if (key === 'KeyG') towToStation(game, 'called the Guild tug');
  }
  for (const click of clicks) {
    const id = hitAt(app.hits, click.x, click.y);
    if (id === null) continue;
    if (id === 'leave') leaveCard(game);
    else if (id.startsWith('opt:') && chooseOption(game, Number(id.slice(4)))) audio.play('loot');
  }
}

function stationInput(game, keys, clicks) {
  const ids = keys.map((key) => STATION_KEYS[key]).filter(Boolean);
  for (const click of clicks) {
    const id = hitAt(app.hits, click.x, click.y);
    if (id !== null) ids.push(id);
  }
  for (const id of ids) {
    if (stationAction(game, id) === 'launch') {
      launchFromDock(game);
      input.flush();
      return;
    }
    audio.play('click');
  }
}

function endingInput(game, keys, clicks) {
  if (keys.includes('Enter') || clicked(clicks, 'continue')) {
    recordBest();
    finishEnding(game);
  } else if (keys.includes('KeyN') || clicked(clicks, 'restart')) startExpedition(newSeed());
}

function chartInput(game, keys, clicks, wheel) {
  for (const key of keys) {
    if (key === 'KeyM' || key === 'Escape') app.chartOpen = false;
    else if (key === 'Enter') {
      toggleAutopilot(game);
      app.chartOpen = false;
    } else if (key === 'Backspace') setTarget(game, null);
    else if (key === 'KeyC') cycleMode(game);
  }
  for (const click of clicks) {
    const id = hitAt(app.hits, click.x, click.y);
    if (id === 'close') app.chartOpen = false;
    else if (id === 'engage') {
      toggleAutopilot(game);
      app.chartOpen = false;
    } else if (id === 'clear') setTarget(game, null);
    else if (id !== null && id.startsWith('mode:')) game.nav.mode = id.slice(5);
    else if (id === null) {
      const picked = chartPick(game, app.chart, click.x, click.y);
      if (picked) setTarget(game, picked);
      else if (onMap(click.x, click.y)) app.dragFrom = { x: click.x, y: click.y };
    }
  }
  if (wheel !== 0) zoomChart(app.chart, wheel);
  const mouse = input.mouse;
  if (app.dragFrom && mouse.down) {
    panChart(app.chart, mouse.x - app.dragFrom.x, mouse.y - app.dragFrom.y);
    app.dragFrom = { x: mouse.x, y: mouse.y };
  } else app.dragFrom = null;
}

function pauseInput(keys, clicks) {
  if (keys.includes('KeyP') || keys.includes('Escape') || clicked(clicks, 'resume')) app.paused = false;
  if (keys.includes('KeyX') || clicked(clicks, 'sound')) audio.toggleMute();
  if (keys.includes('KeyN') || clicked(clicks, 'restart')) startExpedition(newSeed());
}

/** Read this frame's input for the cockpit and return the controls for stepGame. */
function cockpitInput(keys, clicks) {
  const game = app.game;
  if (!input.mouse.down) app.suppressMouse = false;
  for (const click of clicks) {
    const picked = pickBody(game, app.camera, click.x, click.y);
    if (picked) {
      setTarget(game, picked);
      app.suppressMouse = true;
    }
  }
  const aboard = { x: toScreenX(app.camera, game.ship.x), y: toScreenY(app.camera, game.ship.y) };
  const controls = input.read(aboard, !app.suppressMouse);
  for (const key of keys) {
    if (key === 'KeyM') {
      fitChart(game, app.chart);
      app.chartOpen = true;
    } else if (key === 'KeyP' || key === 'Escape') app.paused = true;
    else if (key === 'KeyX') audio.toggleMute();
  }
  return controls;
}

function drainSounds(game) {
  for (const name of game.events) audio.play(name);
  game.events.length = 0;
  audio.engine(game.ship.burn);
}

/** Paint whatever the app is showing: the title, or the cockpit with the overlay that is open. */
function paint(time) {
  const hits = createHits();
  const game = app.game;
  if (app.screen === 'title') drawTitle(ctx, game, app.field, hits, time, app.hover, app.best);
  else {
    renderWorld(ctx, game, app.camera, app.field, time);
    renderHud(ctx, game, time);
    if (app.chartOpen) drawChart(ctx, game, app.chart, hits, time, app.hover);
    else if (game.ui.mode === 'card') drawCard(ctx, game, hits, time, app.hover);
    else if (game.ui.mode === 'station') drawStation(ctx, game, hits, time, app.hover);
    else if (game.ui.mode === 'ending') drawEnding(ctx, game, hits, time, app.hover, app.best);
    if (app.paused) drawPause(ctx, hits, app.hover, audio.isMuted());
  }
  app.hits = hits;
}

function runLoop() {
  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const time = now / 1000;
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const keys = input.takeKeys();
    const clicks = input.takeClicks();
    const wheel = input.takeWheel();
    if (keys.length > 0 || clicks.length > 0) audio.unlock();
    app.hover = hitAt(app.hits, input.mouse.x, input.mouse.y);
    const game = app.game;
    if (app.screen === 'title') {
      if (keys.includes('Enter') || keys.includes('Space') || clicked(clicks, 'start')) {
        app.screen = 'game';
        input.flush();
      }
    } else if (app.paused) pauseInput(keys, clicks);
    else if (game.ui.mode === 'card') cardInput(game, keys, clicks);
    else if (game.ui.mode === 'station') stationInput(game, keys, clicks);
    else if (game.ui.mode === 'ending') endingInput(game, keys, clicks);
    else if (app.chartOpen) chartInput(game, keys, clicks, wheel);
    else {
      const controls = cockpitInput(keys, clicks);
      while (accumulator >= STEP && app.game.ui.mode === 'play' && !app.paused && !app.chartOpen) {
        stepGame(app.game, controls, STEP);
        updateCamera(app.camera, app.game.ship, STEP, app.game.fx.shake, undefined);
        controls.pressed = {};
        accumulator -= STEP;
      }
    }
    if (app.screen === 'game') {
      if (app.game.ui.mode !== 'play' || app.chartOpen || app.paused) accumulator = 0;
      drainSounds(app.game);
    }
    warmPlanetSprites(app.game.world.pois, app.game.ship.x, app.game.ship.y, 5);
    paint(time);
  }
  requestAnimationFrame(frame);
}

/** Stage a screenshot scene, paint it twice (the second paint settles animation state) and flag it ready. */
function runShot(name) {
  const scene = stageShot(name, firstSeed);
  app.game = scene.game;
  app.camera = scene.camera;
  app.chart = scene.chart;
  app.chartOpen = scene.chartOpen;
  app.screen = 'game';
  let painted = 0;
  function frame() {
    paint(scene.game.time);
    painted += 1;
    if (painted < 2) requestAnimationFrame(frame);
    else window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runLoop();
