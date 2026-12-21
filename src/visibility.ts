import {
  sightAt,
  reachAt,
  priorityMode,
  sightOf,
  deployed,
  maxRange,
  type Game,
  type Unit,
} from "./game.ts";
import { grid, width, flying, weapons } from "./world.ts";

// Without a designated target, keep anti-air reach separate from the
// terrain-adjusted ground envelope, even on a dual-purpose machine gun.
const groundRanges = weapons.map((w) =>
  Math.max(
    0,
    ...Object.entries(w.targets).map(([k, t]) =>
      flying(k) ? 0 : (t?.range ?? 0),
    ),
  ),
);
const skyRanges = weapons.map((w) =>
  Math.max(
    0,
    ...Object.entries(w.targets).map(([k, t]) =>
      flying(k) ? (t?.range ?? 0) : 0,
    ),
  ),
);
export const groundRange = (u: Unit) =>
  priorityMode(u)
    ? maxRange(u)
    : Math.max(0, ...u.d.guns.map((id) => groundRanges[id]));
function displayReach(u: Unit, base: number, id?: number) {
  const priority = priorityMode(u);
  if (priority) return (y: number) => reachAt(u, base, y, priority);
  const ground = id === undefined ? groundRange(u) : groundRanges[id];
  const air =
    id === undefined
      ? Math.max(0, ...u.d.guns.map((id) => skyRanges[id]))
      : skyRanges[id];
  return (y: number) => Math.max(air, reachAt(u, ground, y));
}

// Ground visibility is a display layer. Actual contacts still use their own altitude.
export const resolution = grid * 2;
const spacing = width / resolution;
export class GroundVisibility {
  private lastScan = -1;
  private observers?: string;
  private selection = "";
  private paused = false;
  private pending?: Generator<void>;
  private buffer: Uint8ClampedArray;
  readonly shade: Uint8ClampedArray;
  readonly columns: number;
  readonly rows: number;
  constructor(world?: Game["world"]) {
    this.columns = world ? world.grid * 2 : resolution;
    this.rows = world ? world.rows * 2 : resolution;
    this.buffer = new Uint8ClampedArray(this.columns * this.rows);
    this.shade = new Uint8ClampedArray(this.buffer.length);
  }

  // An explicit selection samples weapon coverage. Changes while paused must
  // refresh the overlay even though the simulation's scan clock is frozen.
  update(game: Game, selected?: Unit[], vision = false, budgetMs = Infinity) {
    const fire = selected !== undefined && !vision;
    const attackers = selected?.filter(
      (u) => u.hp && !u.side && (!fire || (deployed(u) && u.d.guns.length)),
    );
    const selection =
      attackers
        ?.map((u) =>
          [
            fire,
            u.id,
            fire ? groundRange(u) : sightOf(u),
            priorityMode(u),
            u.target?.id,
          ].join("/"),
        )
        .join(",") ??
      "team/" +
        game
          .team(0, true)
          .map((u) => u.id)
          .join(",");
    const immediate =
      this.selection !== selection ||
      game.paused ||
      this.observers === undefined;
    // A scan can advance again before this one finishes, especially at 4x.
    // Finish the snapshot instead of restarting it on every frame.
    if (this.pending && !immediate) return this.advance(budgetMs);
    if (
      this.lastScan === game.nextScan &&
      this.selection === selection &&
      this.paused === game.paused &&
      !this.pending
    )
      return false;
    this.selection = selection;
    this.paused = game.paused;
    this.lastScan = game.nextScan;
    const team = (attackers ?? game.team(0, true))
      .map((u) => ({ u, r: fire ? groundRange(u) : sightOf(u) }))
      .sort((a, b) => b.r - a.r);
    const key = team
      .map(({ u, r }) =>
        [
          u.id,
          u.x,
          u.z,
          u.y,
          r,
          fire,
          fire ? priorityMode(u) : "",
          fire ? u.target?.y : "",
        ].join(","),
      )
      .join(";");
    if (this.observers === key)
      return this.pending ? this.advance(Infinity) : false;
    this.observers = key;
    this.pending = this.sample(
      game,
      team.map(({ u, r }) => ({
        u: { ...u, target: u.target && { ...u.target } },
        r,
      })),
      fire,
    );
    return this.advance(immediate ? Infinity : budgetMs);
  }

  private advance(budgetMs: number) {
    const end = performance.now() + budgetMs;
    do {
      if (this.pending!.next().done) {
        this.pending = undefined;
        // Only publish complete masks. The main map and minimap share this array.
        this.shade.set(this.buffer);
        return true;
      }
    } while (performance.now() < end);
    return false;
  }

  private *sample(game: Game, team: { u: Unit; r: number }[], fire: boolean) {
    this.buffer.fill(255);
    const p = { x: 0, y: 0, z: 0 };
    for (const { u, r: base } of team) {
      const mode = fire ? priorityMode(u) : undefined;
      const airTarget = mode && flying(mode) ? u.target : undefined;
      const r = fire ? reachAt(u, base, u.y - 30, mode) : sightAt(u, u.y - 30);
      if (!r) continue;
      const left = Math.max(0, Math.floor((u.x - r) / spacing));
      const right = Math.min(this.columns, Math.ceil((u.x + r) / spacing));
      const top = Math.max(0, Math.floor((u.z - r) / spacing));
      const bottom = Math.min(this.rows, Math.ceil((u.z + r) / spacing));
      for (let z = top; z < bottom; z++) {
        p.z = (z + 0.5) * spacing;
        for (let x = left; x < right; x++) {
          const i = z * this.columns + x;
          if (!this.buffer[i]) continue;
          p.x = (x + 0.5) * spacing;
          const d2 = (p.x - u.x) ** 2 + (p.z - u.z) ** 2;
          if (d2 > r * r) continue;
          p.y = airTarget?.y ?? game.world.height(p) + 4;
          const limit = fire ? reachAt(u, base, p.y, mode) : sightAt(u, p.y);
          if (d2 > limit * limit) continue;
          if (
            (fire && (u.d.mode === "deploy" || u.d.mode === "strike")) ||
            game.clear(u, airTarget ? { ...p, d: airTarget.d } : p)
          )
            this.buffer[i] = 0;
        }
        yield;
      }
    }
  }
}

// The outline shows the outer distance limit. Sample inward to handle
// separate bands of reachable terrain beyond a ridge. The tint and target
// brackets still check line of sight, including holes inside this boundary.
export function rangeOutline(
  game: Game,
  u: Unit,
  base: number,
  kind: "sight" | "fire" | "jam",
  id?: number,
) {
  const reach =
    kind === "jam"
      ? () => base
      : kind === "sight"
        ? (y: number) => sightAt(u, y)
        : displayReach(u, base, id);
  const outer = reach(u.y - 30),
    inner = reach(u.y + 30);
  const segments = 144;
  return Array.from({ length: segments + 1 }, (_, i) => {
    const angle = (i * Math.PI * 2) / segments;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const p = { x: 0, z: 0 };
    const allowed = (r: number) => {
      p.x = u.x + r * dx;
      p.z = u.z + r * dz;
      return r <= reach(game.world.height(p) + 4);
    };
    let r = outer;
    while (r > inner && !allowed(r)) r = Math.max(inner, r - 3);
    if (r < outer) {
      let hi = Math.min(outer, r + 3);
      for (let j = 0; j < 5; j++) {
        const mid = (r + hi) * 0.5;
        if (allowed(mid)) r = mid;
        else hi = mid;
      }
    }
    return { x: u.x + r * dx, z: u.z + r * dz };
  });
}
