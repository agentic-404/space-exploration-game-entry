// Keyboard and mouse. Held keys give the steering, one-shot presses are queued so a tap between two
// frames is never lost, and the mouse is read in the 1280x720 logical screen. While the left button
// is held on the playfield the ship swings toward the cursor and burns (mouse flight).
import { VIEW } from './config.js';

const TURN_LEFT = new Set(['ArrowLeft', 'KeyA']);
const TURN_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THRUST = new Set(['ArrowUp', 'KeyW']);
const RETRO = new Set(['ArrowDown', 'KeyS']);
const BOOST = new Set(['ShiftLeft', 'ShiftRight']);

/** Keys that fire once per press: the name of the command each sets in `pressed`. */
const TAPS = { Space: 'ping', KeyE: 'interact', KeyR: 'refine', Tab: 'cycleTarget', Backspace: 'clearTarget', KeyC: 'mode', KeyT: 'autopilot', KeyG: 'tow' };

/** A neutral input: no keys, no mouse. The screenshot scenes and the headless tests feed this to stepGame. */
export function idleInput() {
  return {
    turn: 0,
    thrust: false,
    boost: false,
    retro: false,
    analyzeHeld: false,
    interactHeld: false,
    pointer: { active: false, angle: 0, thrust: false },
    pressed: { ping: false, interact: false, refine: false, cycleTarget: false, clearTarget: false, mode: false, autopilot: false, tow: false, selectId: null },
  };
}

export function createInput(canvas) {
  const held = new Set();
  let taps = {};
  let keyQueue = [];
  let clickQueue = [];
  let wheel = 0;
  const mouse = { x: VIEW.width / 2, y: VIEW.height / 2, down: false, inside: false };

  function toLogical(event) {
    const box = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - box.left) / box.width) * VIEW.width;
    mouse.y = ((event.clientY - box.top) / box.height) * VIEW.height;
  }

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    held.add(event.code);
    if (!event.repeat) {
      keyQueue.push(event.code);
      const tap = TAPS[event.code];
      if (tap) taps[tap] = true;
    }
    if (event.code === 'Tab' || event.code === 'Space' || event.code.startsWith('Arrow') || event.code === 'Backspace') event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    mouse.down = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    toLogical(event);
    mouse.inside = true;
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    toLogical(event);
    if (event.button === 0) {
      mouse.down = true;
      clickQueue.push({ x: mouse.x, y: mouse.y });
    }
    canvas.setPointerCapture?.(event.pointerId);
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) mouse.down = false;
  });
  canvas.addEventListener('wheel', (event) => {
    wheel += Math.sign(event.deltaY);
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const any = (codes) => {
    for (const code of codes) if (held.has(code)) return true;
    return false;
  };

  return {
    mouse,
    /** The pilot's input for one frame; `ship` is where the ship is on the logical screen, for mouse flight. */
    read(ship, mouseFlight) {
      const input = idleInput();
      input.turn = (any(TURN_RIGHT) ? 1 : 0) - (any(TURN_LEFT) ? 1 : 0);
      input.thrust = any(THRUST);
      input.retro = any(RETRO);
      input.boost = any(BOOST);
      input.analyzeHeld = held.has('Space');
      input.interactHeld = held.has('KeyE');
      if (mouseFlight && mouse.down) {
        input.pointer.active = true;
        input.pointer.thrust = true;
        input.pointer.angle = Math.atan2(mouse.y - ship.y, mouse.x - ship.x);
      }
      for (const [name, value] of Object.entries(taps)) input.pressed[name] = value;
      taps = {};
      return input;
    },
    /** The key codes pressed since the last call (for menus, cards and the chart). */
    takeKeys() {
      const keys = keyQueue;
      keyQueue = [];
      return keys;
    },
    /** The left-button clicks since the last call, in logical coordinates. */
    takeClicks() {
      const clicks = clickQueue;
      clickQueue = [];
      return clicks;
    },
    /** The wheel notches since the last call (negative is up). */
    takeWheel() {
      const notches = wheel;
      wheel = 0;
      return notches;
    },
    /** Drop everything queued (when the screen changes, so a tap meant for one screen is not read by the next). */
    flush() {
      taps = {};
      keyQueue = [];
      clickQueue = [];
      wheel = 0;
    },
  };
}
