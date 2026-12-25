import { tr } from "./i18n.ts";
import { mountainPass } from "./pass.ts";
import { sampleTrails, corridor } from "./trails.ts";
import data from "./data.json" with { type: "json" };
export const { stars } = data;
export const units = data.units.map((unit) => ({
  ...unit,
  name: tr(unit.name),
  description: tr(unit.description),
}));
// Map IDs are independent of the order of missions in the campaign.
type TerrainMap = Omit<(typeof data.maps)[number], "islands"> & {
  size?: number[];
  terrace?: number[];
  islands: number[][];
};
export const maps: Record<number, TerrainMap> = Object.fromEntries(
  data.maps.map((map) => [map.id, map]),
);
export const transport = {
  ...units[0],
  name: tr("輸送車"),
  dimensions: [2.48, 2.87, 6.55],
  guns: [],
  hp: 240,
  armor: 3,
  speed: 8,
  sight: 80,
  cost: 0,
};
type Attack = {
  power: number;
  range: number;
  affinity: number;
  targetPenalty: number;
};
// Each mount has a distinct set of targets. An absent entry means no shot.
export const weapons = data.weapons.map(
  ({ name, effect, delay, accuracy, falloff, shooterPenalty, targets }) => {
    const profiles: Record<string, Attack | undefined> = targets;
    const values = Object.values(targets) as Attack[];
    return {
      name: tr(name),
      effect,
      delay,
      accuracy,
      falloff,
      shooterPenalty,
      targets: profiles,
      power: Math.max(...values.map((t) => t.power)),
      range: Math.max(...values.map((t) => t.range)),
    };
  },
);
export const damage = (power: number, armor: number) =>
  Math.max(1, power - armor);
// Percentage points. Round once so the displayed percentage is the roll threshold.
export function accuracyAt(
  id: number,
  mode: string,
  distance: number,
  motion?: { shooterMoving: boolean; targetMoving: boolean },
  rangeFactor = 1,
  aim = 0,
) {
  const w = weapons[id],
    t = w.targets[mode];
  if (!t || distance < 0 || distance > t.range * rangeFactor) return;
  const penalty = Math.round((w.falloff * distance) / (t.range * rangeFactor));
  const shooterPenalty = motion?.shooterMoving ? w.shooterPenalty : 0;
  const targetPenalty = motion?.targetMoving ? t.targetPenalty : 0;
  const chance = clamp(
    w.accuracy + t.affinity + aim - penalty - shooterPenalty - targetPenalty,
    0,
    100,
  );
  return {
    base: w.accuracy,
    affinity: t.affinity,
    penalty,
    shooterPenalty,
    targetPenalty,
    chance,
  };
}
export function weaponRange(id: number, mode?: string) {
  const w = weapons[id];
  return mode ? (w.targets[mode]?.range ?? 0) : w.range;
}
function missionKind(kind: string) {
  if (
    kind === "finale" ||
    kind === "rescue" ||
    kind === "rail" ||
    kind === "crossroads" ||
    kind === "evacuation" ||
    kind === "broadcast" ||
    kind === "control" ||
    kind === "timber" ||
    kind === "peaks" ||
    kind === "bridges" ||
    kind === "polder" ||
    kind === "escort" ||
    kind === "defend" ||
    kind === "classic"
  )
    return kind;
  throw Error(tr("不明な作戦です"));
}
export const campaign = data.campaign.map((s) => ({
  ...s,
  // The original name is the save key. Translate it only for display.
  theme: tr(s.theme),
  tip: tr(s.tip),
  deployment: s.deployment,
  random: s.random as number[],
  mission: missionKind(s.mission),
}));
export type Stage = (typeof campaign)[number];
export type Point = { x: number; z: number };
export const grid = 64,
  step = 16,
  width = grid * step;
export const clamp = (x: number, a = 0, b = width - 1) =>
  Math.min(b, Math.max(a, x));
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const cell = (p: Point) =>
  Math.floor(p.x / step) + grid * Math.floor(p.z / step);
