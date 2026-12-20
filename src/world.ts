import { mountainPass } from "./pass.ts";
import { sampleTrails, corridor } from "./trails.ts";
import data from "./data.json" with { type: "json" };
export const { units, stars } = data;
// Map IDs are independent of the order of missions in the campaign.
type TerrainMap = Omit<(typeof data.maps)[number], "islands"> & {
  terrace?: number[];
  islands: number[][];
};
export const maps: Record<number, TerrainMap> = Object.fromEntries(
  data.maps.map((map) => [map.id, map]),
);
export const transport = {
  ...units[0],
  name: "輸送車",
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
      name,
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
  throw Error("不明な作戦です");
}
export const campaign = data.campaign.map((s) => ({
  ...s,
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
export function validate(s: Stage) {
  if (
    !maps[s.map] ||
    !s.available.length ||
    new Set(s.available).size !== s.available.length ||
    [...s.fixed, ...s.random].some((i) => !s.available.includes(i)) ||
    !s.fixed.length ||
    ![s.time, s.cpu, s.budget].every((n) => Number.isInteger(n) && n > 0) ||
    s.zones.length !== 2 ||
    (s.deployment &&
      (s.deployment.length !== 2 ||
        (s.deployment[0][1] >= s.deployment[1][0] &&
          s.deployment[0][3] >= s.deployment[1][2]))) ||
    [...s.zones, ...(s.deployment ?? [])].some(
      ([a, b, c, d]) =>
        ![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0 && v < grid) ||
        a > b ||
        c > d,
    ) ||
    [...s.available, ...s.fixed, ...s.random, ...s.preset].some(
      (i) => !units[i] || !(units[i].cost > 0),
    ) ||
    cost(s.fixed) > s.cpu ||
    cost(s.preset) > s.budget ||
    s.preset.some((i) => !s.available.includes(i))
  )
    throw Error("ステージ設定が不正です");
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
  elevations = new Float32Array((grid + 1) ** 2);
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
    this.stations = new Set(stations);
    this.map = maps[id];
    const slope = this.map.bend * 0.128 + (this.map.estuary ? 0.92 : 0);
    this.boatMargin = 10 + 7 * Math.hypot(1, slope);
    if (this.map.paved) {
      const paths = sampleTrails(
        this.map.branch ? [this.map.paved, this.map.branch] : [this.map.paved],
      );
      [this.paved, this.branch = []] = paths;
      this.pavement = corridor(paths, grid);
    }
    this.rails = sampleTrails(this.map.rails ?? []);
    const railBed = corridor(this.rails, grid);
    this.trails = sampleTrails(this.map.trails);
    this.corridor = corridor(this.trails, grid);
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
        return center(i);
      });
      this.footpaths.push(line);
    }
    this.tiles = Array.from({ length: grid ** 2 }, (_, i) =>
      this.tile(i % grid, i >> 6, !!railBed[i]),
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
    for (let z = 0; z <= grid; z++)
      for (let x = 0; x <= grid; x++) {
        for (const a of [-1, 0])
          for (const b of [-1, 0]) {
            const t =
              this.tiles[
                clamp(z + a, 0, grid - 1) * grid + clamp(x + b, 0, grid - 1)
              ];
            const corner = z * (grid + 1) + x;
            this.elevations[corner] += Math.max(5, t.y) / 4;
            this.cliffTops[corner] = Math.max(this.cliffTops[corner], t.cliff);
          }
      }
  }
  // Interpolate the highest adjacent cliff at each corner so helicopters
  // climb before reaching a cliff edge and descend again on the far side.
  private cliffTops = new Float32Array((grid + 1) ** 2);
  helicopterHeight(p: Point) {
    return this.surface(p) + Math.max(18, this.surface(p, this.cliffTops) + 9);
  }
  surface(p: Point, h = this.elevations) {
    const x = clamp(p.x) / step,
      z = clamp(p.z) / step;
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
      const west = 26 + clamp((z - 38) * 0.9, 0, 10);
      return Math.min(Math.abs(x - west), Math.abs(x - 36)) - 1.62;
    }
    if (this.map.id === 9) {
      // Signed distance in cells. Two flooded basins leave a three-cell
      // causeway at x=12. The shallow outfall ends short of the eastern road.
      const lake = Math.sqrt((x - 31) ** 2 + ((z - 29) * 0.91) ** 2) - 15,
        west =
          Math.sqrt(
            Math.max(0, x - 23, 18 - x) ** 2 + Math.max(0, 19 - z, z - 27) ** 2,
          ) - 4.4,
        marsh =
          Math.sqrt(
            Math.max(0, x - 6) ** 2 + Math.max(0, 21 - z, z - 29) ** 2,
          ) - 4.4,
        berth =
          Math.sqrt(
            (x - 32) ** 2 + Math.max(0, z - 42) ** 2 + Math.max(0, 37 - z) ** 2,
          ) - 5.1,
        outlet =
          Math.sqrt(Math.max(0, x - 55, 36 - x) ** 2 + (z - 41) ** 2) - 1.18;
      const sluice =
        Math.sqrt(Math.max(0, 15.5 - x) ** 2 + (z - 32) ** 2) - 0.9;
      const bank = Math.min(
        lake,
        west,
        marsh,
        berth,
        outlet,
        Math.max(sluice, x - 20),
        Math.sqrt((x - 39) ** 2 + ((z - 15) * 1.5) ** 2) - 4.8,
        Math.sqrt((x - 20) ** 2 + ((z - 35) * 0.8) ** 2) - 3.1,
      );
      // Reedy islets break up the long sight lines over the reservoir.
      let shore = bank;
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
    if (!this.map.river) return grid;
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
      p.x < width - 7 &&
      p.z < width - 7 &&
      step * this.shore(p.x / step - 0.5, p.z / step - 0.5) <=
        -(this.boatMargin + extra)
    );
  }
  river(z: number) {
    if (this.map.id === 12)
      return 32 + 4 * Math.cos(((z - 6) * Math.PI * 2) / 51);
    return 32 + Math.sin(z * 0.128) * this.map.bend;
  }
  tile(x: number, z: number, rail = false) {
    const m = this.map,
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
      const east = x > 32;
      const edge = Math.max(
        Math.abs(x - (east ? 51 : 8)) - 2,
        Math.abs(z - (east ? 33.5 : 43.5)) - 1.5,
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
    const navigable = water && this.boatFits(center(z * grid + x), 1);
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
    const t = this.tiles[cell(p)];
    return t ? this.surface(p) + t.cliff : 0;
  }
  // Deployment and strategic waypoints must not strand vehicles on isolated islands.
  components = new Map<string, Set<number>>();
  mainRegion(mode: string) {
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
    if (p.x < r || p.z < r || p.x >= width - r || p.z >= width - r)
      return false;
    if (m === "boat") return this.pass(cell(p), m) && this.boatFits(p);
    for (const x of [-r, r])
      for (const z of [-r, r])
        if (!this.pass(cell({ x: p.x + x, z: p.z + z }), m)) return false;
    return true;
  }
  path(start: Point, end: Point, m: string, radius = 0) {
    if (
      m === "boat" &&
      (!this.fits(start, m, radius) || !this.boatFits(end, 1))
    )
      return null;
    const a = cell(start),
      b = cell(end);
    if (!this.pass(b, m)) return null;
    if (!this.fits(end, m, radius)) end = center(b);
    if (!this.fits(end, m, radius)) return null;
    if (flying(m) || a === b) return [end];
    const prev = new Int32Array(grid ** 2).fill(-1),
      score = new Float64Array(grid ** 2).fill(Infinity);
    const open = new Set([a]);
    score[a] = 0;
    const heuristic = new Float32Array(grid ** 2);
    const rank = (i: number) =>
      score[i] + (heuristic[i] ||= (dist(center(i), end) / step) * 0.7);
    while (open.size) {
      let i = -1,
        best = Infinity;
      for (const j of open) {
        const f = rank(j);
        if (f < best) {
          best = f;
          i = j;
        }
      }
      open.delete(i);
      if (i === b) {
        const route: Point[] = [end];
        for (let j = b; j !== a; j = prev[j]) route.unshift(center(j));
        if (m === "boat" && dist(start, center(a)) > 0.01)
          route.unshift(center(a));
        return route;
      }
      for (const d of [1, -1, 64, -64, 63, -63, 65, -65]) {
        const j = i + d,
          dx = (j % 64) - (i % 64);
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
          open.add(j);
        }
      }
    }
    return null;
  }
}
