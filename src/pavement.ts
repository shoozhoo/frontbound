import { sampleTrails, type Knot } from "./trails.ts";
import { clamp, step, type World } from "./world.ts";

export type Crossing = {
  vertical: boolean;
  axis: number;
  start: number;
  end: number;
};

// The road interval includes the approaches. Only the part between the
// two banks needs parapets. The rail valley has a north-south crossing.
export function crossings(w: World): Crossing[] {
  const spans: Crossing[] = [];
  const tiles = w.tiles.filter((t) => t.bridge);
  for (const row of w.map.bridges) {
    const deck = tiles.filter((t) => t.z === row);
    spans.push({
      vertical: false,
      axis: (row + 0.5) * step,
      start: deck[0].x * step - 12,
      end: (deck.at(-1)!.x + 1) * step + 12,
    });
  }
  if (!spans.length && tiles.length) {
    spans.push({
      vertical: true,
      axis: (tiles[0].x + 0.5) * step,
      start: tiles[0].z * step - 9,
      end: (tiles.at(-1)!.z + 1) * step + 9,
    });
  }
  return spans;
}

const metres = (a: number) => (a + 0.5) * step;
const same = (p: Knot, q: Knot) => p[0] === q[0] && p[1] === q[1];

// A crossing can already be part of a spline, join two ends, or branch
// off a through road. Resolve those cases before computing lane distances.
export function streets(w: World) {
  const map = w.map;
  const paths = [map.paved, map.branch]
    .filter((p): p is Knot[] => !!p)
    .map((p) => p.slice());
  for (const [i, [left, right]] of (map.bridgeEnds ?? []).entries()) {
    const row = map.bridges[i];
    const a = [left, row],
      b = [right, row];
    if (
      !paths.some((p) => p.some((k) => same(k, b))) &&
      paths.some((p) => p.some((k) => same(k, [right - 1, row])))
    )
      b[0]--;
    if (
      paths.some((p) => p.some((k) => same(k, a)) && p.some((k) => same(k, b)))
    )
      continue;
    const west = paths.find((p) => same(p.at(-1)!, a));
    const east = paths.find((p) => same(p[0], b));
    if (west && east) {
      west.push(...east);
      paths.splice(paths.indexOf(east), 1);
    } else if (east) east.unshift(a);
    else if (west) west.push(b);
    else paths.push([a, b]);
  }

  // Hold a straight tangent on the deck, easing into the bends on dry
  // land. A pair of extra knots confines the turn to the approach.
  const spans = crossings(w);
  return paths.map((path) => {
    const knots: Knot[] = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1],
        q = path[i];
      for (const { vertical, axis, start, end } of spans) {
        const along = vertical ? 1 : 0,
          across = 1 - along;
        if (metres(p[across]) !== axis || metres(q[across]) !== axis) continue;
        const a = metres(p[along]),
          b = metres(q[along]);
        const lo = start - Math.min(8, (start - Math.min(a, b)) * 0.3),
          hi = end + Math.min(8, (Math.max(a, b) - end) * 0.3);
        if (Math.min(a, b) >= lo || Math.max(a, b) <= hi) continue;
        for (const s of a < b ? [lo, hi] : [hi, lo]) {
          const point = p.slice();
          point[along] = s / step - 0.5;
          knots.push(point);
        }
      }
      knots.push(q);
    }
    const [curve] = sampleTrails([knots]);
    const line = curve.map(([x, z]) => [metres(x), metres(z)]);
    // Ease the tightest turns into the abutments. A short triangular
    // filter leaves straight spans and the road endpoints in place.
    if (!spans.length) return line;
    return line.map((p, i) => {
      const reach = Math.min(i, line.length - 1 - i, 4);
      const q = p.slice();
      for (let j = 1; j <= reach; j++) {
        const weight = (reach + 1 - j) / (reach + 1) ** 2;
        for (let k = 0; k < 2; k++)
          q[k] += weight * (line[i - j][k] + line[i + j][k] - 2 * p[k]);
      }
      return q;
    });
  });
}