export const center = (i: number) => ({
  x: ((i % grid) + 0.5) * step,
  z: (Math.floor(i / grid) + 0.5) * step,
});
// Fixed 16 m cells keep ranges, slopes and vehicle footprints in metres.
// Never change the stride of a live world when previewing a different map.
export function dimensions(id: number) {
  const [columns, rows] = maps[id]?.size ?? [grid, grid];
  return { columns, rows, width: columns * step, depth: rows * step };
}
export const tilePoint = (x: number, z: number) => ({
  x: (x + 0.5) * step,
  z: (z + 0.5) * step,
});
export function validate(s: Stage) {
  const { columns, rows } = dimensions(s.map);
  if (
    !maps[s.map] ||
    !s.available.length ||
    new Set(s.available).size !== s.available.length ||
    (s.mission !== "finale" &&
      [...s.fixed, ...s.random].some((i) => !s.available.includes(i))) ||
    !s.fixed.length ||
    ![s.time, s.cpu, s.budget].every((n) => Number.isInteger(n) && n > 0) ||
    s.zones.length !== 2 ||
    (s.deployment &&
      (s.deployment.length !== 2 ||
        (s.deployment[0][1] >= s.deployment[1][0] &&
          s.deployment[0][3] >= s.deployment[1][2]))) ||
    [...s.zones, ...(s.deployment ?? [])].some(
      ([a, b, c, d]) =>
        ![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0) ||
        a > b ||
        b >= columns ||
        c > d ||
        d >= rows,
    ) ||
    [...s.available, ...s.fixed, ...s.random, ...s.preset].some(
      (i) => !units[i] || !(units[i].cost > 0),
    ) ||
    cost(s.fixed) > s.cpu ||
    cost(s.preset) > s.budget ||
    s.preset.some((i) => !s.available.includes(i))
  )
    throw Error(tr("ステージ設定が不正です"));
}
export const cost = (list: number[]) =>
  list.reduce((n, i) => n + units[i].cost, 0);
export function count(list: number[], type: number) {
  return list.filter((i) => i === type).length;
}
export function validRoster(s: Stage, list: number[]) {
  return (
    list.length > 0 &&
    list.every((i) => s.available.includes(i)) &&
    cost(list) <= s.budget &&
    s.available.every((i) => count(list, i) >= count(s.preset, i))
  );
}
export const flying = (mode: string) =>
  ["air", "heli", "strike"].includes(mode);
