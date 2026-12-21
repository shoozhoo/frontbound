import type { Game, Unit } from "./game.ts";
import { tilePoint, dist, type Point } from "./world.ts";

export type Placement = Map<Unit, number>;

const frontToBack = [
  "wheel",
  "track",
  "armor",
  "foot",
  "heli",
  "strike",
  "air",
  "aa",
  "ew",
  "deploy",
  "cargo",
];
const role = (u: Unit) => frontToBack.indexOf(u.d.mode);

// The game requires a diagonal cell of clearance. A checkerboard leaves room
// for the entire detachment even when the player points near a narrow shore.
function pack(
  grid: number,
  members: Unit[],
  allowed: Map<string, Set<number>>,
  ordered: number[],
) {
  const result: Placement = new Map();
  const blocked = new Set<number>();
  for (const u of members) {
    const cells = allowed.get(u.d.mode)!;
    const i = ordered.find((k) => !blocked.has(k) && cells.has(k));
    if (i === undefined) return;
    result.set(u, i);
    for (const d of [0, -1, 1, -grid, grid]) blocked.add(i + d);
  }
  return result;
}

export function areaCenter(bounds: number[]): Point {
  const [x, X, z, Z] = bounds;
  const a = tilePoint(x, z),
    b = tilePoint(X, Z);
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}

// Cache terrain and occupancy once per selection, not on every pointer move.
export class DeploymentPlanner {
  private readonly game: Game;
  private allowed = new Map<string, Set<number>>();
  private members: Unit[];
  readonly cells: number[];
  constructor(game: Game, group: ReadonlySet<Unit>) {
    this.game = game;
    const all = new Set<number>();
    for (const u of group) {
      if (this.allowed.has(u.d.mode)) continue;
      const cells = game.deploymentCells(u, group);
      this.allowed.set(u.d.mode, new Set(cells));
      for (const i of cells) all.add(i);
    }
    this.cells = [...all];
    this.members = [...group].sort(
      (a, b) =>
        this.allowed.get(a.d.mode)!.size - this.allowed.get(b.d.mode)!.size ||
        a.id - b.id,
    );
  }
  plan(area: number, target: Point): Placement | undefined {
    const g = this.game,
      bounds = g.deploymentAreas[area];
    if (!this.members.length || !bounds) return;
    const { grid, center } = g.world;
    const origin = areaCenter(bounds);
    const enemy = g
      .team(1)
      .sort((a, b) => dist(a, origin) - dist(b, origin))[0];
    const length = enemy && dist(enemy, origin);
    const dx = length ? (enemy.x - origin.x) / length : 0;
    const dz = length ? (enemy.z - origin.z) / length : -1;
    const depth = (i: number) => {
      const p = center(i);
      return (p.x - target.x) * dx + (p.z - target.z) * dz;
    };
    // A little extra weight on depth spreads rows across the front.
    const cost = (i: number) =>
      dist(center(i), target) ** 2 + depth(i) ** 2 * 0.35;
    const ordered = this.cells
      .filter((i) => g.areaOf(i) === area)
      .sort((a, b) => cost(a) - cost(b));
    const parity = (i: number) => ((i % grid) + Math.floor(i / grid)) % 2;
    let best: Placement | undefined,
      bestCost = Infinity;
    for (const candidates of [
      ordered,
      ordered.filter((i) => !parity(i)),
      ordered.filter((i) => parity(i)),
    ]) {
      const placement = pack(grid, this.members, this.allowed, candidates);
      if (!placement) continue;
      const score = [...placement.values()].reduce(
        (sum, i) => sum + cost(i),
        0,
      );
      if (score < bestCost) {
        best = placement;
        bestCost = score;
      }
    }
    if (!best) return;
    // Exchange compatible slots only. Boats keep the water cells reserved above.
    const line = this.members
      .filter((u) => u.d.mode !== "boat")
      .sort((a, b) => role(a) - role(b));
    for (const [index, u] of line.entries()) {
      for (const v of line.slice(index + 1)) {
        const a = best.get(u)!,
          b = best.get(v)!;
        if (
          depth(b) > depth(a) &&
          this.allowed.get(u.d.mode)!.has(b) &&
          this.allowed.get(v.d.mode)!.has(a)
        ) {
          best.set(u, b);
          best.set(v, a);
        }
      }
    }
    return best;
  }
}

export class Deployment {
  readonly game: Game;
  selected: Set<Unit>;
  planner: DeploymentPlanner;
  private history: Placement[] = [];
  multiple = false;
  // -1 keeps the full battlefield visible.
  focus = -1;
  constructor(game: Game) {
    this.game = game;
    this.selected = new Set(this.wing(0));
    if (!this.selected.size) this.selected = new Set(this.wing(1));
    this.planner = new DeploymentPlanner(game, this.selected);
  }
  wing(i: number) {
    return this.game
      .team(0)
      .filter((u) => this.game.initialArea[u.id] === i && u.d.mode !== "boat");
  }
  select(units: Unit[], toggle = this.multiple) {
    const remove = units.every((u) => this.selected.has(u));
    if (!toggle) this.selected = new Set(units);
    else
      for (const u of units) {
        if (remove) this.selected.delete(u);
        else this.selected.add(u);
      }
    this.planner = new DeploymentPlanner(this.game, this.selected);
  }
  get canUndo() {
    return this.history.length > 0;
  }
  apply(moves: Placement) {
    const before = new Map(
      [...moves.keys()].map((u) => [u, this.game.world.cell(u)]),
    );
    if (!this.game.deploy(moves)) return false;
    if ([...moves].some(([u, i]) => before.get(u) !== i))
      this.history.push(before);
    this.planner = new DeploymentPlanner(this.game, this.selected);
    return true;
  }
  undo() {
    const moves = this.history.at(-1);
    if (!moves || !this.game.deploy(moves)) return;
    this.history.pop();
    this.select([...moves.keys()], false);
  }
}