// BA of the route texture store distance from the nearest paved centre
// (24 steps/m) and distance along the road to the nearest dash (32/m).
// A triangular wave interpolates without a seam at the repeat boundary.
// Merge once per road, never once per segment, to avoid scalloped edges.
export function traceStreets(
  w: World,
  field: Uint8Array,
  scratch: Float32Array,
  n = Math.sqrt(scratch.length),
) {
  const scale = n / w.width,
    rows = scratch.length / n;
  const touched: number[] = [];
  scratch.fill(256);
  const paths = streets(w);
  for (const path of paths) {
    let length = 0;
    const [origin, second] = path;
    const vx = second[0] - origin[0],
      vz = second[1] - origin[1],
      firstRun = Math.hypot(vx, vz);
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [a, b] = path[i],
        dx = a - x,
        dz = b - z;
      const len = Math.hypot(dx, dz);
      if (!len) continue;
      const ux = dx / len,
        uz = dz / len;
      const minX = Math.max(0, Math.floor((Math.min(x, a) - 11) * scale)),
        maxX = Math.min(n - 1, Math.ceil((Math.max(x, a) + 11) * scale)),
        minZ = Math.max(0, Math.floor((Math.min(z, b) - 11) * scale)),
        maxZ = Math.min(rows - 1, Math.ceil((Math.max(z, b) + 11) * scale));
      for (let j = minZ; j <= maxZ; j++) {
        const v = (j + 0.5) / scale - z;
        for (let k = minX; k <= maxX; k++) {
          const u = (k + 0.5) / scale - x,
            projection = u * ux + v * uz,
            s = clamp(projection, 0, len);
          const dist = Math.sqrt((u - ux * s) ** 2 + (v - uz * s) ** 2) * 24;
          const p = j * n + k;
          if (dist >= 255 || dist >= scratch[p]) continue;

          if (scratch[p] === 256) touched.push(p);
          scratch[p] = dist;
          const idx = p * 4 + 2;
          if (dist < field[idx]) {
            field[idx + 1] = Math.round(Math.abs(((length + s) % 10) - 5) * 32);
            // Inside the carriageway no gravel ruts are drawn. Store the
            // signed offset here so filtering across zero preserves a thin
            // centre stripe even when it falls between two texels.
            if (dist < 3 * 24)
              field[idx - 2] = Math.round(128 + (v * ux - u * uz) * 40);
          }
        }
      }
      length += len;
    }
    for (const p of touched) {
      const idx = p * 4 + 2,
        a = field[idx] / 24,
        b = scratch[p] / 24;
      const near = Math.min(a, b),
        far = Math.max(a, b);
      // Round the corners of the common apron, preserving full lane width
      // along each arm. Keep centre markings out of the meeting area.
      const f = clamp((10.5 - far) / 3, 0, 1);
      let blend = f * f * (3 - 2 * f);
      // Do not carry the fillet round the end of a branch and onto
      // the opposite shoulder of the through road.
      if (blend && a < 10.5 && firstRun) {
        const dx = ((p % n) + 0.5) / scale - origin[0],
          dz = (Math.floor(p / n) + 0.5) / scale - origin[1];
        const along = (dx * vx + dz * vz) / firstRun;
        blend *= clamp((along + 1) / 4, 0, 1);
      }
      const fillet = Math.max(0, 7 - Math.abs(a - b)) ** 2 / 28;
      field[idx] = Math.round(
        24 * Math.max(0, near - blend * fillet * clamp(near / 4, 0, 1)),
      );
      if (far < 9 || (far < 10.5 && field[idx + 1] > 48)) field[idx + 1] = 255;
      scratch[p] = 256;
    }
    touched.length = 0;
  }
  return paths;
}