const limits = new Map(units.map((u) => [u.mode, u.stepLimit]));
export class World {
  readonly grid: number;
  readonly rows: number;
  readonly width: number;
  readonly depth: number;
  readonly elevations: Float32Array;
  private readonly cliffTops: Float32Array;
  readonly cell = (p: Point) =>
    Math.floor(p.x / step) + this.grid * Math.floor(p.z / step);
  readonly center = (i: number) =>
    tilePoint(i % this.grid, Math.floor(i / this.grid));
  map: (typeof maps)[number];
  tiles: ReturnType<World["tile"]>[];
  trails: number[][][];
  paved: number[][] = [];
  branch: number[][] = [];
  rails: number[][][] = [];
  private pavement?: Uint8Array;
  private corridor: Uint8Array;
  readonly stations: Set<number>;
  readonly footpaths: Point[][] = [];
  private footway = new Set<number>();
  constructor(id: number, stations: number[] = []) {
    const { columns: grid, rows, width, depth } = dimensions(id);
    this.grid = grid;
    this.rows = rows;
    this.width = width;
    this.depth = depth;
    this.elevations = new Float32Array((grid + 1) * (rows + 1));
    this.cliffTops = new Float32Array(this.elevations.length);
    this.stations = new Set(stations);
    this.map = maps[id];
    const slope = this.map.bend * 0.128 + (this.map.estuary ? 0.92 : 0);
    this.boatMargin = 10 + 7 * Math.hypot(1, slope);
    if (this.map.paved) {
      const paths = sampleTrails(
        this.map.branch ? [this.map.paved, this.map.branch] : [this.map.paved],
      );
      [this.paved, this.branch = []] = paths;
      this.pavement = corridor(paths, grid, rows);
    }
    this.rails = sampleTrails(this.map.rails ?? []);
    const railBed = corridor(this.rails, grid, rows);
    this.trails = sampleTrails(this.map.trails);
    this.corridor = corridor(this.trails, grid, rows);
    const endpoints = new Set<number>();
    for (const [x, z, X, Z] of this.map.footpaths) {
      const n = Math.max(Math.abs(X - x), Math.abs(Z - z));
      const line = Array.from({ length: n + 1 }, (_, k) => {
        const i =
          (z + Math.round(((Z - z) * k) / n)) * grid +
          x +
          Math.round(((X - x) * k) / n);
        if ((k > 0 && k < n) || endpoints.has(i)) this.footway.add(i);
        if (k === 0 || k === n) endpoints.add(i);
        return this.center(i);
      });
      this.footpaths.push(line);
    }
    this.tiles = Array.from({ length: grid * rows }, (_, i) =>
      this.tile(i % grid, Math.floor(i / grid), !!railBed[i]),
    );
    // Grade connected roads and trails for the least capable wheeled unit.
    const grading = this.tiles.flatMap((t, i) =>
      t.road || t.trail || (id >= 10 && t.footpath) ? [i] : [],
    );
    for (let k = 0; k < grading.length; k++) {
      const i = grading[k],
        t = this.tiles[i];
      for (const j of [i - grid, i + grid, i - 1, i + 1]) {
        const n = this.tiles[j];
        if (
          n &&
          (n.trail || n.road || (id >= 10 && n.footpath)) &&
          Math.abs(t.x - n.x) <= 1 &&
          n.y > t.y + (id >= 10 && n.footpath ? 9 : 5)
        ) {
          n.y = t.y + (id >= 10 && n.footpath ? 9 : 5);
          grading.push(j);
        }
      }
    }
    for (let z = 0; z <= rows; z++)
      for (let x = 0; x <= grid; x++) {
        for (const a of [-1, 0])
          for (const b of [-1, 0]) {
            const t =
              this.tiles[
                clamp(z + a, 0, rows - 1) * grid + clamp(x + b, 0, grid - 1)
              ];
            const corner = z * (grid + 1) + x;
            this.elevations[corner] += Math.max(5, t.y) / 4;
            this.cliffTops[corner] = Math.max(this.cliffTops[corner], t.cliff);
          }
      }
  }
  // Level only the mesh corners under a foundation. The adjoining ground
  // slopes into it without changing the road grades used for pathfinding.
  levelSite(cells: number[]) {
    const corners = new Set<number>();
    for (const i of cells) {
      const { x, z } = this.tiles[i];
      const a = z * (this.grid + 1) + x;
      for (const j of [a, a + 1, a + this.grid + 1, a + this.grid + 2])
        corners.add(j);
    }
    const height =
      [...corners].reduce((h, j) => h + this.elevations[j], 0) / corners.size;
    for (const j of corners) this.elevations[j] = height;
  }
  // Interpolate the highest adjacent cliff at each corner so helicopters
  // climb before reaching a cliff edge and descend again on the far side.

