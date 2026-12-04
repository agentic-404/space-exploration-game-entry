// Seeded randomness and hash noise. Everything procedural (the map, the planets, the events)
// is a pure function of a seed, so the same seed always gives the same sky.

/** A string folded to an unsigned 32-bit seed. */
export function hashString(text) {
  let h = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    h ^= text.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Two integers and a seed mixed to an unsigned 32-bit hash. */
export function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A small, fast generator (mulberry32): next() is in [0, 1). */
export function createRng(seed) {
  let state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range: (low, high) => low + (high - low) * next(),
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    /** A child generator whose stream depends on this seed and a label, not on how much was drawn. */
    fork: (label) => createRng(hashString(`${seed}:${label}`)),
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth 3D value noise in [0, 1]: lattice hashes blended with a smoothstep. */
export function noise3(x, y, z, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const w = smooth(z - zi);
  // The eight lattice corners, with z folded into x so one 2D hash serves all three axes.
  const zNear = Math.imul(zi, 131);
  const zFar = Math.imul(zi + 1, 131);
  const a = hash2(xi + zNear, yi, seed);
  const b = hash2(xi + 1 + zNear, yi, seed);
  const c = hash2(xi + zNear, yi + 1, seed);
  const d = hash2(xi + 1 + zNear, yi + 1, seed);
  const e = hash2(xi + zFar, yi, seed);
  const f = hash2(xi + 1 + zFar, yi, seed);
  const g = hash2(xi + zFar, yi + 1, seed);
  const h = hash2(xi + 1 + zFar, yi + 1, seed);
  const x00 = a + (b - a) * u;
  const x10 = c + (d - c) * u;
  const x01 = e + (f - e) * u;
  const x11 = g + (h - g) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return (y0 + (y1 - y0) * w) / 4294967296;
}

/** Fractal noise in [0, 1): `octaves` layers of noise3, each twice as fine and half as strong. */
export function fbm3(x, y, z, seed, octaves) {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += amplitude * noise3(x * frequency, y * frequency, z * frequency, seed + octave * 101);
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / total;
}
