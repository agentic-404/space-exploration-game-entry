// The camera: follows the ship with a little look-ahead along its velocity, pulls back as it speeds
// up (so speed reads as a wider sky) and shakes on impacts. World to screen is one scale and one shift.
import { VIEW } from './config.js';

const CENTRE_X = VIEW.width / 2;
const CENTRE_Y = VIEW.height / 2 - 6;

export function createCamera(ship) {
  return { x: ship.x, y: ship.y, zoom: 0.88, shakeX: 0, shakeY: 0, clock: 0 };
}

/** Ease the camera toward the ship; `zoomWanted` overrides the speed-based zoom (docking, cards). */
export function updateCamera(cam, ship, dt, shake, zoomWanted) {
  const speed = Math.hypot(ship.vx, ship.vy);
  const ahead = Math.min(1, speed / 700) * 0.55;
  const targetX = ship.x + ship.vx * ahead;
  const targetY = ship.y + ship.vy * ahead;
  const follow = 1 - Math.exp(-6 * dt);
  cam.x += (targetX - cam.x) * follow;
  cam.y += (targetY - cam.y) * follow;
  const wanted = zoomWanted ?? 0.88 - Math.min(1, speed / 900) * 0.34;
  cam.zoom += (wanted - cam.zoom) * (1 - Math.exp(-2.6 * dt));
  cam.clock += dt;
  cam.shakeX = (Math.sin(cam.clock * 61) + Math.sin(cam.clock * 37 + 1)) * shake * 7;
  cam.shakeY = (Math.cos(cam.clock * 53) + Math.sin(cam.clock * 43 + 2)) * shake * 7;
}

/** Snap the camera to the ship (a new game, a tow). */
export function snapCamera(cam, ship) {
  cam.x = ship.x;
  cam.y = ship.y;
}

export function toScreenX(cam, x) {
  return (x - cam.x) * cam.zoom + CENTRE_X + cam.shakeX;
}

export function toScreenY(cam, y) {
  return (y - cam.y) * cam.zoom + CENTRE_Y + cam.shakeY;
}

export function toWorldX(cam, x) {
  return (x - CENTRE_X - cam.shakeX) / cam.zoom + cam.x;
}

export function toWorldY(cam, y) {
  return (y - CENTRE_Y - cam.shakeY) / cam.zoom + cam.y;
}

/** Whether a circle of `radius` world units at (x, y) touches the screen (with a margin in pixels). */
export function onScreen(cam, x, y, radius, margin = 40) {
  const sx = toScreenX(cam, x);
  const sy = toScreenY(cam, y);
  const r = radius * cam.zoom + margin;
  return sx > -r && sx < VIEW.width + r && sy > -r && sy < VIEW.height + r;
}
