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
      j < Math.min(n, (Math.max(a.z, b.z) + 4) * scale);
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
        const index = 2 * (j * n + k) + 1;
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
    scale = n / width,
    m = w.map;
  const verge = new Float32Array(n * n).fill(-20);
  // Red encodes signed distance relative to the wheel track, 32 levels/m.
  const field = new Uint8Array(2 * n * n).fill(255);
  for (const line of w.footpaths)
    traceFootpath(field, n, scale, footpathCurve(line));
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
      const opening = m.bridges.some(
        (r) => Math.abs(z - (r + 0.5) * step) < 11,
      );
      const breadth =
        half + 1.65 * (noise(x / 26, z / 26) - 0.5) + (opening ? 1.35 : 0);
      const rut = (spur ? 0.92 : 1.07) + 0.42 * (noise(x / 16, z / 16) - 0.5);
      for (
        let j = Math.max(0, Math.floor((Math.min(z, b) - 11) * scale));
        j <= Math.min(n - 1, (Math.max(z, b) + 11) * scale);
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
          field[2 * p] = Math.min(
            field[2 * p],
            Math.round(64 + (d - rut) * 32),
          );
        }
    }
  }
  const img = ctx.createImageData(n, n),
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
      rut = Math.max(0, 1 - Math.abs(field[2 * i] - 64) / 18);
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
  ctx.putImageData(img, 0, 0);
  // Broad patches of exposed and shaded soil between the smaller stones.
  for (let i = 0; i < 96000; i++) {
    const x = random() * width,
      z = random() * width;
    const edge = verge[Math.floor(z * scale) * n + Math.floor(x * scale)];
    if (edge < -3 || edge > 2) continue;
    ctx.fillStyle = random() < 0.55 ? "#493a2829" : "#f1e3bc30";
    ctx.beginPath();
    ctx.ellipse(
      x,
      z,
      0.3 + random() * 0.75,
      0.2 + random() * 0.56,
      x,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  return field;
}

// Repair seams, patched asphalt and thin, branching frost cracks.
export function weather(
  ctx: CanvasRenderingContext2D,
  z: number,
  random: () => number,
  winter: boolean,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, z - 8, width, 16);
  ctx.clip();
  for (let i = 0; i < 72; i++) {
    const x = random() * width,
      y = z + (random() - 0.5) * 16;
    ctx.fillStyle = i % 2 ? "#11181d26" : "#c3c6b61a";
    ctx.fillRect(x, y, 2 + random() * 10, 1 + random() * 3.5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 1; j < 7; j++)
      ctx.lineTo(
        x + j * 0.82 + random(),
        y + Math.sin(i) * j * 1.5 + random() * 1.5,
      );
    ctx.strokeStyle = "#151b2040";
    ctx.lineWidth = 0.21;
    ctx.stroke();
  }
  if (winter)
    for (let x = 0; x < width; x += 0.5)
      for (const side of [-1, 1]) {
        const drift = 0.5 + noise(x / 15, side) * 1.5 + random();
        ctx.fillStyle = "#e2edf29a";
        ctx.fillRect(x, z + side * 8, 0.5, -side * drift);
      }
  ctx.restore();
}
