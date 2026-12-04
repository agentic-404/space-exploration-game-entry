// Planets painted pixel by pixel from noise on a sphere: continents and clouds, ice and cracks,
// lava veins, crystal facets, banded gas. Each body gets one lit sprite, painted the first time it is
// needed (or ahead of time, a few milliseconds a frame) and cached on the body.
import { createRng, fbm3, noise3 } from './rng.js';

const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smoothstep = (low, high, value) => {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** A colour ramp: stops are [position, r, g, b] ascending; returns r, g, b into `out` for a position in [0, 1]. */
function ramp(stops, t, out) {
  const x = clamp01(t);
  for (let index = 1; index < stops.length; index += 1) {
    const high = stops[index];
    if (x <= high[0] || index === stops.length - 1) {
      const low = stops[index - 1];
      const k = clamp01((x - low[0]) / Math.max(1e-6, high[0] - low[0]));
      out[0] = mix(low[1], high[1], k);
      out[1] = mix(low[2], high[2], k);
      out[2] = mix(low[3], high[3], k);
      return;
    }
  }
}

const GAS_RAMPS = {
  amber: [[0, 246, 222, 176], [0.25, 226, 172, 98], [0.5, 190, 112, 56], [0.75, 140, 78, 44], [1, 240, 200, 144]],
  teal: [[0, 196, 238, 232], [0.3, 116, 196, 200], [0.6, 52, 138, 168], [0.85, 34, 84, 124], [1, 168, 220, 226]],
  rose: [[0, 248, 214, 222], [0.3, 226, 150, 172], [0.6, 176, 84, 130], [0.85, 120, 54, 108], [1, 242, 190, 204]],
  slate: [[0, 220, 226, 238], [0.3, 160, 170, 192], [0.6, 98, 108, 138], [0.85, 62, 70, 100], [1, 190, 198, 216]],
};

/** The glow around a body's limb: colour and how strong. */
export function atmosphereOf(poi) {
  switch (poi.biome) {
    case 'ocean': return { color: [110, 170, 255], strength: 0.9 };
    case 'ice': return { color: [190, 226, 255], strength: 0.55 };
    case 'desert': return { color: [255, 190, 120], strength: 0.55 };
    case 'lava': return { color: [255, 110, 50], strength: 0.7 };
    case 'toxic': return { color: [190, 232, 90], strength: 0.75 };
    case 'crystal': return { color: [190, 140, 255], strength: 0.7 };
    case 'amber': return { color: [255, 190, 110], strength: 0.8 };
    case 'teal': return { color: [120, 225, 225], strength: 0.8 };
    case 'rose': return { color: [255, 150, 190], strength: 0.8 };
    case 'slate': return { color: [170, 190, 235], strength: 0.8 };
    default: return { color: [160, 160, 170], strength: 0.25 };
  }
}

/** A rotation of the sphere from a seed, so bands and continents do not line up with the screen. */
function rotationFor(seed) {
  const rng = createRng(seed);
  const a = rng.range(0, Math.PI * 2);
  const b = rng.range(-0.9, 0.9);
  const c = rng.range(0, Math.PI * 2);
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [
    ca * cc - sa * cb * sc, -ca * sc - sa * cb * cc, sa * sb,
    sa * cc + ca * cb * sc, -sa * sc + ca * cb * cc, -ca * sb,
    sb * sc, sb * cc, cb,
  ];
}

const colour = [0, 0, 0];
const other = [0, 0, 0];
const OCEAN_LAND = [[0, 54, 120, 60], [0.35, 118, 144, 74], [0.65, 150, 126, 92], [1, 224, 222, 212]];
const DESERT = [[0, 128, 78, 44], [0.4, 198, 142, 84], [0.7, 232, 188, 122], [1, 246, 218, 164]];
const ROCKY = [[0, 56, 48, 44], [0.5, 120, 104, 92], [1, 174, 156, 138]];
const BARREN = [[0, 70, 70, 74], [0.5, 128, 128, 132], [1, 188, 188, 192]];
const CRUST = [[0, 22, 13, 12], [1, 78, 46, 36]];
const TOXIC = [[0, 56, 80, 26], [0.5, 152, 170, 54], [1, 228, 224, 112]];
const CRYSTAL = [[0, 44, 24, 96], [0.5, 132, 72, 212], [1, 122, 232, 255]];

/**
 * Colour of one point of a surface (sx, sy, sz on the unit sphere) written into `colour`, with the
 * extra outputs [emissive 0..1, specular 0..1, cloud 0..1] returned in an array.
 */
const extras = [0, 0, 0];
function surface(poi, sx, sy, sz) {
  const seed = poi.seed;
  extras[0] = 0;
  extras[1] = 0;
  extras[2] = 0;
  switch (poi.biome) {
    case 'ocean': {
      const h = fbm3(sx * 2.1, sy * 2.1, sz * 2.1, seed, 5);
      if (h < 0.5) {
        const depth = smoothstep(0, 0.8, (0.5 - h) / 0.5);
        colour[0] = mix(40, 8, depth);
        colour[1] = mix(128, 38, depth);
        colour[2] = mix(176, 96, depth);
        extras[1] = 0.55;
      } else ramp(OCEAN_LAND, (h - 0.5) / 0.5, colour);
      const cap = smoothstep(0.8 + 0.07 * noise3(sx * 4, sy * 4, sz * 4, seed + 5), 0.93, Math.abs(sy));
      colour[0] = mix(colour[0], 240, cap);
      colour[1] = mix(colour[1], 248, cap);
      colour[2] = mix(colour[2], 255, cap);
      extras[2] = smoothstep(0.52, 0.74, fbm3(sx * 3.4 + 7, sy * 3.4, sz * 3.4, seed + 77, 4)) * 0.85;
      break;
    }
    case 'ice': {
      const h = fbm3(sx * 1.9, sy * 1.9, sz * 1.9, seed, 5);
      ramp([[0, 168, 206, 232], [0.5, 214, 236, 250], [1, 246, 252, 255]], h, colour);
      const ridge = 1 - Math.abs(2 * fbm3(sx * 3.6 + 3, sy * 3.6, sz * 3.6, seed + 9, 3) - 1);
      const crack = smoothstep(0.9, 0.975, ridge);
      colour[0] = mix(colour[0], 96, crack * 0.8);
      colour[1] = mix(colour[1], 150, crack * 0.8);
      colour[2] = mix(colour[2], 206, crack * 0.8);
      extras[1] = 0.25;
      break;
    }
    case 'desert': {
      const h = fbm3(sx * 2, sy * 2, sz * 2, seed, 5);
      ramp(DESERT, h + 0.07 * Math.sin(sx * 14 + h * 9), colour);
      extras[2] = smoothstep(0.62, 0.8, fbm3(sx * 3 + 5, sy * 3, sz * 3, seed + 31, 3)) * 0.35;
      break;
    }
    case 'lava': {
      const h = fbm3(sx * 2.4, sy * 2.4, sz * 2.4, seed, 5);
      ramp(CRUST, h, colour);
      const ridge = 1 - Math.abs(2 * fbm3(sx * 3.2 + 1, sy * 3.2, sz * 3.2, seed + 13, 4) - 1);
      const glow = smoothstep(0.84, 0.97, ridge);
      extras[0] = glow;
      colour[0] = mix(colour[0], 255, glow);
      colour[1] = mix(colour[1], 120 + 110 * glow, glow);
      colour[2] = mix(colour[2], 30, glow);
      break;
    }
    case 'toxic': {
      const wx = fbm3(sx * 1.5, sy * 1.5, sz * 1.5, seed + 3, 3);
      const wy = fbm3(sx * 1.5 + 9, sy * 1.5, sz * 1.5, seed + 4, 3);
      ramp(TOXIC, fbm3(sx * 2 + wx * 1.4, sy * 2 + wy * 1.4, sz * 2, seed, 5), colour);
      extras[2] = smoothstep(0.58, 0.8, fbm3(sx * 3.6, sy * 3.6 + 4, sz * 3.6, seed + 21, 3)) * 0.4;
      break;
    }
    case 'crystal': {
      const h = fbm3(sx * 2.6, sy * 2.6, sz * 2.6, seed, 4);
      ramp(CRYSTAL, Math.floor(h * 7) / 7 + 0.04 * noise3(sx * 9, sy * 9, sz * 9, seed + 2), colour);
      extras[1] = 0.5 + 0.4 * noise3(sx * 12, sy * 12, sz * 12, seed + 8);
      break;
    }
    case 'rocky':
    case 'barren': {
      const h = fbm3(sx * 2.2, sy * 2.2, sz * 2.2, seed, 5);
      ramp(poi.biome === 'rocky' ? ROCKY : BARREN, h, colour);
      const crater = smoothstep(0.64, 0.72, noise3(sx * 7, sy * 7, sz * 7, seed + 6));
      const rim = smoothstep(0.58, 0.64, noise3(sx * 7, sy * 7, sz * 7, seed + 6)) - crater;
      const k = 1 - crater * 0.38 + rim * 0.25;
      colour[0] *= k;
      colour[1] *= k;
      colour[2] *= k;
      break;
    }
    default: {
      // Gas giants: latitude bands bent by turbulence, with one storm.
      const palette = GAS_RAMPS[poi.biome] ?? GAS_RAMPS.amber;
      const turbulence = fbm3(sx * 3, sy * 1.1, sz * 3, seed, 4);
      const band = 0.62 * noise3(0, sy * 5 + (turbulence - 0.5) * 1.5, 0, seed) + 0.38 * noise3(0, sy * 13 + (turbulence - 0.5) * 2.4, 0, seed + 3);
      ramp(palette, clamp01(band + 0.3 * (turbulence - 0.5)), colour);
      const longitude = Math.atan2(sx, sz);
      let delta = longitude - ((seed % 628) / 100 - 3.14);
      delta = Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.sqrt(Math.max(0.05, 1 - sy * sy));
      const storm = Math.hypot(delta / 0.42, (sy + 0.32) / 0.15);
      if (storm < 1) {
        const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(sy + 0.32, delta) * 3 + storm * 7);
        const strength = smoothstep(1, 0.35, storm);
        ramp(palette, 0.82 + 0.16 * swirl, other);
        colour[0] = mix(colour[0], other[0] * 0.95 + 24, strength * 0.85);
        colour[1] = mix(colour[1], other[1] * 0.78, strength * 0.85);
        colour[2] = mix(colour[2], other[2] * 0.66, strength * 0.85);
      }
    }
  }
  return extras;
}

