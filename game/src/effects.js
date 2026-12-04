// Particles and the other short-lived things the player sees: exhaust, sparks, ping rings, the
// mining beam, screen shake. Everything here is simulation state (seeded, stepped with the game), the
// renderer only draws it.
import { createRng } from './rng.js';

const MAX_PARTICLES = 900;

export function createFx(seed) {
  return { rng: createRng(seed ^ 0x6f3a91), particles: [], rings: [], floaters: [], shake: 0, flash: 0, beam: null };
}

/** A short label that floats up from a point in the world ("+2 ORE", "HOLD FULL"). */
export function addFloater(fx, x, y, text, color) {
  fx.floaters.push({ x, y, text, color, age: 0 });
  if (fx.floaters.length > 12) fx.floaters.shift();
}

/** Push one particle: { x, y, vx, vy, life, size, grow, color: [r, g, b], alpha, glow }. */
export function emit(fx, particle) {
  if (fx.particles.length >= MAX_PARTICLES) fx.particles.shift();
  fx.particles.push({ max: particle.life, glow: true, alpha: 1, grow: 0, ...particle });
}

/** The engine flame: a few hot particles thrown out behind the ship, more and whiter on the afterburner. */
export function emitExhaust(fx, ship, burn) {
  const rng = fx.rng;
  const back = ship.angle + Math.PI;
  const count = burn.boosting ? 5 : burn.retro ? 1 : 3;
  for (let index = 0; index < count; index += 1) {
    const spread = rng.range(-0.16, 0.16);
    const speed = (burn.boosting ? 420 : 260) * rng.range(0.7, 1.15);
    const reach = 26 + rng.range(-3, 3);
    const angle = burn.retro ? ship.angle + spread : back + spread;
    const origin = burn.retro ? ship.angle : back;
    emit(fx, {
      x: ship.x + Math.cos(origin) * reach,
      y: ship.y + Math.sin(origin) * reach,
      vx: ship.vx + Math.cos(angle) * speed,
      vy: ship.vy + Math.sin(angle) * speed,
      life: rng.range(0.25, 0.5) * (burn.boosting ? 1.3 : 1),
      size: rng.range(5, 9) * (burn.boosting ? 1.3 : 1),
      grow: -9,
      color: burn.boosting ? [150, 200, 255] : burn.retro ? [190, 220, 255] : [255, 170, 70],
    });
  }
}

/** A burst of sparks at (x, y). */
export function emitSparks(fx, x, y, count, color, speed) {
  for (let index = 0; index < count; index += 1) {
    const angle = fx.rng.range(0, Math.PI * 2);
    const velocity = speed * fx.rng.range(0.3, 1);
    emit(fx, { x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity, life: fx.rng.range(0.4, 1), size: fx.rng.range(2, 4.5), grow: -2.5, color });
  }
}

/** An expanding ring (a scan pulse, a returning echo, a discovery flare). */
export function addRing(fx, x, y, maxRadius, speed, color, width, follow) {
  fx.rings.push({ x, y, radius: 0, maxRadius, speed, color, width, follow: follow ?? false });
}

export function addShake(fx, amount) {
  fx.shake = Math.min(1.4, fx.shake + amount);
}

/** Advance every particle, ring and decay by dt seconds. */
export function stepFx(fx, dt) {
  const particles = fx.particles;
  let kept = 0;
  for (let index = 0; index < particles.length; index += 1) {
    const particle = particles[index];
    particle.life -= dt;
    if (particle.life <= 0) continue;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 1 - Math.min(1, 1.6 * dt);
    particle.vy *= 1 - Math.min(1, 1.6 * dt);
    particle.size = Math.max(0.5, particle.size + particle.grow * dt);
    particles[kept] = particle;
    kept += 1;
  }
  particles.length = kept;
  let ringsKept = 0;
  for (let index = 0; index < fx.rings.length; index += 1) {
    const ring = fx.rings[index];
    ring.radius += ring.speed * dt;
    if (ring.radius >= ring.maxRadius) continue;
    fx.rings[ringsKept] = ring;
    ringsKept += 1;
  }
  fx.rings.length = ringsKept;
  let floatersKept = 0;
  for (let index = 0; index < fx.floaters.length; index += 1) {
    const floater = fx.floaters[index];
    floater.age += dt;
    if (floater.age >= 1.8) continue;
    fx.floaters[floatersKept] = floater;
    floatersKept += 1;
  }
  fx.floaters.length = floatersKept;
  fx.shake = Math.max(0, fx.shake - dt * 2.4);
  fx.flash = Math.max(0, fx.flash - dt * 1.8);
}