  helicopterHeight(p: Point) {
    return this.surface(p) + Math.max(18, this.surface(p, this.cliffTops) + 9);
  }
  surface(p: Point, h = this.elevations) {
    const grid = this.grid;
    const x = clamp(p.x, 0, this.width - 1) / step,
      z = clamp(p.z, 0, this.depth - 1) / step;
    const i = Math.floor(z) * (grid + 1) + Math.floor(x),
      u = x % 1,
      v = z % 1;
    return u + v < 1
      ? h[i] * (1 - u - v) + u * h[i + 1] + v * h[i + grid + 1]
      : h[i + grid + 2] * (u + v - 1) +
          (1 - u) * h[i + grid + 1] +
          (1 - v) * h[i + 1];
  }
  shore(x: number, z: number) {
    if (this.map.id === 11) {
      // Below the ridge trail, the western stream joins the eastern one.
      const west = 58 + clamp((z - 57) * 1.2, 0, 11);
      return Math.min(Math.abs(x - west), Math.abs(x - 69)) - 1.62;
    }
    if (this.map.id === 9) {
      // Twin forebays narrow the west bank to a causeway. The south
      // inlets let boats join either group without stranding vehicles.
      const channel = (
        x1: number,
        x2: number,
        z1: number,
        z2: number,
        r: number,
      ) =>
        Math.sqrt(
          Math.max(0, x1 - x, x - x2) ** 2 + Math.max(0, z1 - z, z - z2) ** 2,
        ) - r;
      let shore = Math.min(
        Math.sqrt((x - 48) ** 2 + ((z - 42) * 1.05) ** 2) - 23,
        channel(0, 11, 31, 39, 5),
        channel(28, 37, 28, 39, 5.5),
        channel(23, 30, 45, 45, 1),
        channel(32, 35, 47, 49, 3.5),
        channel(37, 40, 54, 57, 4),
        channel(56, 59, 54, 57, 4),
        channel(56, 83, 55, 55, 1.2),
        channel(50, 60, 28, 30, 5),
      );
      for (const [a, b, r] of this.map.islands)
        shore = Math.max(shore, r - Math.sqrt((x - a) ** 2 + (z - b) ** 2));
      return shore;
    }
    if (this.map.stream) {
      let squared = Infinity;
      const points = this.map.stream;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i],
          dx = b[0] - a[0],
          dz = b[1] - a[1];
        const t = clamp(
          ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz),
          0,
          1,
        );
        squared = Math.min(
          squared,
          (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2,
        );
      }
      return Math.sqrt(squared) - this.map.river;
    }
    if (!this.map.river) return this.grid;
    let bank = Math.abs(x - this.river(z)) - this.map.river;
    if (this.map.estuary) bank -= Math.max(0, 19 - z) * 0.92;
    for (const [a, b, r] of this.map.islands)
      bank = Math.max(bank, r - Math.hypot(x - a, z - b));
    return bank;
  }
  // shore() measures lateral distance in grid units, not perpendicular
  // distance. Account for the steepest bank, the hull including its bow,
  // and up to 10m of shoreline detail in the terrain shader.
  private boatMargin = 0;
  boatFits(p: Point, extra = 0) {
    return (
      p.x >= 7 &&
      p.z >= 7 &&
      p.x < this.width - 7 &&
      p.z < this.depth - 7 &&
      step * this.shore(p.x / step - 0.5, p.z / step - 0.5) <=
        -(this.boatMargin + extra)
    );
  }
  river(z: number) {
    if (this.map.id === 12)
      return 80 + 4 * Math.cos(((z - 29) * Math.PI * 2) / 70);
    return 32 + Math.sin(z * 0.128) * this.map.bend;
  }
  tile(x: number, z: number, rail = false) {
    const grid = this.grid,
      m = this.map,
      bank = this.shore(x, z),
      water = bank < 0,
      road =
        m.bridges.some(
          (row, i) =>
            row === z &&
            (!m.bridgeEnds ||
              (x >= m.bridgeEnds[i][0] && x < m.bridgeEnds[i][1])),
        ) ||
        (!!this.pavement?.[z * grid + x] &&
          (!water || (m.id < 10 && (!m.stream || x === 18)))),
      bridge = road && water;
    const trail = !water && !road && !!this.corridor[z * grid + x];
    // Leave both deployment clearings open, including their approaches.
    const clearing = m.clearings.some(
      ([a, b, r]) => Math.hypot(x - a, z - b) < r,
    );
    const path = this.footway.has(z * grid + x);
    const highTrail = m.id >= 10 && path && !road && !trail;
    const rough =
      !water &&
      !road &&
      !rail &&
      !m.bridges.some((row) => Math.abs(row - z) <= 1) &&
      !trail &&
      !clearing &&
      !this.stations.has(z * grid + x);
    const inPatch = (patches: number[][], scale: number) =>
      patches.some(
        ([a, b, rx, rz]) =>
          ((x - a) / rx) ** 2 + ((z - b) / rz) ** 2 <= scale * scale,
      );
    const pass = m.escarpment && mountainPass(x, z, m.escarpment);
    const cliff = highTrail
      ? 0
      : rough && pass?.crag
        ? 3 + 2 * Math.sin(x * 1.9 - z * 0.6)
        : rough && inPatch(m.cliffs, 1)
          ? Math.round(
              (m.winter ? 34 : m.estuary ? 18 : 26) +
                5 * Math.sin(x * 0.73 + z * 0.35) +
                4 * Math.cos(z * 0.87 - x * 0.36),
            )
          : 0;
    // A dense core blocks vehicles. Its fringe is passable concealment.
    const hedge = rough
      ? m.hedges?.find(
          ([x1, z1, x2, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2,
        )
      : undefined;
    const forest = hedge
      ? 2
      : rough && !cliff && inPatch(m.forests, 1)
        ? inPatch(m.forests, 0.58)
          ? 2
          : 1
        : 0;
    const hill = Math.max(
      0,
      ...m.hills.map(
        ([a, b, r, h]) =>
          h * clamp(1 - Math.hypot(x - a, z - b) / r, 0, 1) ** 1.4,
      ),
    );
    let y = water ? (bridge ? 5 : 0) : 5 + hill * clamp(bank / 3, 0, 1);
    if (pass) y += pass.y;
    if (m.id === 12 && !water) {
      // Grade the two command compounds into the hillside.
      const east = x > 80;
      const edge = Math.max(
        Math.abs(x - (east ? 111 : 46)) - 2,
        Math.abs(z - (east ? 63.5 : 67.5)) - 1.5,
      );
      y += ((east ? 34 : 7) - y) * clamp(1 - edge / 3, 0, 1);
    }
    if (m.terrace && !water) {
      const [cx, cz, height] = m.terrace;
      const edge = Math.max(Math.abs(x - cx) - 2, Math.abs(z - cz) - 1.5);
      y += (height - y) * clamp(1 - edge / 2, 0, 1);
    }
    // A little extra clearance at waypoints keeps the chord between
    // successive centres in the channel on the outside of a bend.
    const navigable = water && this.boatFits(this.center(z * grid + x), 1);
    const footpath =
      highTrail ||
      (path && (forest === 2 || (!!m.paved && rough) || (m.id === 9 && water)));
    if (footpath && water) y = 5;
    return {
      x,
      z,
      water,
      navigable,
      road,
      rail,
      bridge,
      cliff,
      rockFace: !!pass?.crag && rough,
      hedge,
      forest: footpath && !water ? 2 : forest,
      trail,
      footpath,
      footOnly: footpath || forest === 2,
      y,
    };
  }
  height(p: Point) {
    if (p.x < 0 || p.z < 0 || p.x >= this.width || p.z >= this.depth) return 0;
    const t = this.tiles[this.cell(p)];
    return t ? this.surface(p) + t.cliff : 0;
  }
  // Deployment and strategic waypoints must not strand vehicles on isolated islands.
  components = new Map<string, Set<number>>();
  mainRegion(mode: string) {
    const grid = this.grid;
    const cached = this.components.get(mode);
    if (cached) return cached;
    const seen = new Set<number>();
    let largest = new Set<number>();
    for (let i = 0; i < this.tiles.length; i++) {
      if (seen.has(i) || !this.pass(i, mode)) continue;
      const component = new Set([i]);
      for (const j of component) {
        seen.add(j);
        for (const n of [j - grid, j + grid, j + 1, j - 1]) {
          if (
            Math.abs((n % grid) - (j % grid)) <= 1 &&
            !seen.has(n) &&
            this.can(j, n, mode)
          )
            component.add(n);
        }
      }
      if (component.size > largest.size) largest = component;
    }
    this.components.set(mode, largest);
    return largest;
  }
  pass(i: number, mode: string) {
    const t = this.tiles[i];
    if (!t) return false;
    if (flying(mode)) return true;
    if (this.stations.has(i)) return false;
    if (mode === "boat") return t.navigable;
    return (
      !t.cliff &&
      (mode === "foot" || !t.footOnly) &&
      (!t.water || t.bridge || (mode === "foot" && t.footpath))
    );
  }
  can(a: number, b: number, m: string) {
    return (
      this.pass(b, m) &&
      (flying(m) ||
        Math.abs(this.tiles[a].y - this.tiles[b].y) <= (limits.get(m) ?? 0))
    );
  }
  fits(p: Point, m: string, r: number) {
    if (p.x < r || p.z < r || p.x >= this.width - r || p.z >= this.depth - r)
      return false;
    if (m === "boat") return this.pass(this.cell(p), m) && this.boatFits(p);
    for (const x of [-r, r])
      for (const z of [-r, r])
        if (!this.pass(this.cell({ x: p.x + x, z: p.z + z }), m)) return false;
    return true;
  }
  path(start: Point, end: Point, m: string, radius = 0) {
    if (
      m === "boat" &&
      (!this.fits(start, m, radius) || !this.boatFits(end, 1))
    )
      return null;
    if (
      [start, end].some(
        (p) => p.x < 0 || p.z < 0 || p.x >= this.width || p.z >= this.depth,
      )
    )
      return null;
    const a = this.cell(start),
      b = this.cell(end);
    if (!this.pass(b, m)) return null;
    if (!this.fits(end, m, radius)) end = this.center(b);
    if (!this.fits(end, m, radius)) return null;
    if (flying(m) || a === b) return [end];
    const grid = this.grid;
    const offsets = [
      1,
      -1,
      grid,
      -grid,
      grid - 1,
      1 - grid,
      grid + 1,
      -grid - 1,
    ];
    const prev = new Int32Array(this.tiles.length).fill(-1),
      score = new Float64Array(this.tiles.length).fill(Infinity);
    score[a] = 0;
    const heuristic = new Float32Array(this.tiles.length);
    const rank = (i: number) =>
      score[i] + (heuristic[i] ||= (dist(this.center(i), end) / step) * 0.7);
    // Indexed binary heap. A better route only bubbles the changed tile up.
    // Keep insertion order for ties so existing missions follow the same paths.
    const heap = [a],
      slot = new Int32Array(this.tiles.length),
      order = new Int32Array(this.tiles.length);
    let serial = 0;
    const before = (i: number, j: number) => {
      const delta = rank(i) - rank(j);
      return delta < 0 || (delta === 0 && order[i] < order[j]);
    };
    const put = (k: number, id: number) => {
      heap[k] = id;
      slot[id] = k + 1;
    };
    const enqueue = (id: number) => {
      let k = slot[id] - 1;
      if (k < 0) {
        k = heap.length;
        order[id] = ++serial;
      }
      while (k) {
        const parent = (k - 1) >> 1;
        if (!before(id, heap[parent])) break;
        put(k, heap[parent]);
        k = parent;
      }
      put(k, id);
    };
    while (heap.length) {
      const i = heap[0],
        last = heap.pop()!;
      slot[i] = 0;
      if (heap.length) {
        let k = 0;
        while (k * 2 + 1 < heap.length) {
          let child = k * 2 + 1;
          if (child + 1 < heap.length && before(heap[child + 1], heap[child]))
            child++;
          if (!before(heap[child], last)) break;
          put(k, heap[child]);
          k = child;
        }
        put(k, last);
      }
      if (i === b) {
        const route: Point[] = [end];
        for (let j = b; j !== a; j = prev[j]) route.unshift(this.center(j));
        if (m === "boat" && dist(start, this.center(a)) > 0.01)
          route.unshift(this.center(a));
        return route;
      }
      for (const d of offsets) {
        const j = i + d,
          dx = (j % grid) - (i % grid);
        if (Math.abs(dx) > 1 || !this.can(i, j, m)) continue;
        const diag = dx && Math.abs(d) > 1;
        if (diag && (!this.can(i, i + dx, m) || !this.can(i, j - dx, m)))
          continue;
        const v =
          score[i] +
          (diag ? 1.414 : 1) *
            (this.tiles[j].road && m !== "boat"
              ? 0.78
              : this.tiles[j].trail
                ? 0.9
                : this.tiles[j].forest
                  ? m === "foot"
                    ? this.tiles[j].footpath
                      ? 1
                      : this.tiles[j].forest === 2
                        ? 1.65
                        : 1.2
                    : 1.8
                  : 1);
        if (v < score[j]) {
          score[j] = v;
          prev[j] = i;
          enqueue(j);
        }
      }
    }
    return null;
  }
}