/** The diameter in pixels the sprite is painted at: sharp enough for the zoom the game uses, never huge. */
function spriteSize(poi) {
  return Math.max(128, Math.min(460, Math.round(poi.r * (poi.kind === 'gas' ? 1.2 : 2.1))));
}

function paintPlanet(poi, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const rot = rotationFor(poi.seed);
  const radius = size / 2;
  const lx = Math.cos(poi.light) * 0.82;
  const ly = Math.sin(poi.light) * 0.82;
  const lz = 0.58;
  const atmosphere = atmosphereOf(poi);
  const gas = poi.kind === 'gas';
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const nx = (px + 0.5 - radius) / radius;
      const ny = (py + 0.5 - radius) / radius;
      const d2 = nx * nx + ny * ny;
      if (d2 >= 1) continue;
      const nz = Math.sqrt(1 - d2);
      const [emissive, specular, cloud] = surface(poi, rot[0] * nx + rot[1] * ny + rot[2] * nz, rot[3] * nx + rot[4] * ny + rot[5] * nz, rot[6] * nx + rot[7] * ny + rot[8] * nz);
      let r = colour[0];
      let g = colour[1];
      let b = colour[2];
      const facing = nx * lx + ny * ly + nz * lz;
      const day = smoothstep(-0.2, 0.55, facing);
      if (cloud > 0) {
        r = mix(r, 250, cloud);
        g = mix(g, 252, cloud);
        b = mix(b, 255, cloud);
      }
      const light = 0.05 + 0.95 * day;
      r *= light;
      g *= light;
      b *= light;
      if (specular > 0) {
        const glint = Math.pow(Math.max(0, facing * 1.1 - 0.12), 18) * specular * (1 - cloud);
        r += 255 * glint * 0.7;
        g += 255 * glint * 0.7;
        b += 255 * glint * 0.7;
      }
      if (emissive > 0) {
        r = mix(r, 255, emissive * 0.55);
        g = mix(g, 150 + 80 * emissive, emissive * 0.5);
        b = mix(b, 50, emissive * 0.4);
      }
      // The limb: atmosphere scatters light there, strongest toward the sun.
      const limb = Math.pow(1 - nz, 2.6) * atmosphere.strength * (gas ? 1.1 : 1) * (0.25 + 0.75 * day);
      r += atmosphere.color[0] * limb * 0.9;
      g += atmosphere.color[1] * limb * 0.9;
      b += atmosphere.color[2] * limb * 0.9;
      const offset = (py * size + px) * 4;
      data[offset] = r > 255 ? 255 : r;
      data[offset + 1] = g > 255 ? 255 : g;
      data[offset + 2] = b > 255 ? 255 : b;
      data[offset + 3] = Math.min(255, (1 - Math.sqrt(d2)) * radius * 0.9 * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * The painted, lit sprite of a planet, moon or gas giant (painted on first use, then cached on the
 * body). `size` asks for a particular diameter in pixels (the title page's large planets), cached apart.
 */
export function getPlanetSprite(poi, size = 0) {
  if (size > 0) {
    poi.big = poi.big ?? {};
    if (!poi.big[size]) poi.big[size] = paintPlanet(poi, size);
    return poi.big[size];
  }
  if (!poi.sprite) poi.sprite = paintPlanet(poi, spriteSize(poi));
  return poi.sprite;
}

/**
 * Paint sprites for the nearest bodies that lack one, stopping once `budget` milliseconds have passed
 * (one sprite takes about 10 to 100 ms, so a small budget means one sprite a call).
 */
export function warmPlanetSprites(pois, x, y, budget) {
  const started = performance.now();
  const wanted = pois.filter((poi) => (poi.kind === 'planet' || poi.kind === 'moon' || poi.kind === 'gas') && !poi.sprite);
  wanted.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  for (const poi of wanted) {
    if (performance.now() - started > budget) return;
    getPlanetSprite(poi);
  }
}
