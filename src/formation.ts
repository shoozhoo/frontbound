import { clamp, dist, flying, step, type Point, type World } from "./world.ts";
import { radius as captureRadius } from "./missions.ts";
import type { Unit } from "./game.ts";

const rank = (u: Unit) =>
  u.type === -1
    ? 9
    : [
        "track",
        "wheel",
        "armor",
        "foot",
        "heli",
        "strike",
        "aa",
        "ew",
        "deploy",
        "air",
      ].indexOf(u.d.mode);
const ground = (u: Unit) => !flying(u.d.mode) && u.d.mode !== "boat";

// Convert each lane's metres to metres on the shared route. Keeping this on
// the segment also preserves earlier legs when another order is queued.
export type Waypoint = Point & { marchScale?: number };

function groundSlots(land: Unit[], cols: number) {
  const slots = new Map<Unit, { across: number; back: number }>();
  const line = (u: Unit) =>
    u.type === -1 || ["deploy", "ew", "aa"].includes(u.d.mode)
      ? 2
      : u.d.mode === "foot"
        ? 1
        : 0;
  let back = 0;
  for (const role of [0, 1, 2]) {
    const group = land.filter((u) => line(u) === role);
    if (role === 2 && back) back = Math.max(back, 32);
    for (let i = 0; i < group.length; i += cols) {
      const row = group.slice(i, i + cols);
      row.forEach((u, j) =>
        slots.set(u, {
          across: (j - (row.length - 1) / 2) * step,
          back,
        }),
      );
      back += 20;
    }
  }
  return slots;
}

// Keep a common distance reference through bends. Collapse the entire row
// where either flank would hit an obstacle, then reopen it past the choke.
function corridor(
  world: World,
  spine: Point[],
  mode: string,
  radius: number,
  half: number,
) {
  let length = 0;
  const gates = spine.map((mid, i) => {
    const from = spine[Math.max(0, i - 2)],
      to = spine[Math.min(spine.length - 1, i + 2)];
    const d = dist(from, to) || 1;
    const side = (offset: number) => ({
      x: mid.x + ((to.z - from.z) * offset) / d,
      z: mid.z - ((to.x - from.x) * offset) / d,
    });
    if (i) length += dist(spine[i - 1], mid);
    const narrow =
      world.tiles[world.cell(mid)].bridge ||
      (half > 0 &&
        [-half, half].some(
          (x) => !freeLane(world, mid, side(x), mode, radius),
        ));
    return { side, at: length, clearance: narrow ? 0 : Infinity };
  });
  // Start merging before reaching a bridge, not at the water's edge.
  for (let i = 1; i < gates.length; i++)
    gates[i].clearance = Math.min(
      gates[i].clearance,
      gates[i - 1].clearance + gates[i].at - gates[i - 1].at,
    );
  for (let i = gates.length - 2; i >= 0; i--)
    gates[i].clearance = Math.min(
      gates[i].clearance,
      gates[i + 1].clearance + gates[i + 1].at - gates[i].at,
    );
  return { gates, length };
}

