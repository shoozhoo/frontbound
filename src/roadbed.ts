import { traceStreets } from "./pavement.ts";
import { clamp, step, width, type Point, type World } from "./world.ts";

export function noise(x: number, z: number) {
  const hash = (a: number, b: number) => {
    const n = Math.imul(a, 1597334677) ^ Math.imul(b, 3812015801);
    return (Math.imul(n ^ (n >>> 15), 2246822519) >>> 0) / 4294967296;
  };
  const a = Math.floor(x),
    b = Math.floor(z),
    u = x - a,
    v = z - b;
  return (
    (1 - v) * ((1 - u) * hash(a, b) + u * hash(a + 1, b)) +
    v * ((1 - u) * hash(a, b + 1) + u * hash(a + 1, b + 1))
  );
}

// Walk the same tile centres as navigation, with a little lateral movement
// between them. The clearance, selection guide and surface share this curve.
export function footpathCurve(line: Point[]) {
  const points = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const phase = noise(a.x, a.z);
    const bend =
      (phase < 0.5 ? -1 : 1) * (0.43 + 0.37 * Math.abs(phase * 2 - 1));
    const count = Math.ceil(length);
    for (let j = 1; j < count; j++) {
      const t = j / count;
      const offset =
        Math.sin(Math.PI * t) ** 2 * (bend + 0.18 * Math.sin(t * 9 + a.z));
      points.push({
        x: a.x + dx * t - (dz * offset) / length,
        z: a.z + dz * t + (dx * offset) / length,
      });
    }
    points.push(b);
  }
  return points;
}

// The renderer and the vegetation sampler must use the same RGBA stride.
const green = (pixel: number) => 4 * pixel + 1;
export function footpathField(
  n: number,
  lines: Point[][],
  metres = width,
  rows = n,
) {
  const field = new Uint8Array(4 * n * rows).fill(255);
  const scale = n / metres;
  for (const line of lines) traceFootpath(field, n, scale, footpathCurve(line));
  const footDistance = (x: number, z: number) => {
    if (x < 0 || z < 0 || x >= metres || z * scale >= rows) return Infinity;
    const pixel = Math.floor(x * scale) + n * Math.floor(z * scale);
    return field[green(pixel)] / 64;
  };
  return { field, footDistance };
}

// Green stores distance from the worn centre, up to 4 metres. Measure to
// segments, so both the bends and the shoulders are continuous.
function traceFootpath(
  field: Uint8Array,
  n: number,
  scale: number,
  line: Point[],
) {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const len = dx * dx + dz * dz;
    for (
      let j = Math.max(0, Math.floor((Math.min(a.z, b.z) - 4) * scale));
      j < Math.min(field.length / (4 * n), (Math.max(a.z, b.z) + 4) * scale);
      j++
    )
      for (
        let k = Math.max(0, Math.floor((Math.min(a.x, b.x) - 4) * scale));
        k < Math.min(n, (Math.max(a.x, b.x) + 4) * scale);
        k++
      ) {
        const x = (k + 0.5) / scale - a.x,
          z = (j + 0.5) / scale - a.z;
        const f = clamp((x * dx + z * dz) / len, 0, 1);
        const index = green(j * n + k);
        field[index] = Math.min(
          field[index],
          Math.round(64 * Math.hypot(x - f * dx, z - f * dz)),
        );
      }
  }
}

