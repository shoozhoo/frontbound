// Draw the campaign's hypsometric relief once, outside the game.
// Run node art/relief.mjs with FFmpeg (libwebp) to rebuild the texture.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const scale = 3,
  w = 760 * scale,
  h = 590 * scale;
let seed = 1776;
const grid = Float32Array.from(
  { length: 512 * 512 },
  () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1,
);
const at = (x, y) => grid[(y & 511) * 512 + (x & 511)];
const mix = (x, y, t) => x + (y - x) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (x) => Math.min(1, Math.max(0, x));
function noise(x, y, size) {
  x /= size;
  y /= size;
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(x - i),
    v = smooth(y - j);
  return mix(
    mix(at(i, j), at(i + 1, j), u),
    mix(at(i, j + 1), at(i + 1, j + 1), u),
    v,
  );
}
const elevation = new Float32Array(w * h),
  rgb = Buffer.alloc(w * h * 3);
const band = (x) => Math.exp(-x * x);
const basin = (x, y, a, b, rx, ry) => band((x - a) / rx) * band((y - b) / ry);
for (let j = 0; j < h; j++)
  for (let i = 0; i < w; i++) {
    const x = i / scale,
      y = j / scale;
    const u = x + 13 * noise(x, y, 41) + 5 * noise(x, y, 15),
      v = y + 10 * noise(y, x, 34) + 4 * noise(y, x, 13);
    // Norn and its spurs, the Arus frontier, Glen ridge and Sera's two summits.
    const norn =
      band((v - 344 + 0.22 * (u - 350) + Math.sin(u / 36) * 13) / 48) *
      band((u - 300) / 213);
    const massif = Math.max(
      norn,
      0.8 * band((u - 135 - 0.35 * (v - 180)) / 58) * band((v - 185) / 195),
      0.84 * band((v - 106 + 0.1 * (u - 400) + Math.sin(u / 38) * 18) / 42),
      0.86 * basin(u, v, 296, 292, 48, 72),
      0.74 * basin(u, v, 365, 200, 42, 40),
      0.63 * basin(u, v, 439, 174, 40, 32),
      0.58 * basin(u, v, 520, 448, 92, 60),
      0.97 * basin(u, v, 378, 278, 17, 20),
      0.98 * basin(u, v, 402, 273, 16, 18),
    );
    let crags = 0,
      weight = 1,
      gain = 0.52;
    for (let s = 35; s > 0.42; s *= 0.49) {
      const ridge = (1 - Math.abs(noise(u, v, s))) ** 2;
      crags += weight * gain * ridge;
      weight = clamp(ridge * 1.65);
      gain *= 0.58;
    }
    const valley = Math.max(
      0.94 * basin(x, y, 514, 254, 80, 47),
      0.85 * basin(x, y, 280, 179, 74, 39),
      0.86 * basin(x, y, 230, 247, 53, 33),
      0.8 * basin(x, y, 357, 370, 24, 20),
      0.82 * basin(x, y, 388, 409, 13, 31),
      0.75 * basin(x, y, 384, 455, 92, 53),
      0.95 * basin(x, y, 432, 304, 40, 30),
      0.69 *
        band((y - 208 - 0.49 * (x - 366) - 5 * Math.sin(x / 12)) / 5) *
        band((x - 366) / 74),
    );
    elevation[j * w + i] =
      0.048 +
      0.035 * noise(u, v, 70) +
      0.025 * noise(x, y, 7) +
      0.009 * noise(x, y, 1.8) +
      (0.07 + massif * (0.43 + 0.86 * crags)) * (1 - valley);
  }
const ramp = [
  [0, 50, 98, 82],
  [0.14, 105, 139, 93],
  [0.235, 166, 167, 105],
  [0.32, 159, 137, 98],
  [0.48, 140, 123, 105],
  [0.625, 146, 144, 139],
  [0.76, 185, 190, 188],
  [0.89, 235, 240, 237],
  [1.8, 250, 252, 255],
];
for (let j = 0; j < h; j++)
  for (let i = 0; i < w; i++) {
    const k = j * w + i,
      x = i / scale,
      y = j / scale,
      z = elevation[k];
    let a = 1;
    while (a < ramp.length - 1 && z > ramp[a][0]) a++;
    const low = ramp[a - 1],
      high = ramp[a],
      t = clamp((z - low[0]) / (high[0] - low[0]));
    const slope = (d) =>
      (elevation[k + d] +
        elevation[k + d * w] -
        elevation[k - d] -
        elevation[k - d * w]) /
        Math.sqrt(d) || 0;
    const shade =
      1 +
      0.52 * Math.tanh(4.6 * slope(1) + 2.2 * slope(4) + 1.3 * slope(10)) +
      0.044 * noise(i, j, 1);
    const forest =
      clamp(
        0.46 +
          noise(x, y, 17) +
          0.6 * noise(x, y, 5) +
          0.27 * noise(i, j, 1) +
          0.8 * basin(x, y, 433, 302, 39, 30),
      ) * clamp((0.38 - z) * 7);
    const darm = basin(x, y, 432, 304, 38, 25);
    const ink = forest * (0.4 + 0.34 * darm + 0.24 * noise(i, j, 2));
    for (let c = 0; c < 3; c++) {
      const hue = mix(low[c + 1], high[c + 1], t);
      rgb[k * 3 + c] =
        255 *
        clamp((mix(hue, [13, 63, 55][c], ink) * shade + [1, 6, 10][c]) / 255);
    }
  }
const folder = mkdtempSync(tmpdir() + "/eldoria-");
try {
  const frame = folder + "/relief.rgb";
  writeFileSync(frame, rgb);
  execFileSync(
    "ffmpeg",
    [
      "-nostdin",
      "-loglevel",
      "error",
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgb24",
      "-video_size",
      w + "x" + h,
      "-i",
      frame,
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-quality",
      "89",
      "-y",
      "docs/eldoria-relief.webp",
    ],
    { timeout: 180000 },
  );
} finally {
  rmSync(folder, { recursive: true });
}
