import { tr } from "./i18n.ts";
import {
  heightDelta,
  sightFactor,
  shotDelta,
  directFactor,
  aimPoints,
  underLedge,
} from "./elevation.ts";
import { planFormation, setMarchPace, type Waypoint } from "./formation.ts";
import { timberStacks } from "./north.ts";
import { Mission, radius } from "./missions.ts";
import {
  World,
  units,
  transport,
  damage,
  accuracyAt,
  weaponRange,
  weapons,
  stars,
  validate,
  validRoster,
  cost,
  dist,
  clamp,
  flying,
  step,
  type Stage,
  type Point,
} from "./world.ts";
export const blastDuration = 1.1;
export type Unit = Point & {
  id: number;
  side: number;
  support?: boolean;
  ambulance?: string;
  convoy?: boolean;
  waiting?: boolean;
  type: number;
  d: (typeof units)[number];
  hp: number;
  y: number;
  yaw: number;
  aim?: number;
  secondaryAim?: number;
  wreckUntil?: number;
  v: number;
  moving: boolean;
  path: Waypoint[];
  march?: number;
  pace?: number;
  goal: Point;
  seen: boolean;
  observed?: boolean;
  jammed?: boolean;
  mounted?: boolean;
  onFootUntil?: number;
  target?: Unit;
  cool: number[];
  deploy: number;
};
export const deployed = (u: Unit) =>
  u.d.mode !== "deploy" || (u.deploy >= 1 && !u.path.length);
export const priorityMode = (u: Unit) =>
  u.target?.seen && u.target.hp ? u.target.d.mode : undefined;
export const rangeAgainst = (u: Unit, mode?: string) =>
  Math.max(0, ...u.d.guns.map((id) => weaponRange(id, mode)));
export const maxRange = (u: Unit) => rangeAgainst(u, priorityMode(u));
// Combat hit tolerances are independent of physical spacing on the map.
const separation = (u: Unit) =>
  u.mounted ? 2.9 : Math.max(u.d.dimensions[0], u.d.dimensions[2]) / 2 + 0.25;
export const jamRadius = 180;
export const sightOf = (u: Unit) => u.d.sight * (u.jammed ? 0.5 : 1);
export const sightAt = (u: Unit, y: number, mode?: string) =>
  sightOf(u) * sightFactor(heightDelta(u.d.mode, u.y, y, mode));
export const reachAt = (u: Unit, range: number, y: number, mode?: string) =>
  range * directFactor(shotDelta(u.d.mode, u.y, y, mode));
export const shotAccuracy = (u: Unit, id: number, target: Unit) => {
  const delta = shotDelta(u.d.mode, u.y, target.y, target.d.mode);
  const elevation = aimPoints(delta);
  const stats = accuracyAt(
    id,
    target.d.mode,
    dist(u, target),
    {
      shooterMoving: u.moving,
      targetMoving: target.moving,
    },
    directFactor(delta),
    elevation,
  );
  if (!stats) return;
  const bonus =
    target.observed && u.d.mode !== "strike"
      ? Math.min(100 - stats.chance, u.d.mode === "deploy" ? 15 : 10)
      : 0;
  return { ...stats, elevation, bonus, chance: stats.chance + bonus };
};
export type Shot = Point & {
  y: number;
  dx: number;
  dy: number;
  dz: number;
  weapon: number;
  launchY: number;
  travelled: number;
  missile?: boolean;
  contact?: Unit;
  duration: number;
  arc?: { height: number };
  missed?: boolean;
  from: Unit;
  left: number;
};
// Use the same parabola for the physical shell and every point on its trail.
export function shotHeight(s: Shot, age: number) {
  const t = age / s.duration;
  return s.launchY + s.dy * age + (s.arc ? 4 * s.arc.height * t * (1 - t) : 0);
}
export type EventName =
  | "発見"
  | "被弾"
  | "撃破されました"
  | "到達できません"
  | "発射"
  | "着弾"
  | "撃破";
export const score = (list: Unit[]) =>
  list.reduce((n, u) => n + (u.d.cost * u.hp) / u.d.hp, 0);
export const rating = (fraction: number) =>
  1 + stars.filter((t) => fraction >= t).length;