// Accumulate the union of all roadbeds before colouring any pixels. This
// removes round end caps and double opacity at forks and carries wheel ruts
// through the shared apron. All distances here are in world metres.
export function roads(
  ctx: CanvasRenderingContext2D,
  w: World,
  random: () => number,
  spurs: number[][][] = [],
) {
  const n = ctx.canvas.width,
    rows = ctx.canvas.height,
    width = w.width,
    scale = n / width,
    m = w.map;
  const verge = new Float32Array(n * rows).fill(-20);
  // Red encodes signed distance relative to the wheel track, 32 levels/m.
  const { field, footDistance } = footpathField(n, w.footpaths, width, rows);
  for (const [id, path] of [...w.trails, ...spurs].entries()) {
    const spur = id >= w.trails.length;
    const half = spur ? 2.3 : id % 2 === 0 ? 3.3 : 2.5;
    const points = path.map(([x, z]) => [(x + 0.5) * step, (z + 0.5) * step]);
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [a, b] = points[i],
        dx = a - x,
        dz = b - z;
      const len = dx * dx + dz * dz;
      const breadth = half + 1.35 * (noise(x / 26, z / 26) - 0.5);
      const rut = (spur ? 0.92 : 1.07) + 0.42 * (noise(x / 16, z / 16) - 0.5);
      for (
        let j = Math.max(0, Math.floor((Math.min(z, b) - 11) * scale));
        j <= Math.min(rows - 1, (Math.max(z, b) + 11) * scale);
        j++
      )
        for (
          let k = Math.max(0, Math.floor((Math.min(x, a) - 11) * scale));
          k <= Math.min(n - 1, (Math.max(x, a) + 11) * scale);
          k++
        ) {
          const u = (k + 0.5) / scale - x,
            v = (j + 0.5) / scale - z;
          const f = clamp((u * dx + v * dz) / len, 0, 1);
          const d = Math.sqrt((u - dx * f) ** 2 + (v - dz * f) ** 2),
            p = j * n + k;
          verge[p] = Math.max(verge[p], breadth - d);
          field[4 * p] = Math.min(
            field[4 * p],
            Math.round(64 + (d - rut) * 32),
          );
        }
    }
  }
  const img = ctx.createImageData(n, rows),
    pixels = img.data;
  const soil = m.winter
    ? [160, 155, 142]
    : m.estuary
      ? [145, 120, 90]
      : [184, 151, 103];
  for (let i = 0; i < verge.length; i++) {
    if (verge[i] < -4) continue;
    const x = (i % n) / scale,
      z = Math.floor(i / n) / scale;
    const grain = random() - 0.5,
      clods = noise(x / 3, z / 3) - 0.5;
    const edge =
      verge[i] + grain * 0.36 + clods * 2.4 + (noise(x / 12, z / 12) - 0.5) * 2;
    const wet = noise(x / 18, z / 18),
      rut = Math.max(0, 1 - Math.abs(field[4 * i] - 64) / 18);
    const coverage = clamp(0.49 + edge * 0.19, 0, 1);
    if (!coverage) continue;
    const mud = clamp((wet - 0.55) * 3, 0, 1);
    const grit = grain * 10 + clods * 40 + 8 - 28 * mud - rut * (11 + mud * 9);
    const pool =
      m.estuary && wet + clods * 0.14 + rut * 0.13 > 0.82 && edge > 1;
    const drift = m.winter
      ? clamp((3 - edge) * 0.2 + wet * 0.48 - rut * 0.48, 0, 1)
      : 0;
    for (let c = 0; c < 3; c++) {
      const base = soil[c] + grit;
      pixels[i * 4 + c] = pool
        ? 90 + 12 * c + grain * 5
        : base + (201 + c * 12 - base) * drift;
    }
    pixels[i * 4 + 3] = Math.round(coverage * (m.winter ? 215 : 242));
  }

  const patches: number[] = [];
  // Broad patches of exposed and shaded soil between the smaller stones.
  for (let i = 0; i < 96000; i++) {
    const x = random() * width,
      z = random() * w.depth;
    const edge = verge[Math.floor(z * scale) * n + Math.floor(x * scale)];
    if (edge < -3 || edge > 2) continue;
    patches.push(x, z, random(), random(), random());
  }
  // Reuse the dirt verge buffer after painting the wheel tracks. Building
  // the pavement from the union avoids doubling shadows and paint at forks.
  const paved = traceStreets(w, field, verge, n);

  for (let i = 0; i < field.length; i += 4) {
    const off = field[i + 2] / 24;
    if (off >= 9) continue;
    const x = (((i / 4) % n) + 0.5) / scale,
      z = (Math.floor(i / 4 / n) + 0.5) / scale;
    const grit = noise(x * 2, z * 2) - 0.5,
      flecks = noise(x / 1.7, z / 1.7) - 0.5;
    const age = noise(x / 22, z / 22) - 0.5,
      stone = noise(x / 5, z / 5) - 0.5;
    const dirt = off < 3.5 ? 0 : 1 - clamp((field[i] - 104) / 96, 0, 1);
    const merge = clamp((off - 4.8) * 1.6 + grit * 0.5, 0, 1);
    const rim = clamp(1 - Math.abs(off - 5.18) * 2, 0, 1) * (1 - dirt);
    const tar = 85 + age * 20 + stone * 9 + flecks * 8 + grit * 14 - 18 * rim;
    const sand = 140 + stone * 35 + grit * 57 + flecks * 26 + age * 20;
    const snow = m.winter
      ? clamp((off - 3.85 + flecks * 0.5 + age) * 0.51, 0, 0.82)
      : 0;
    const fade =
      clamp((8 - off + stone * 1.2 + grit * 0.83) * 0.52, 0, 1) *
      (1 - merge * dirt);
    const under = (pixels[i + 3] / 255) * (1 - fade);
    if (!fade) continue;
    for (let k = 0; k < 3; k++) {
      const pavement = tar + [0, 4, 7][k];
      const colour = pavement + (sand - k * 12 - pavement) * merge;
      const surface = colour + (205 + 11 * k - colour) * snow;
      pixels[i + k] = (surface * fade + pixels[i + k] * under) / (fade + under);
    }
    pixels[i + 3] = Math.round(255 * (fade + under));
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < patches.length; i += 5) {
    const x = patches[i],
      z = patches[i + 1];
    if (
      field[4 * (Math.floor(z * scale) * n + Math.floor(x * scale)) + 2] <
      6 * 24
    )
      continue;
    ctx.fillStyle = patches[i + 2] < 0.55 ? "#493a2829" : "#f1e3bc30";
    ctx.beginPath();
    ctx.ellipse(
      x,
      z,
      0.3 + patches[i + 3] * 0.75,
      0.2 + patches[i + 4] * 0.56,
      x,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // Patches follow the lane, not the texture axes. A darker bitumen
  // perimeter and lighter exposed aggregate catch the light differently.
  for (const path of paved) {
    for (let i = 2; i < path.length - 2; i++) {
      const [x, z] = path[i];
      const age = noise(x, z);
      if (age > 0.21) continue;
      const [u, v] = path[i - 1],
        [a, b] = path[i + 1];
      const side = age < 0.105 ? -1 : 1;
      const len = 1.2 + 5 * noise(x / 3, z / 4);
      const depth = 0.6 + 1.65 * noise(z, x);
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(Math.atan2(b - v, a - u));
      ctx.translate(0, side * (1.25 + 1.48 * noise(z / 3, x / 3)));
      ctx.fillStyle = age < 0.055 ? "#c5b8a313" : "#14182039";
      ctx.strokeStyle = "#19181b44";
      ctx.lineWidth = 0.19;
      ctx.beginPath();
      ctx.roundRect(-len / 2, -depth / 2, len, depth, 0.14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  return { distances: field, footDistance };
}