// Compute slots in the local frame of the order. The same layout works for
// reversed movement, a rotated camera, and orders queued during a pause.
export function planFormation(
  world: World,
  units: Unit[],
  point: Point,
  append: boolean,
  road = false,
) {
  const start = (u: Unit) => (append ? (u.path.at(-1) ?? u) : u);
  const members = units.filter(
    (u) =>
      u.hp &&
      world.pass(world.cell(point), u.d.mode) &&
      (u.d.mode !== "boat" || world.boatFits(point, 1)),
  );
  if (!members.length) return new Map<Unit, Waypoint[]>();
  const origins = members.map(start);
  const origin = {
    x: origins.reduce((n, p) => n + p.x, 0) / members.length,
    z: origins.reduce((n, p) => n + p.z, 0) / members.length,
  };
  const distance = dist(point, origin);
  const dx = distance ? (point.x - origin.x) / distance : 0;
  const dz = distance ? (point.z - origin.z) / distance : -1;
  const lateral = (p: Point) => (p.x - origin.x) * dz - (p.z - origin.z) * dx;
  const team = members.sort(
    (a, b) => rank(a) - rank(b) || lateral(start(a)) - lateral(start(b)),
  );
  const land = team.filter(ground);
  const lead = land
    .slice()
    .sort(
      (a, b) =>
        Number(a.d.mode === "foot") - Number(b.d.mode === "foot") ||
        a.d.stepLimit - b.d.stepLimit,
    )[0];
  // Plan the shared route with a vehicle whenever a vehicle is in the group.
  // A foot-only order can instead take forest shortcuts.
  // For a queued bridge crossing the slowest vehicle can be last in line.
  // Start the next common route at the exit side to avoid a U-turn.
  const routeStart =
    append &&
    land.length > 1 &&
    land.every((t) => world.tiles[world.cell(start(t))].bridge)
      ? land.map(start).sort((a, b) => dist(a, point) - dist(b, point))[0]
      : lead
        ? start(lead)
        : origin;
  const leadMode =
    road && world.pass(world.cell(routeStart), "wheel")
      ? "wheel"
      : lead?.d.mode;
  const spine =
    land.length > 1
      ? world.path(routeStart, point, leadMode, lead.d.size)
      : null;
  const taken: Point[] = [];
  const cols = team.length <= 2 ? 2 : team.length <= 6 ? 3 : 4;
  const slots = groundSlots(land, cols);
  const lane =
    spine &&
    corridor(
      world,
      [
        routeStart,
        ...spine.filter(
          (p, i) => dist(p, i ? spine[i - 1] : routeStart) > 0.01,
        ),
      ],
      leadMode,
      Math.max(...land.map((u) => u.d.size)),
      Math.max(...Array.from(slots.values(), (s) => Math.abs(s.across))),
    );
  // Face the final approach even when the road wraps around a hill.
  const approach = lane?.gates.find((g) => lane.length - g.at <= 40)?.side(0);
  const final = approach && dist(approach, point) > 8 ? approach : origin;
  const d = dist(final, point);
  const fx = d ? (point.x - final.x) / d : dx,
    fz = d ? (point.z - final.z) / d : dz;
  const bridge = world.tiles[world.cell(point)]?.bridge;
  const routes = new Map<Unit, Waypoint[]>();
  for (const [index, u] of team.entries()) {
    const a = start(u),
      mode = u.d.mode;
    const routeMode =
      spine &&
      ground(u) &&
      mode === "foot" &&
      leadMode !== "foot" &&
      world.pass(world.cell(a), leadMode)
        ? leadMode
        : mode;
    const row = Math.floor(index / cols);
    const across =
      slots.get(u)?.across ??
      ((index % cols) - (Math.min(cols, team.length - row * cols) - 1) / 2) *
        step;
    const back =
      slots.get(u)?.back ??
      (mode === "air" && team.some((t) => t.d.mode !== "air")
        ? Math.min(64, distance * 0.25)
        : row * step);
    const slot =
      bridge && ground(u)
        ? {
            x:
              point.x -
              Math.sign(dx || 1) *
                (land.indexOf(u) - (land.length - 1) / 2) *
                12,
            z: world.center(world.cell(point)).z,
          }
        : {
            x: point.x + fz * across - fx * back,
            z: point.z - fx * across - fz * back,
          };
    const free = (p: Point) =>
      (!ground(u) || bridge || dist(p, point) <= captureRadius - 2) &&
      world.fits(p, routeMode, u.d.size) &&
      taken.every((q) => dist(q, p) >= (bridge ? 11.9 : 14));
    let end = slot;
    if (!free(slot)) {
      const choices: Point[] = [];
      for (let x = -5; x <= 5; x++)
        for (let z = -5; z <= 5; z++) {
          const i = world.cell(point) + x + z * world.grid,
            c = world.center(i);
          if (c.z >= 0 && c.z < world.depth && dist(c, point) < 88 && free(c))
            choices.push(c);
        }
      const weight = (p: Point) =>
        dist(p, slot) + (mode === "air" ? 0 : dist(p, point) * 0.48);
      end = choices.sort((p, q) => weight(p) - weight(q))[0] ?? point;
    }
    const path: Waypoint[] = [];
    let left: number | undefined;
    if (lane && ground(u) && (routeMode !== "foot" || leadMode === "foot")) {
      const column = land.indexOf(u) * 12;
      // "left" measures progress in the front row's frame. Shift the
      // longitudinal positions before the lateral lanes start to merge.
      for (const gate of lane.gates) {
        const spread = clamp((gate.clearance - 12) / 36, 0, 1);
        const release = Math.max(0, gate.clearance - 32) * 0.55;
        const offset = clamp(back, column - release, column + release);
        const remaining =
          lane.length -
          gate.at -
          (bridge ? column - (land.length - 1) * 6 : offset);
        if (remaining < 24) break;
        if (gate.at < 32) continue;
        const prev = path.at(-1) ?? a;
        let next = gate.side(across * spread);
        if (!freeLane(world, prev, next, routeMode, u.d.size)) {
          if (!path.length) {
            const enter = world.path(a, next, routeMode, u.d.size);
            if (!enter || enter.length > 10) break;
            path.push(...enter.slice(0, -1));
          } else {
            next = gate.side(0);
            if (!world.can(world.cell(prev), world.cell(next), routeMode))
              break;
          }
        }
        // On the inside of a bend the same advance costs fewer metres.
        const scale =
          left === undefined
            ? 1
            : (left - remaining) / Math.max(1, dist(prev, next));
        path.push({ ...next, marchScale: scale });
        left = remaining;
      }
    }
    const prev = path.at(-1) ?? a;
    let last =
      ground(u) &&
      dist(prev, end) < 60 &&
      freeLane(world, prev, end, routeMode, u.d.size)
        ? [end]
        : world.path(prev, end, routeMode, u.d.size);
    if (!last || (path.length && last.length > 14)) {
      path.length = 0;
      left = undefined;
      last =
        world.path(a, end, routeMode, u.d.size) ??
        world.path(a, point, mode, u.d.size);
    }
    if (!last) continue;
    if (left !== undefined) {
      const length = last.reduce(
        (sum, p, i) => sum + dist(i ? last[i - 1] : prev, p),
        0,
      );
      const scale = left / Math.max(1, length);
      path.push(...last.map(({ x, z }) => ({ x, z, marchScale: scale })));
    } else path.push(...last);
    taken.push(path.at(-1)!);
    routes.set(u, path);
  }
  return routes;
}
function freeLane(
  world: World,
  from: Point,
  to: Point,
  mode: string,
  r: number,
) {
  let prev = world.cell(from);
  const n = Math.max(1, Math.ceil(dist(from, to) / 2));
  for (let k = 1; k <= n; k++) {
    const p = {
      x: from.x + ((to.x - from.x) * k) / n,
      z: from.z + ((to.z - from.z) * k) / n,
    };
    if (!world.fits(p, mode, r) || !world.can(prev, world.cell(p), mode))
      return false;
    prev = world.cell(p);
  }
  return true;
}

function remaining(u: Unit) {
  let length = 0,
    last: Point = u;
  for (const p of u.path) {
    length += dist(last, p) * (p.marchScale ?? 1);
    last = p;
  }
  return length;
}

// Slow the front when routes diverge or a squad has to dismount. No waiting
// on destroyed members, completed moves or units given new individual orders.
export function setMarchPace(units: Unit[], speed: (u: Unit) => number) {
  const groups = new Map<number, Unit[]>();
  for (const u of units) {
    u.pace = undefined;
    if (!u.march) continue;
    if (!u.hp || !u.path.length) {
      u.march = undefined;
      continue;
    }
    const group = groups.get(u.march) ?? [];
    group.push(u);
    groups.set(u.march, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) {
      group[0].march = undefined;
      continue;
    }
    const slowest = Math.min(...group.map(speed));
    const left = group.map(remaining);
    const longest = Math.max(...left);
    for (const [i, u] of group.entries()) {
      const gap = longest - left[i];
      // Keep correcting through the approach. A small crawl prevents
      // permanent waits when members must pass one another to get in line.
      if (longest > 6) u.pace = slowest * clamp(1 - gap / 10, 0.08, 1);
    }
  }
}