function enemy(s: Stage) {
  const list = s.fixed.slice();
  while (true) {
    const pool = s.random.filter((i) => cost(list) + units[i].cost <= s.cpu);
    if (!pool.length) return list;
    list.push(pool[Math.floor(Math.random() * pool.length)]);
  }
}
export class Game {
  world: World;
  stage: Stage;
  all: Unit[] = [];
  shots: Shot[] = [];
  effects: (Point & {
    y: number;
    life: number;
    duration: number;
    shot: Shot;
    hit: boolean;
    blastSize?: number;
  })[] = [];
  elapsed = 0;
  nextScan = 0;
  nextCPU = 0;
  paused = false;
  fast = false;
  get canAccelerate() {
    return (
      !this.result &&
      this.elapsed < this.stage.time &&
      !this.all.some((u) => u.side && u.hp && u.seen) &&
      !this.mission.zones.some(
        (z) => z.contested || (z.owner === 0 && z.claim === 1),
      )
    );
  }
  result = "";
  initial: number;
  event: (msg: EventName, p: Point, effect?: string) => void = () => {};
  mission: Mission;
  // Indexed by friendly unit ID, frozen at sortie even as units move or die.
  readonly initialArea: number[] = [];
  readonly deploymentAreas: number[][];
  readonly areaNames: string[];
  private readonly startCells: number[];
  roll = Math.random;
  constructor(
    s: Stage,
    list: number[],
    initialCells: (number | undefined)[] = [],
    opponents?: number[],
  ) {
    this.mission = new Mission(s);
    validate(s);
    this.stage = s;
    this.deploymentAreas = s.deployment ?? [s.zones[0]];
    this.areaNames = this.mission.north?.names ?? [tr("西隊"), tr("東隊")];
    this.world = new World(s.map, [
      ...this.mission.zones.flatMap((z) => z.post ?? []),
      ...(this.mission.railway?.stations ?? []),
      ...(this.mission.crossroads?.stations ?? []),
      ...(this.mission.evacuation?.stations ?? []),
      ...(this.mission.broadcast?.landmarks.map((p) => p.cell) ?? []),
      ...(this.mission.rescue?.landmarks.map((p) => p.cell) ?? []),
    ]);
    // Both visits to the valley use the same hillside clinic foundations.
    if (this.mission.evacuation || this.mission.finale?.code === "14B")
      for (const z of this.mission.zones.slice(0, 2))
        if (z.post) this.world.levelSite(z.post);
    const starts = this.deploymentAreas.map((bounds) =>
      this.spawnSlots(bounds),
    );
    this.startCells = starts.flatMap((slots) => slots.map((slot) => slot.i));
    if (!validRoster(s, list))
      throw Error(tr("固定配備・使用機種・予算を確認してください"));
    this.initial = cost(list);
    const escort = this.mission.kind === "escort";
    const teams = [escort ? [...list, -1] : list, opponents ?? enemy(s)];
    teams.forEach((team, side) => {
      const scenario =
        this.mission.rescue ??
        this.mission.railway ??
        this.mission.crossroads ??
        this.mission.evacuation ??
        this.mission.broadcast ??
        this.mission.finale ??
        this.mission.north ??
        this.mission.polder ??
        this.mission.estuary;
      const slots =
        side && scenario
          ? [
              scenario.positions.map((i) => ({
                i,
                point: this.world.center(i),
              })),
            ]
          : side
            ? [this.spawnSlots(s.zones[1])]
            : starts;
      team.forEach((type, k) => {
        const d = type === -1 ? transport : units[type];
        const requested = side ? undefined : initialCells[k];
        const ferry = this.mission.north?.landing;
        const advance =
          !side && requested !== undefined && ferry?.includes(requested);
        if (
          advance &&
          (type !== 7 ||
            k >= s.preset.length ||
            this.all.filter((u) => ferry!.includes(this.world.cell(u)))
              .length >= 2)
        )
          throw Error(tr("先発隊は固定の歩兵2班までです"));
        // Balance each type first, then the overall numbers. Fall back to
        // the other start if the preferred one is full or lacks water.
        const candidates = advance
          ? [{ i: requested, point: this.world.center(requested) }]
          : slots.length === 1
            ? slots[0]
            : this.preferSecondArea(type)
              ? [...slots[1], ...slots[0]]
              : [...slots[0], ...slots[1]];
        const p = (
          side && this.mission.finale
            ? this.mission.finale.spawn(this, k, d.mode)
            : candidates
        ).find(
          ({ i }) =>
            (requested === undefined
              ? side ||
                initialCells.every(
                  (k) =>
                    k === undefined ||
                    dist(this.world.center(k), this.world.center(i)) >=
                      step * Math.SQRT2,
                )
              : requested === i) && this.freeSlot(i, d.mode),
        )?.point;
        if (!p)
          throw Error(
            tr("配置できない地点です。空いている配備地点を選択してください。"),
          );
        const u = {
          ...p,
          type,
          d,
          id: this.all.length,
          side,
          hp: d.hp,
          y: 0,
          yaw: side ? 0 : Math.PI,
          v: 0,
          moving: false,
          path: [],
          goal: p,
          seen: false,
          cool: d.guns.map(() => 0),
          deploy: 0,
        };
        u.y = this.alt(u);
        this.all.push(u);
        if (!side) this.initialArea[u.id] = this.areaOf(this.world.cell(u));
        if (type === -1) this.mission.transport = u;
      });
    });
    this.mission.rescue?.setup(this);
    this.mission.railway?.setup(this);
    this.mission.evacuation?.setup(this);
    this.mission.finale?.setup(this);
    this.mission.north?.setup(this);
  }
  private preferSecondArea(type: number) {
    let same = 0,
      total = 0;
    for (const u of this.all) {
      const area = this.initialArea[u.id];
      if (area < 0) continue;
      const balance = area === 0 ? 1 : -1;
      total += balance;
      if (u.type === type) same += balance;
    }
    if (same || total) return (same || total) > 0;
    // The eastern route in the polder needs an extra tank for the detour.
    return !!this.mission.polder && type === 1;
  }
  areaOf(i: number) {
    const { x, z } = this.world.tiles[i];
    return this.deploymentAreas.findIndex(
      ([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d,
    );
  }
  private spawnSlots([x1, x2, z1, z2]: number[]) {
    // Each stage places the zone on one shore. Keep even aircraft and
    // drones over land, reserving the adjoining water for boats.
    const ideal = {
      x: ((x1 + x2 + 1) * step) / 2,
      z: ((z1 + z2 + 1) * step) / 2,
    };
    return this.world.tiles
      .flatMap((t, i) =>
        t.x >= x1 &&
        t.x <= x2 &&
        t.z >= z1 &&
        t.z <= z2 &&
        !t.cliff &&
        !t.forest &&
        (!this.stage.deployment ||
          (!this.world.stations.has(i) &&
            (this.stage.mission !== "timber" ||
              !timberStacks.some(([x, z]) => x === t.x && z === t.z)))) &&
        t.y < 28
          ? [{ i, point: this.world.center(i), water: t.water }]
          : [],
      )
      .map((slot) => {
        const t = this.world.tiles[slot.i];
        // Prefer clear ground or open water over the rocky shoreline.
        const margin = Math.abs(this.world.shore(t.x, t.z));
        return {
          ...slot,
          rank: dist(slot.point, ideal) + (margin < 0.65 ? step * 1.5 : 0),
        };
      })
      .sort((a, b) => a.rank - b.rank);
  }
  private freeSlot(i: number, mode: string, moving?: ReadonlySet<Unit>) {
    const point = this.world.center(i);
    return (
      this.world.tiles[i].water === (mode === "boat") &&
      this.world.mainRegion(mode).has(i) &&
      this.all.every(
        (u) => moving?.has(u) || dist(u, point) >= step * Math.SQRT2,
      )
    );
  }
  deploymentCells(u: Unit, moving: ReadonlySet<Unit> = new Set([u])) {
    if (u.support || u.side || this.elapsed || !this.all.includes(u)) return [];
    return this.startCells.filter((i) => this.freeSlot(i, u.d.mode, moving));
  }
  // Validate the complete proposal against stationary units and each other
  // before changing any position. This also permits swaps and atomic undo.
  deploy(moves: ReadonlyMap<Unit, number>) {
    if (this.elapsed || !moves.size) return false;
    const moving = new Set(moves.keys());
    const ferry = this.mission.north?.landing;
    const taken: Point[] = [];
    for (const [u, i] of moves) {
      if (u.side || u.support || !u.hp || this.all[u.id] !== u) return false;
      if (ferry?.includes(i)) {
        if (u.type !== 7 || u.id >= this.stage.preset.length) return false;
      } else if (!this.startCells.includes(i)) return false;
      const p = this.world.center(i);
      if (
        !this.freeSlot(i, u.d.mode, moving) ||
        taken.some((q) => dist(p, q) < step * Math.SQRT2)
      )
        return false;
      taken.push(p);
    }
    for (const [u, i] of moves) {
      Object.assign(u, this.world.center(i));
      u.goal = this.world.center(i);
      this.initialArea[u.id] = this.areaOf(i);
      u.y = this.alt(u);
    }
    this.mission.north?.setup(this);
    return true;
  }
  reposition(u: Unit, i: number) {
    return this.deploy(new Map([[u, i]]));
  }
  alt(u: Unit) {
    if (u.d.mode === "strike") {
      const clearance = u.target ? clamp(dist(u, u.target) * 0.55, 4, 33) : 33;
      return Math.max(5, this.world.height(u)) + clearance;
    }
    if (u.d.mode === "heli") return this.world.helicopterHeight(u);
    if (u.d.mode === "air") return Math.max(76, this.world.height(u) + 30);
    return Math.max(5, this.world.height(u)) + 4;
  }
  private onTeam(u: Unit, side: number, includeSupport: boolean) {
    return (
      u.hp > 0 &&
      u.side === side &&
      (!u.support ||
        (includeSupport &&
          (u.convoy || u.ambulance || this.mission.rescue?.repaired)))
    );
  }
  team(side: number, includeSupport = false) {
    return this.all.filter((u) => this.onTeam(u, side, includeSupport));
  }
  get visible() {
    return this.all.filter((u) => u.hp > 0 && (!u.side || u.seen));
  }
  marchId = 0;
  move(
    group: Unit[],
    point: Point,
    append = false,
    preference: "auto" | "road" = "auto",
  ) {
    if (this.result) return;
    if (
      point.x < 0 ||
      point.x >= this.world.width ||
      point.z < 0 ||
      point.z >= this.world.depth
    )
      return;
    group = group.filter((u) => !u.support && u.hp);
    // Commands on a structure target the open capture area alongside it.
    const objective = this.mission.zones.find((z) =>
      z.post?.includes(this.world.cell(point)),
    );
    if (objective) point = { x: objective.x, z: objective.z };
    // An explicit road order keeps even a lone squad on the vehicle route.
    const road = preference === "road";
    const plans =
      group.length > 1
        ? planFormation(this.world, group, point, append, road)
        : undefined;
    const march = plans && plans.size > 1 ? ++this.marchId : undefined;
    for (const u of group) {
      const start = append ? (u.path.at(-1) ?? u) : u;
      const route = plans
        ? plans.get(u)
        : this.world.path(
            start,
            point,
            road && this.world.pass(this.world.cell(start), "wheel")
              ? "wheel"
              : u.d.mode,
            u.d.size,
          );
      if (!route) {
        if (!u.side) this.event("到達できません", point);
        continue;
      }
      u.path = append ? u.path.concat(route) : route;
      u.goal = route[route.length - 1];
      u.target = undefined;
      u.march = march;
      u.pace = undefined;
    }
  }
  // Cancel the player's orders, leaving automatic fire and reloads intact.
  // Scenario vehicles (including the ambulances) have their own controls.
  stop(group: Iterable<Unit>) {
    if (this.result) return;
    for (const u of group) {
      if (u.side || u.support || !u.hp) continue;
      u.path = [];
      u.goal = { x: u.x, z: u.z };
      u.march = undefined;
      u.pace = undefined;
      u.target = undefined;
      u.v = 0;
      u.moving = false;
      if (u.d.mode === "foot") u.mounted = false;
      if (u.d.mode === "strike") u.y = this.alt(u);
    }
  }
  order(group: Unit[], target: Unit) {
    if (this.result || !target.seen || !target.hp) return;
    for (const u of group)
      if (!u.support && u.d.guns.length) {
        if (u.d.mode === "strike") {
          if (!rangeAgainst(u, target.d.mode)) continue;
          u.path = [];
          u.march = undefined;
          u.pace = undefined;
        }
        u.target = target;
      }
  }
  clear(a: Unit, b: Point & { y: number; d?: { mode: string } }) {
    const range = dist(a, b),
      steps = Math.ceil(range / 5);
    if (
      !flying(a.d.mode) &&
      !flying(b.d?.mode ?? "ground") &&
      underLedge(a.y - b.y, range)
    )
      return false;
    let foliage = 0;
    for (let i = 1; i < steps; i++) {
      const f = i / steps,
        p = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
      const ground = this.world.height(p),
        ray = a.y + (b.y - a.y) * f;
      if (ground > ray) return false;
      const forest = this.world.tiles[this.world.cell(p)]?.forest;
      if (forest && ray < ground + 11) {
        foliage += range / steps;
        if (foliage >= (forest === 2 ? 12 : 24)) return false;
      }
    }
    return true;
  }
  scan() {
    const living = [this.team(0, true), this.team(1)];
    for (const u of this.all)
      u.jammed =
        (u.d.mode === "air" || u.d.mode === "strike") &&
        living[1 - u.side].some(
          (v) => v.d.mode === "ew" && dist(u, v) <= jamRadius,
        );
    for (const u of this.all) {
      const concealed =
        u.d.mode === "foot" &&
        !u.mounted &&
        this.world.tiles[this.world.cell(u)].forest;
      const observers =
        u.hp &&
        (!u.support || u.convoy || u.ambulance || this.mission.rescue?.repaired)
          ? living[1 - u.side].filter(
              (v) =>
                dist(u, v) <=
                  sightAt(v, u.y, u.d.mode) * (concealed ? 0.65 : 1) &&
                this.clear(v, u),
            )
          : [];
      const found = observers.length > 0;
      u.observed = observers.some((v) => v.d.mode === "air");
      if (found && !u.seen && u.side) this.event("発見", u);
      u.seen = found;
    }
    for (const u of this.all)
      if (u.target && !u.target.seen) {
        u.target = undefined;
        if (u.d.mode === "strike") u.path = [];
      }
  }
  cpu() {
    if (this.mission.north) return this.mission.north.cpu(this);
    if (this.mission.polder) return this.mission.polder.cpu(this);
    if (this.mission.estuary) return this.mission.estuary.cpu(this);
    if (this.mission.broadcast) return this.mission.broadcast.cpu(this);
    if (this.mission.evacuation) return this.mission.evacuation.cpu(this);
    if (this.mission.crossroads) return this.mission.crossroads.cpu(this);
    if (this.mission.railway) return this.mission.railway.cpu(this);
    if (this.mission.rescue) return this.mission.rescue.cpu(this);
    const known = this.team(0).filter((u) => u.seen);
    const allies = this.team(1);
    for (const u of allies) {
      const objective = this.mission.objective(this, u);
      if (this.mission.finale && !objective) continue;
      if (u.d.mode === "strike") {
        const target = known
          .filter((t) => !flying(t.d.mode))
          .sort((a, b) => dist(a, u) - dist(b, u))[0];
        if (target) {
          this.order([u], target);
          continue;
        }
      }
      // Air support cannot occupy the HQ. Scout from outside gun range
      // and let helicopters engage from their current firing position.
      if (
        (u.d.mode === "air" &&
          known.some(
            (t) =>
              dist(u, t) <= sightAt(u, t.y, t.d.mode) &&
              this.clear(u, t) &&
              allies.some(
                (a) =>
                  a.d.mode !== "air" &&
                  a.d.guns.some((id) => this.inRange(a, t, id)),
              ),
          )) ||
        (u.d.mode === "heli" &&
          // The last air wing must cross the eastern ridge on its run at the tunnel.
          !(
            this.mission.finale?.code === "15A" &&
            objective &&
            dist(u, objective) > 56
          ) &&
          known.some((t) => u.d.guns.some((id) => this.inRange(u, t, id))))
      ) {
        u.path = [];
        u.goal = { x: u.x, z: u.z };
        continue;
      }
      const target = known
        .filter((t) => rangeAgainst(u, t.d.mode) > 0)
        .sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (
        target &&
        (!objective || u.d.mode === "deploy" || dist(u, objective) < 46) &&
        dist(target, u) <
          reachAt(u, rangeAgainst(u, target.d.mode), target.y, target.d.mode) *
            0.9 &&
        (u.d.mode === "deploy" || this.clear(u, target))
      ) {
        u.path = [];
        u.goal = { x: u.x, z: u.z };
        continue;
      }
      if (
        objective
          ? dist(u, objective) < 28 ||
            (u.path.length && dist(u.goal, objective) < 48)
          : !target &&
            u.path.length &&
            !(
              this.elapsed >= this.stage.rally[2] &&
              this.elapsed < this.stage.rally[2] + this.stage.pace
            )
      )
        continue;
      const rally = this.stage.rally;
      const goal =
        objective ??
        target ??
        (this.elapsed < rally[2]
          ? {
              x: rally[0] + ((u.id % 4) - 2) * 32,
              z: rally[1] + (u.id % 3) * 22,
            }
          : {
              x:
                ((this.stage.zones[0][0] + this.stage.zones[0][1] + 1) * step) /
                  2 +
                Math.sin(u.id * 4 + this.elapsed * 0.05) * 70,
              z: 890,
            });
      const near: Point[] = [];
      const wanted = 1 + (u.id % 5);
      for (const i of this.world.mainRegion(u.d.mode)) {
        const point = this.world.center(i);
        if (
          near.length === wanted &&
          dist(point, goal) >= dist(near[wanted - 1], goal)
        )
          continue;
        near.push(point);
        near.sort((a, b) => dist(a, goal) - dist(b, goal));
        if (near.length > wanted) near.pop();
      }
      if (near.length) this.move([u], near[near.length - 1]);
    }
  }
  // The carrier is part of the squad, with no separate HP, slot or orders.
  private updateCarrier(u: Unit) {
    if (
      this.all.some(
        (t) => t.side !== u.side && t.hp && t.seen && dist(u, t) <= u.d.sight,
      )
    )
      u.onFootUntil = this.elapsed + 4;
    const remaining = dist(u, u.goal);
    u.mounted =
      u.path.length > 0 &&
      remaining >= (u.mounted ? 24 : 96) &&
      !this.world.tiles[this.world.cell(u)].footOnly &&
      !this.world.tiles[this.world.cell(u.path[0])].footOnly &&
      this.elapsed >= (u.onFootUntil ?? 0) &&
      !this.mission.zones.some((z) => dist(u, z) <= radius);
  }
  private travelSpeed(u: Unit) {
    const m = u.d.mode,
      t = this.world.tiles[this.world.cell(u)];
    return (
      (u.mounted ? u.d.carrierSpeed! : u.d.speed) *
      (flying(m) || m === "boat"
        ? 1
        : t.road
          ? 1.3
          : t.forest
            ? m === "foot" && !u.mounted
              ? t.footpath
                ? 1
                : t.forest === 2
                  ? 0.65
                  : 0.9
              : 0.55
            : t.trail
              ? 1.1
              : t.y > 12
                ? 0.75
                : 1)
    );
  }
  drive(u: Unit, dt: number) {
    u.moving = false;
    if (u.waiting) {
      u.v = 0;
      return;
    }
    const m = u.d.mode;
    if (m === "foot") this.updateCarrier(u);
    if (m === "strike" && u.target) {
      if (u.target.hp && u.target.seen) {
        const { x, z } = u.target;
        u.path = [{ x, z }];
        u.goal = u.path[0];
      } else {
        u.target = undefined;
        u.path = [];
      }
    }
    if (m === "deploy") {
      // Snap the endpoints so 180 simulation steps complete a 3s transition.
      const next = u.deploy + (u.path.length ? -dt : dt) / u.d.transition;
      u.deploy = next >= 1 - 1e-9 ? 1 : next <= 1e-9 ? 0 : next;
      if (!u.deploy) u.aim = undefined;
      if (u.deploy > 0) {
        u.v = 0;
        return;
      }
    }
    // Vehicles sharing a trail need not occupy the exact same intermediate
    // point. Keep the last destination precise and never skip a blocked turn.
    // Boats must complete every turn to avoid cutting across the bank.
    if (
      m !== "boat" &&
      u.path.length > 1 &&
      (u.path[0].marchScale === undefined
        ? this.world.cell(u) === this.world.cell(u.path[0])
        : dist(u, u.path[0]) < 5)
    )
      u.path.shift();
    const p = u.path[0];
    if (!p) {
      if (m === "heli" && u.aim !== undefined) {
        const delta = u.aim - u.yaw;
        u.yaw += clamp(
          Math.atan2(Math.sin(delta), Math.cos(delta)),
          -u.d.turnRate * dt,
          u.d.turnRate * dt,
        );
      }
      if (m === "strike") u.y = this.alt(u);
      u.v = 0;
      return;
    }
    const speed = Math.min(u.pace ?? Infinity, this.travelSpeed(u));
    const r = dist(u, p),
      angle = Math.atan2(p.x - u.x, p.z - u.z) - u.yaw;
    u.yaw += clamp(
      Math.atan2(Math.sin(angle), Math.cos(angle)),
      -u.d.turnRate * dt,
      u.d.turnRate * dt,
    );
    u.v = Math.min(
      speed,
      u.v + u.d.acceleration * dt,
      u.path.length === 1 ? Math.sqrt(80 * r) : speed,
    );
    // Rotate into a new course before accelerating along it.
    const alignment = Math.max(0, Math.cos(angle));
    const f = r ? Math.min(1, (u.v * dt * alignment) / r) : 1;
    const next = { x: u.x + (p.x - u.x) * f, z: u.z + (p.z - u.z) * f };
    if (
      !flying(m) &&
      (!this.world.can(this.world.cell(u), this.world.cell(next), m) ||
        (m === "boat" && !this.world.boatFits(next)))
    ) {
      const detour = this.world.path(u, p, m, u.d.size);
      if (detour) u.path.splice(0, 1, ...detour);
      else u.path = [];
      return;
    }
    // Drive speed can be positive while turning in place or waiting on a detour.
    u.moving = dist(next, u) > 1e-7;
    u.x = next.x;
    u.z = next.z;
    u.y = this.alt(u);
    if (f === 1) u.path.shift();
    if (
      u.mounted &&
      (!u.path.length ||
        this.world.tiles[this.world.cell(u)].footOnly ||
        this.mission.zones.some((z) => dist(u, z) <= radius))
    )
      u.mounted = false;
  }
  // The map and fire control share the same checks, including direct sight
  // from the firing unit even when another ally detected the enemy.
  blockedBy(u: Unit, target: Unit, weaponId: number) {
    if (!target.hp || !target.seen) return tr("敵未発見");
    const profile = weapons[weaponId].targets[target.d.mode];
    if (!profile) return flying(target.d.mode) ? tr("対空不可") : tr("対象外");
    if (dist(target, u) > reachAt(u, profile.range, target.y, target.d.mode))
      return tr("射程外");
    if (
      u.d.mode !== "deploy" &&
      u.d.mode !== "strike" &&
      !this.clear(u, target)
    )
      return tr("障害物あり");
    return "";
  }
  inRange(u: Unit, target: Unit, weaponId: number) {
    return !this.blockedBy(u, target, weaponId);
  }
  artilleryStatus(u: Unit) {
    const seconds = (t: number) =>
      (Math.ceil(t * 10 - 1e-8) / 10).toFixed(1) + tr("秒");
    if (u.path.length)
      return u.deploy
        ? tr("移動準備 ") + seconds(u.deploy * u.d.transition)
        : tr("移動中");
    if (!deployed(u))
      return tr("発射準備 ") + seconds((1 - u.deploy) * u.d.transition);
    if (u.cool[0] > 0) return tr("次弾まで ") + seconds(u.cool[0]);
    const id = u.d.guns[0];
    const reasons = this.team(1 - u.side, true)
      .filter((t) => t.seen)
      .map((t) => this.blockedBy(u, t, id));
    if (reasons.includes("")) return tr("発射可能");
    if (u.target?.seen && u.target.hp) return this.blockedBy(u, u.target, id);
    return (
      ([tr("障害物あり"), tr("射程外"), tr("対空不可")] as const).find(
        (reason) => reasons.includes(reason),
      ) ?? tr("敵未発見")
    );
  }
  // Predict the next target for one mount, even during its reload.
  acquire(u: Unit, id: number): Unit | undefined {
    if (u.d.mode === "strike")
      return u.target && this.inRange(u, u.target, id) ? u.target : undefined;
    // Only visible opponents can be engaged. Pick one in roster order
    // without building and sorting a list for every mount on every tick.
    const preferArmor = u.d.mode === "heli" && id === u.d.guns[0];
    let best: Unit | undefined;
    let distance = Infinity;
    for (const t of this.all) {
      if (
        !t.seen ||
        !this.onTeam(t, 1 - u.side, true) ||
        !this.inRange(u, t, id)
      )
        continue;
      if (t === u.target) return t;
      const priority = preferArmor && t.d.mode === "track";
      const current = preferArmor && best?.d.mode === "track";
      const d = dist(u, t);
      if (!best || (priority !== current ? priority : d < distance)) {
        best = t;
        distance = d;
      }
    }
    return best;
  }
  fire(u: Unit, dt: number) {
    if (u.side && this.mission.finale?.inReserve(u)) return;
    u.d.guns.forEach((id, k) => {
      // Reload time elapses during travel. Only a deployed gun may shoot.
      u.cool[k] = Math.max(0, u.cool[k] - dt);
      if (u.cool[k] > 1e-9 || !deployed(u)) return;
      u.cool[k] = 0;
      const w = weapons[id];
      const b = this.acquire(u, id);
      if (!b) return;
      if (k === 0) u.aim = Math.atan2(b.x - u.x, b.z - u.z);
      else u.secondaryAim = Math.atan2(b.x - u.x, b.z - u.z);
      u.cool[k] = w.delay;
      const distance = dist(u, b);
      const { chance } = shotAccuracy(u, id, b)!;
      const roll = this.roll();
      const missed = roll >= chance / 100;
      // Use the same roll to send misses to either side of the target.
      const offset = missed
        ? (roll < (1 + chance / 100) / 2 ? -1 : 1) * (b.d.size + 7)
        : 0;
      const dx = b.x - u.x + (distance ? (b.z - u.z) / distance : 1) * offset;
      const dz = b.z - u.z - (distance ? (b.x - u.x) / distance : 0) * offset;
      const impact = u.d.mode === "strike",
        indirect = u.d.mode === "deploy";
      const time = impact
        ? dt
        : indirect
          ? 0.6 + distance / 260
          : Math.max(0.02, Math.hypot(dx, dz, b.y - u.y) / 420);
      if (impact) u.hp = 0;
      this.shots.push({
        x: u.x,
        y: u.y,
        z: u.z,
        dx: dx / time,
        dy: (b.y - u.y) / time,
        dz: dz / time,
        missed,
        weapon: id,
        launchY: u.y,
        travelled: 0,
        missile: (u.d.mode === "heli" || u.d.mode === "aa") && k === 0,
        duration: time,
        arc: indirect ? { height: Math.max(60, distance * 0.45) } : undefined,
        from: u,
        contact: impact ? b : undefined,
        left: time,
      });
      if (!u.side || u.seen) this.event("発射", u, w.effect);
    });
  }
  fadeEffects(dt: number) {
    this.effects = this.effects.filter((e) => (e.life -= dt) > 0);
  }
  tick(dt: number) {
    if (this.paused || this.result) return;
    this.elapsed += dt;
    if (this.elapsed >= this.nextScan) {
      this.scan();
      this.nextScan = this.elapsed + 0.15;
      if (this.mission.rescue?.firstContact(this)) {
        this.fast = false;
        this.paused = true;
        return;
      }
    }
    if (this.elapsed >= this.nextCPU) {
      this.cpu();
      this.nextCPU = this.elapsed + this.stage.pace;
    }
    setMarchPace(this.all, (u) => this.travelSpeed(u));
    // Both teams fire from the same tick's positions and movement states.
    for (const u of this.all) if (u.hp) this.drive(u, dt);
    for (const u of this.all)
      if (u.hp && (!u.support || u.convoy || this.mission.rescue?.repaired))
        this.fire(u, dt);
    for (const a of this.all)
      for (let j = a.id + 1; a.hp && j < this.all.length; j++) {
        const b = this.all[j];
        if (!b.hp || Math.abs(a.y - b.y) > 10) continue;
        const spacing = separation(a) + separation(b);
        if (Math.abs(a.x - b.x) >= spacing || Math.abs(a.z - b.z) >= spacing)
          continue;
        const r = dist(a, b),
          gap = spacing - r;
        if (gap <= 0) continue;
        for (const u of [a, b]) {
          if (u.support) continue;
          const f = ((u === a ? 1 : -1) * gap) / 2;
          const p = {
            x: clamp(
              u.x + f * (r ? (a.x - b.x) / r : 1),
              0,
              this.world.width - 1,
            ),
            z: clamp(
              u.z + f * (r ? (a.z - b.z) / r : 0),
              0,
              this.world.depth - 1,
            ),
          };
          if (
            this.world.can(this.world.cell(u), this.world.cell(p), u.d.mode) &&
            this.world.fits(p, u.d.mode, Math.min(u.d.size, separation(u)))
          ) {
            Object.assign(u, p);
            if (u.mounted && this.world.tiles[this.world.cell(u)].footOnly)
              u.mounted = false;
            u.y = this.alt(u);
          }
        }
      }
    this.fadeEffects(dt);
    this.shots = this.shots.filter((s) => {
      const f = Math.min(dt, s.left);
      s.left -= f;
      s.x += s.dx * f;
      s.z += s.dz * f;
      if (s.arc) s.y = shotHeight(s, s.duration - s.left);
      else s.y += s.dy * f;
      if (s.arc && s.left > 1e-8) return true;
      // An intercepted round must use the actual victim's profile.
      const w = weapons[s.weapon];
      s.travelled += Math.hypot(s.dx, s.dz) * f;
      const hit = s.missed
        ? undefined
        : s.contact
          ? s.contact.hp
            ? s.contact
            : undefined
          : this.team(1 - s.from.side, true).find((t) => {
              if (Math.hypot(dist(t, s), t.y - s.y) >= t.d.size + 2)
                return false;
              const profile = w.targets[t.d.mode];
              if (!profile) return false;
              const factor = directFactor(
                shotDelta(s.from.d.mode, s.launchY, t.y, t.d.mode),
              );
              return s.travelled <= profile.range * factor + 1e-6;
            });
      if (!hit && s.left > 1e-8 && s.y > this.world.height(s)) return true;
      if (hit) {
        const power = w.targets[hit.d.mode]!.power;
        if (hit.d.mode === "foot") {
          hit.mounted = false;
          hit.onFootUntil = this.elapsed + 4;
        }
        hit.hp = Math.max(0, hit.hp - damage(power, hit.d.armor));
        if (!hit.hp && !hit.side) hit.wreckUntil = this.elapsed + 2.4;
        if (!hit.side) this.event(hit.hp ? "被弾" : "撃破されました", hit);
        else if (hit.seen && !hit.hp) this.event("撃破", hit);
      }
      if ((!s.from.side || s.from.seen) && (!hit?.side || hit.seen)) {
        const destroyed = hit?.side && !hit.hp ? hit : undefined;
        // The hit tolerance extends beyond the mesh. Anchor sparks to the
        // actual victim (including an interceptor), not the edge of that circle.
        const center = hit ?? s;
        const duration =
          destroyed || s.contact
            ? blastDuration
            : s.arc || s.missile || (hit && !hit.hp)
              ? 0.8
              : ["tank", "naval"].includes(weapons[s.weapon].effect)
                ? 0.55
                : 0.24;
        this.effects.push({
          x: center.x,
          z: center.z,
          y: center.y,
          blastSize: destroyed?.d.size ?? (s.contact ? 4 : undefined),
          shot: s,
          hit: !!hit,
          duration,
          life: duration,
        });
        this.event("着弾", s);
      }
      return false;
    });
    if (this.mission.kind === "classic") {
      const a = score(this.team(0)),
        b = score(this.team(1));
      if (!a || !b || this.elapsed + 1e-8 >= this.stage.time)
        this.result = a === b ? "引き分け" : a > b ? "勝利" : "敗北";
    } else this.mission.tick(this, dt);
    if (this.fast && !this.canAccelerate) this.fast = false;
  }
}
