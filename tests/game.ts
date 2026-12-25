import "./finale.ts";
import { Deployment, areaCenter } from "../src/deployment.ts";
import {
  encodeBattle,
  restoreBattle,
  type BattleView,
} from "../src/autosave.ts";
import { report as sortieReport } from "../src/operation.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { crossings, streets, traceStreets } from "../src/pavement.ts";
import { footpathCurve, footpathField } from "../src/roadbed.ts";
import { Game, score, rating, maxRange, shotAccuracy } from "../src/game.ts";
import {
  World,
  step,
  campaign,
  cost,
  validRoster,
  validate,
  cell,
  center,
  dist,
  units,
  weapons,
  accuracyAt,
  transport,
} from "../src/world.ts";
import { trials, routes } from "./fixtures/battles.ts";
// Isolated fixtures retain specific matchups without changing campaign restrictions.
const stages = trials.map((stage, i) => ({
  ...stage,
  available: units.map((_, k) => k),
  budget: 1300,
  cpu: 1300,
  fixed: [
    [1, 0, 0, 2],
    [1, 0, 2, 1, 0, 1],
    [1, 1, 5, 6],
  ][i],
  random: [],
  preset: [
    [1, 1, 0, 2, 2],
    [1, 1, 1, 0, 0, 5],
    [0, 1, 1, 2, 3, 5, 6],
  ][i],
}));
function encounter(stage, list) {
  return new Game({ ...stage, preset: list }, list);
}
const s = stages[0],
  fresh = () => encounter(s, s.preset);
function seededRoll(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
test("invalid data and formations", () => {
  for (const bad of [
    { time: 0 },
    { budget: -1 },
    { available: [42] },
    { zones: [[0, 1, 2, 3]] },
  ])
    assert.throws(() => validate({ ...s, ...bad }));
  for (const list of [[], [5], [1, 1, 1, 1, 1]])
    assert.throws(() => new Game(trials[0], list));
});
test("spawn areas, terrain, no overlap", () => {
  for (const stage of stages) {
    const g = encounter(stage, stage.preset);
    assert.equal(
      g.visible.length,
      stage.preset.length + Number(stage.mission === "escort"),
    );
    for (const u of g.all) {
      const [x, X, z, Z] = stage.zones[u.side],
        t = g.world.tiles[cell(u)];
      assert.ok(t.x >= x && t.x <= X && t.z >= z && t.z <= Z);
      assert.ok(g.world.pass(cell(u), u.d.mode));
    }
    assert.equal(new Set(g.all.map(cell)).size, g.all.length);
  }
});
test("each force starts together on one bank, including mixed fleets", () => {
  for (const stage of trials) {
    const lists = [stage.preset];
    for (const type of stage.available) {
      const additions = Array(
        Math.floor((stage.budget - cost(stage.preset)) / units[type].cost),
      ).fill(type);
      lists.push(
        [...stage.preset, ...additions],
        [...additions, ...stage.preset],
      );
    }
    for (const list of lists) {
      const g = new Game(
        { ...stage, cpu: stage.budget, fixed: list, random: [] },
        list,
      );
      for (const side of [0, 1]) {
        const team = g.team(side);
        const banks = new Set<number>();
        for (const u of team) {
          const tile = g.world.tiles[cell(u)];
          assert.equal(tile.water, u.d.mode === "boat");
          if (!tile.water) banks.add(Math.sign(tile.x - g.world.river(tile.z)));
          for (const other of team)
            if (other !== u) {
              assert.ok(dist(u, other) >= u.d.size + other.d.size);
              assert.ok(
                dist(u, other) <=
                  (list === stage.preset ? 72 : 5 * 16 * Math.SQRT2),
              );
            }
        }
        assert.ok(banks.size <= 1);
      }
    }
  }
});
test("ground must cross bridge, drones fly across the river", () => {
  const w = new World(0),
    a = center(32 * 64 + 10),
    b = center(32 * 64 + 50),
    water = center(32 * 64 + 27);
  assert.equal(w.path(a, water, "track"), null);
  assert.ok(w.path(a, b, "track")?.some((p) => w.tiles[cell(p)].bridge));
  assert.equal(w.path(a, water, "armor"), null);
  assert.ok(w.path(a, water, "air"));
  assert.equal(w.path(water, a, "boat"), null);
});
test("stop cancels selected marchers and queued moves without pausing the rest", () => {
  const g = new Game(trials[0], trials[0].preset);
  g.nextCPU = g.nextScan = Infinity;
  const team = g.team(0);
  const [foot, other, scout, armor] = team;
  const [a, b] = g.mission.zones;
  g.move(team, a);
  g.move(team, b, true);
  for (let i = 0; i < 120; i++) g.tick(1 / 60);
  assert.ok(foot.mounted && foot.march && scout.march && scout.v > 0);
  const before = team.map(({ x, z }) => ({ x, z }));
  g.paused = true;
  g.stop(new Set([foot, scout]));
  for (const u of [foot, scout]) {
    assert.deepEqual(u.goal, { x: u.x, z: u.z });
    assert.ok(!u.path.length && !u.moving && !u.v && !u.march && !u.pace);
  }
  assert.ok(g.paused && !foot.mounted);
  g.paused = false;
  for (let i = 0; i < 120; i++) g.tick(1 / 60);
  assert.equal(dist(foot, before[0]), 0);
  assert.equal(dist(scout, before[2]), 0);
  assert.ok(dist(other, before[1]) > 1 && dist(armor, before[3]) > 1);
  g.move([scout], a);
  for (let i = 0; i < 120; i++) g.tick(1 / 60);
  assert.ok(dist(scout, before[2]) > 1);
});

test("stop aborts a strike and clears priority without disabling automatic fire", () => {
  const g = encounter({ ...stages[2], fixed: [1], random: [] }, [1, 8]);
  const [tank, drone, enemy] = g.all;
  g.nextScan = g.nextCPU = Infinity;
  Object.assign(tank, { x: 300, z: 220, seen: true });
  Object.assign(enemy, { x: 400, z: 220, seen: true });
  Object.assign(drone, { x: 380, z: 220, yaw: Math.PI / 2 });
  tank.y = g.alt(tank);
  enemy.y = g.alt(enemy);
  g.order([tank, drone], enemy);
  g.drive(drone, 1 / 60);
  assert.ok(drone.path.length && drone.moving && tank.target === enemy);
  const position = { x: drone.x, z: drone.z };
  g.stop([tank, drone]);
  g.tick(1 / 60);
  assert.ok(!tank.target && !drone.target && drone.hp);
  assert.equal(dist(drone, position), 0);
  assert.ok(g.shots.some((s) => s.from === tank));
});

test("pause freezes simulation but accepts movement, waypoints and targets", () => {
  const g = fresh(),
    [a, b] = g.team(0),
    enemy = g.team(1)[0];
  const start = { x: a.x, z: a.z };
  g.paused = true;
  const via = center(51 * 64 + 22),
    end = center(43 * 64 + 18);
  g.move([a], via);
  g.move([a], end, true);
  assert.ok(a.path.some((p) => cell(p) === cell(via)));
  assert.deepEqual(a.goal, end);
  g.order([b], enemy);
  assert.equal(b.target, undefined);
  Object.assign(enemy, { x: b.x + 40, z: b.z, y: b.y });
  g.scan();
  g.order([b], enemy);
  assert.equal(b.target, enemy);
  const route = structuredClone(a.path);
  for (let n = 0; n < 300; n++) g.tick(1 / 60);
  assert.equal(g.elapsed, 0);
  assert.equal(dist(a, start), 0);
  assert.deepEqual(a.path, route);
  assert.equal(g.shots.length, 0);
  assert.ok(g.team(1).every((u) => !u.path.length));
  g.paused = false;
  for (let n = 0; n < 30; n++) g.tick(1 / 60);
  assert.ok(g.elapsed > 0 && dist(a, start) > 0);
  assert.ok(b.cool.some((c) => c > 0));
});
test("base speeds keep the fast scout drone distinct from the helicopter", () => {
  assert.deepEqual(
    units.map((d) => d.speed),
    [14.4, 7.65, 11.7, 19.8, 13.5, 6.75, 16.2, 6, 25, 10, 11],
  );
});
test("shared sight and loss of contact", () => {
  const g = fresh(),
    u = g.team(1)[0],
    a = g.team(0)[0];
  g.scan();
  assert.ok(!u.seen);
  const { x, z } = u;
  u.x = a.x + 10;
  u.z = a.z;
  g.scan();
  assert.ok(u.seen);
  g.order([a], u);
  assert.equal(a.target, u);
  Object.assign(u, { x, z });
  g.scan();
  assert.ok(!u.seen);
  assert.equal(a.target, undefined);
});
test("score, thresholds and unrounded timeout", () => {
  const g = encounter({ ...s, mission: "classic" }, [1]);
  const u = g.team(0)[0];
  u.hp = u.d.hp * 0.6;
  assert.equal(score([u]), 150);
  assert.deepEqual([0.49, 0.5, 0.8].map(rating), [1, 2, 3]);
  g.team(1).forEach((v, i) => (v.hp = i ? 0 : u.hp - 0.01));
  g.elapsed = s.time - 1 / 60;
  g.tick(1 / 60);
  assert.equal(g.result, "勝利");
});
test("elimination and simultaneous loss", () => {
  for (const [side, result] of [
    [0, "敗北"],
    [1, "勝利"],
    [2, "引き分け"],
  ] as const) {
    const g = fresh();
    for (const u of g.all) if (u.side === side || side === 2) u.hp = 0;
    g.tick(1 / 60);
    assert.equal(g.result, result);
  }
});
test("complete CPU games without rendering", () => {
  for (const stage of stages) {
    const g = encounter(stage, stage.preset);
    for (let i = 0; i < stage.time * 60 + 1 && !g.result; i++) g.tick(1 / 60);
    assert.ok(g.result);
    assert.ok(g.elapsed > 1);
  }
});
test("40 units, 10 seconds of simulation without a renderer", () => {
  const list = Array(20).fill(0);
  const g = encounter({ ...s, cpu: 2000, budget: 2000, fixed: list }, list);
  assert.equal(g.all.length, 40);
  for (let n = 0; n < 600; n++) g.tick(1 / 60);
  assert.ok(g.all.every((u) => Number.isFinite(u.x + u.z + u.y)));
});
test("estuary CPU ground vehicles can reach the main bridge", () => {
  const stage = stages[1];
  const g = encounter(
    { ...stage, fixed: [0, 1, 1, 5], random: [] },
    stage.preset,
  );
  for (const u of g.team(1)) {
    assert.ok(g.world.path(u, center(32 * 64 + 32), u.d.mode, u.d.size));
  }
  g.tick(1 / 60);
  assert.ok(g.team(1).every((u) => u.path.length > 0));
});
test("artillery waits through deployment and stowing", () => {
  const g = encounter(stages[1], [5]),
    u = g.team(0)[0];
  for (let i = 0; i < 182; i++) g.drive(u, 1 / 60);
  assert.equal(u.deploy, 1);
  const p = { x: u.x, z: u.z };
  g.move([u], center(56 * 64 + 10));
  assert.ok(u.path.length);
  for (let i = 0; i < 172; i++) g.drive(u, 1 / 60);
  assert.equal(u.x, p.x);
  assert.equal(u.z, p.z);
  for (let i = 0; i < 40; i++) g.drive(u, 1 / 60);
  assert.ok(u.v > 0);
});
test("both aircraft stop at a waypoint and hover at distinct heights", () => {
  const g = encounter({ ...stages[2], fixed: [1], random: [] }, [3, 6]);
  const [drone, heli] = g.team(0);
  g.nextCPU = Infinity;
  const goal = { x: 500, z: 800 };
  for (const u of [drone, heli]) g.move([u], goal);
  for (let i = 0; i < 10 * 60; i++) g.tick(1 / 60);
  for (const u of [drone, heli]) {
    assert.equal(u.v, 0);
    assert.equal(dist(u, goal), 0);
    assert.equal(u.seen, false);
  }
  assert.ok(drone.y > heli.y + 20);
  assert.ok(heli.y > g.world.height(heli));
});
test("the mixed formation shelters the drone, individual orders remain precise", () => {
  const g = encounter(stages[2], stages[2].preset);
  const drone = g.team(0).find((u) => u.type === 3)!;
  const hq = g.mission.zones[0];
  g.move(g.team(0), hq);
  assert.ok(dist(drone, drone.goal) < dist(drone, hq) - 40);
  assert.ok(dist(drone.goal, hq) < 80);
  g.move([drone], hq);
  assert.equal(dist(drone.goal, hq), 0);
});
function airSupport(enemy: number[]) {
  const g = encounter({ ...stages[2], fixed: enemy, random: [] }, [3, 6]);
  g.roll = () => 0;
  g.nextCPU = Infinity;
  const [drone, heli, tank, other] = g.all;
  const place = (u: typeof drone, x: number, z = 152) => {
    Object.assign(u, { x, z });
    u.y = g.alt(u);
  };
  place(heli, 300);
  place(drone, 304);
  place(tank, 510);
  return { g, drone, heli, tank, other, place };
}
test("long-range weapons need shared sight and stop at the target-specific limit", () => {
  // Flat, open terrain separates the effect of spotting from elevation and cover.
  for (const [type, enemy, sight, range, chance] of [
    [1, 1, 165, 300, 56],
    [1, 2, 165, 278, 43],
    [2, 7, 175, 213, 56],
    [6, 1, 170, 340, 69],
    [9, 6, 245, 375, 54],
    [5, 1, 140, 460, 52],
  ]) {
    const g = encounter({ ...stages[2], fixed: [enemy] }, [type, 0]);
    const [unit, scout, target] = g.all;
    const id = unit.d.guns[0];
    g.world.height = () => 5;
    for (const tile of g.world.tiles) tile.forest = 0;
    for (const u of g.all) {
      Object.assign(u, { x: 300, z: 324 });
      u.y = g.alt(u);
    }
    unit.deploy = 1;
    target.x += range;
    scout.x = target.x - 226;
    scout.z += 16;
    assert.equal(unit.d.sight, sight);
    g.scan();
    assert.equal(g.blockedBy(unit, target, id), "敵未発見");
    scout.x += 20;
    g.scan();
    assert.equal(g.blockedBy(unit, target, id), "");
    assert.equal(shotAccuracy(unit, id, target)?.chance, chance);
    g.fire(unit, 1 / 60);
    assert.equal(g.shots[0].weapon, id);
    target.x += 0.1;
    assert.equal(g.blockedBy(unit, target, id), "射程外");
  }
});
test("drone spots a distant tank for the helicopter and withdrawing it stops fire", () => {
  const { g, drone, heli, tank, place } = airSupport([1]);
  g.scan();
  assert.ok(tank.seen && dist(heli, tank) > heli.d.sight);
  assert.equal(drone.d.guns.length, 0);
  g.tick(1 / 60);
  assert.equal(g.shots.length, 1);
  assert.ok(g.shots[0].missile && g.shots[0].from === heli);
  for (let i = 0; i < 60; i++) g.tick(1 / 60);
  assert.equal(tank.hp, tank.d.hp - (62 - tank.d.armor));
  place(drone, 100);
  for (let i = 0; i < 180; i++) g.tick(1 / 60);
  assert.ok(!tank.seen);
  assert.equal(heli.cool[0], 0);
  assert.equal(g.shots.length, 0);
});
test("CPU drone holds while spotting for a helicopter and advances after losing support", () => {
  const g = encounter({ ...stages[2], fixed: [3, 6], random: [] }, [1]);
  const [tank, drone, heli] = g.all;
  for (const [u, x] of [
    [drone, 304],
    [heli, 300],
    [tank, 510],
  ] as const) {
    Object.assign(u, { x, z: 152 });
    u.y = g.alt(u);
  }
  g.move([drone, heli], g.mission.zones[0]);
  g.scan();
  g.cpu();
  assert.ok(tank.seen && dist(heli, tank) > heli.d.sight);
  assert.equal(drone.path.length, 0);
  assert.equal(heli.path.length, 0);
  heli.hp = 0;
  g.cpu();
  assert.ok(drone.path.length);
});
test("the helicopter prioritises armour unless ordered to engage a different target", () => {
  const { g, heli, tank, other, place } = airSupport([1, 0]);
  place(other, 480, 160);
  g.scan();
  assert.ok(
    g.inRange(heli, other, heli.d.guns[0]) &&
      dist(heli, other) < dist(heli, tank),
  );
  g.fire(heli, 1 / 60);
  assert.equal(g.shots[0].dz, 0);
  g.order([heli], other);
  g.fire(heli, 3);
  assert.ok(g.shots[1].dz > 0);
});
test("missiles cannot target aircraft, while the helicopter cannon works at short range", () => {
  const { g, heli, other, place } = airSupport([1, 3]);
  place(other, 420);
  g.scan();
  const [main, secondary] = heli.d.guns;
  assert.ok(!g.inRange(heli, other, main));
  assert.ok(g.inRange(heli, other, secondary));
  place(other, 421);
  assert.ok(!g.inRange(heli, other, secondary));
});
test("a cliff conceals a low helicopter, and shared sight cannot bypass the blocked shot", () => {
  const { g, heli, drone, tank, place } = airSupport([1]);
  place(drone, 300, 120);
  place(heli, 300, 120);
  place(tank, 432, 120);
  g.scan();
  assert.ok(tank.seen && g.clear(drone, tank));
  assert.ok(!g.clear(heli, tank));
  assert.ok(!g.inRange(heli, tank, heli.d.guns[0]));
  for (let x = 300; x <= 432; x++) {
    const prev = heli.y;
    place(heli, x, 120);
    assert.ok(heli.y >= g.world.height(heli) + 8.99);
    assert.ok(Math.abs(heli.y - prev) < 4);
  }
});
test("aircraft alone cannot claim, contest or defend an objective", () => {
  for (const mission of ["control", "defend"] as const) {
    const g = encounter(
      { ...stages[2], mission, fixed: [3, 6, 1], random: [] },
      [3, 6],
    );
    const z = g.mission.zones[0];
    for (const u of g.all.slice(0, 4)) Object.assign(u, { x: z.x, z: z.z });
    g.mission.tick(g, 20);
    assert.equal(z.contested, false);
    assert.equal(z.progress, 0);
    assert.equal(g.result, "");
    assert.equal(z.owner, mission === "control" ? -1 : 0);
    Object.assign(g.all[4], { x: z.x, z: z.z });
    g.mission.tick(g, 20);
    if (mission === "control") assert.equal(z.owner, 1);
    else assert.equal(g.result, "敗北");
  }
});
test("timeout with equal scores and no credit for unused budget", () => {
  const g = encounter({ ...s, mission: "classic", fixed: [1] }, [1]);
  g.elapsed = s.time - 1 / 60;
  g.tick(1 / 60);
  assert.equal(g.result, "引き分け");
});
test("unsighted positions do not influence CPU orders", () => {
  const a = fresh(),
    b = fresh();
  b.team(0).forEach((u) => {
    u.x = 35;
    u.z = 910;
  });
  for (const g of [a, b]) {
    g.scan();
    g.cpu();
  }
  assert.deepEqual(
    a.team(1).map((u) => u.path),
    b.team(1).map((u) => u.path),
  );
});
test("shared map supports altered budget, timing and formation", () => {
  const g = encounter(
    { ...s, budget: 100, preset: [0], time: 90, fixed: [0] },
    [0],
  );
  assert.equal(g.world.map, new World(s.map).map);
  assert.equal(g.initial, 100);
  assert.equal(g.team(1).length, 1);
});
test("GLB contains articulated detailed and distance models with material colours", async () => {
  const { readFileSync } = await import("node:fs");
  const { units } = await import("../src/world.ts");
  const bytes = readFileSync(new URL("../public/fleet.glb", import.meta.url));
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const doc = JSON.parse(
    bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString(),
  );
  const names = new Set(doc.nodes.map((n) => n.name));
  for (const u of units)
    for (const variant of ["", "LOD_"]) assert.ok(names.has(variant + u.model));
  for (const prefix of ["", "LOD_"]) {
    assert.ok(names.has(prefix + "Kestrel_MainRotor"));
    assert.ok(names.has(prefix + "Kestrel_TailRotor"));
  }
  assert.ok(names.has("Mesa_Lift"));
  assert.ok(names.has("Atlas_Crown"));
  assert.ok(names.has("Atlas_MachineGun"));
  assert.ok(names.has("LOD_Atlas_MachineGun"));
  assert.equal([...names].filter((n) => n.startsWith("Kite_Rotor")).length, 4);
  assert.ok(
    new Set(
      doc.materials.map((m) => m.pbrMetallicRoughness.baseColorFactor.join()),
    ).size >= 10,
  );
});

test("ground visibility merges living allies and respects cliffs and lost sight", async () => {
  const { GroundVisibility, resolution } = await import("../src/visibility.ts");
  const g = encounter(s, [0, 0]),
    fog = new GroundVisibility();
  const [a, b] = g.team(0);
  const place = (u, x, z) => {
    Object.assign(u, { x, z });
    u.y = g.alt(u);
  };
  const shade = (x, z) =>
    fog.shade[Math.floor(z / 8) * resolution + Math.floor(x / 8)];
  place(a, 204, 324);
  place(b, 204, 516);
  assert.ok(fog.update(g));
  assert.equal(shade(204, 516), 0);
  assert.equal(shade(204, 324), 0);
  assert.equal(shade(772, 980), 255);
  b.hp = 0;
  g.nextScan += 0.15;
  assert.ok(fog.update(g));
  assert.equal(shade(204, 516), 255);
  assert.equal(shade(204, 324), 0);
  place(a, 764, 980);
  g.nextScan += 0.15;
  fog.update(g);
  assert.equal(shade(204, 324), 255);
  assert.equal(shade(772, 980), 0);
  g.nextScan += 0.15;
  assert.equal(fog.update(g), false);
});

test("sliced visibility publishes whole snapshots and keeps up across scans", async () => {
  const { GroundVisibility } = await import("../src/visibility.ts");
  for (const mode of ["team", "sight", "fire"]) {
    const g = encounter(s, [1, 0]);
    const units = g.team(0);
    const selected = mode === "team" ? undefined : units;
    const sliced = new GroundVisibility();
    const exact = new GroundVisibility();
    const step = () => sliced.update(g, selected, mode === "sight", 0);
    const reference = () => exact.update(g, selected, mode === "sight");
    assert.ok(step());
    const original = sliced.shade.slice();
    Object.assign(units[0], { x: 700, z: 750, y: 65 });
    g.nextScan += 0.15;
    reference();
    assert.notDeepEqual(exact.shade, original);
    assert.equal(step(), false);
    units[0].x = 510;
    let complete = false;
    for (let i = 0; i < 400 && !complete; i++) {
      assert.deepEqual(sliced.shade, original);
      g.nextScan += 0.15;
      complete = step();
    }
    assert.ok(complete);
    assert.deepEqual(sliced.shade, exact.shade);
    assert.equal(step(), false);
    g.paused = true;
    units[0].z = 420;
    assert.ok(step());
    reference();
    assert.deepEqual(sliced.shade, exact.shade);
    assert.equal(step(), false);
  }
});

test("changing the range selection cancels work for the previous unit", async () => {
  const { GroundVisibility } = await import("../src/visibility.ts");
  const g = encounter(s, [1, 0]);
  const [a, b] = g.team(0);
  const mask = new GroundVisibility();
  assert.ok(mask.update(g, [a], false, 0));
  a.x += 50;
  g.nextScan += 0.15;
  assert.equal(mask.update(g, [a], false, 0), false);
  assert.ok(mask.update(g, [b], false, 0));
  const expected = new GroundVisibility();
  expected.update(g, [b]);
  assert.deepEqual(mask.shade, expected.shade);
  assert.equal(mask.update(g, [b], false, 0), false);
});

test("aircraft and boats first appear in stage three on either side", () => {
  for (const stage of trials.slice(0, 2)) {
    for (const id of [3, 4, 6, 8, 9, 10]) {
      assert.ok(
        ![
          ...stage.available,
          ...stage.preset,
          ...stage.fixed,
          ...stage.random,
        ].includes(id),
      );
      assert.throws(() => encounter(stage, [id]));
    }
  }
  assert.deepEqual(
    encounter(stages[2], [3, 4, 6])
      .team(0)
      .map((u) => u.type),
    [3, 4, 6],
  );
});
test("cliffs and thickets force detours and block low lines of sight", () => {
  const g = encounter(s, [0]),
    w = g.world,
    u = g.team(0)[0];
  for (const [x, z] of [
    [13, 27],
    [17, 30],
  ]) {
    const index = z * 64 + x;
    assert.ok(
      !w.pass(index, "wheel") &&
        !w.pass(index, "armor") &&
        w.pass(index, "air"),
    );
    const start = center(index - 2),
      end = center(index + 3);
    Object.assign(u, start, { y: 9 });
    assert.equal(g.clear(u, { ...end, y: 9 }), false);
    u.y = 80;
    assert.equal(g.clear(u, { ...end, y: 80 }), true);
  }
  const route = w.path(center(27 * 64 + 11), center(27 * 64 + 15), "track", 7);
  assert.ok(route?.some((p) => Math.abs(p.z - (27 * 16 + 8)) > 16));
  assert.ok(route.every((p) => w.pass(cell(p), "track")));
});
test("forest fringe permits ambush at short range and slows vehicles", () => {
  const g = encounter(s, [0]),
    u = g.team(0)[0],
    enemy = g.team(1)[0];
  const at = (x: number) => center(27 * 64 + x);
  Object.assign(u, at(16), {
    y: 9,
    yaw: Math.PI / 2,
    v: u.d.speed,
    path: [at(20)],
  });
  Object.assign(enemy, at(20), { y: 9 });
  assert.equal(g.world.tiles[cell(u)].forest, 1);
  g.scan();
  assert.ok(!enemy.seen);
  Object.assign(enemy, at(17));
  g.scan();
  assert.ok(enemy.seen);
  g.drive(u, 1 / 60);
  assert.equal(u.v, u.d.speed * 0.55);
});
test("campaign buildings leave through roads and footpaths clear", () => {
  for (const stage of campaign) {
    const g = new Game(stage, stage.preset);
    const w = g.world;
    const paved = streets(w).flat();
    const tracks = w.trails.flat();
    const paths = w.footpaths.flatMap(footpathCurve);
    const posts = new Set(g.mission.zones.flatMap((z) => z.post ?? []));
    for (const k of w.stations) {
      const t = w.tiles[k];
      const label = `${stage.name} (${t.x}, ${t.z})`;
      assert.ok(!t.water && !t.road && !t.bridge && !t.cliff, label);
      assert.ok(!w.pass(k, "wheel") && !w.pass(k, "foot"), label);
      // Measure to the edge of each reserved square, including at bends.
      // The short driveways that end at the doors are not through roads.
      const p = w.center(k);
      const gap = (x: number, z: number) =>
        Math.hypot(
          Math.max(0, Math.abs(p.x - x) - step / 2),
          Math.max(0, Math.abs(p.z - z) - step / 2),
        );
      assert.ok(
        paved.every(([x, z]) => gap(x, z) >= 7),
        label + " road",
      );
      const margin = posts.has(k) ? 5 : 3.5;
      assert.ok(
        tracks.every(
          ([x, z]) => gap((x + 0.5) * step, (z + 0.5) * step) >= margin,
        ),
        label + " track",
      );
      assert.ok(
        paths.every(({ x, z }) => gap(x, z) >= 2),
        label + " path",
      );
    }
  }
});
test("paved roads form one continuous surface through junctions and across bridge approaches", () => {
  let bridges = 0;
  for (const stage of campaign) {
    const w = new World(stage.map);
    const scale = Math.min(2, 2560 / Math.max(w.width, w.depth));
    const n = w.width * scale;
    const scratch = new Float32Array(n * w.depth * scale);
    const field = new Uint8Array(scratch.length * 4);
    const index = (x, z) =>
      4 * (Math.floor(z * scale) * n + Math.floor(x * scale));
    const offset = (x, z) => field[index(x, z) + 2] / 24;
    field.fill(255);
    const paths = traceStreets(w, field, scratch, n);
    for (const line of paths) {
      for (const [x, z] of line) {
        if (x < 0 || x >= w.width || z < 0 || z >= w.depth) continue;
        assert.ok(
          w.tiles[w.cell({ x, z })].road,
          stage.name + " painting outside the road corridor",
        );
      }
    }
    // Flood-fill the rendered pavement, not the much wider navigation grid.
    const knots = [...w.map.paved, ...(w.map.branch ?? [])].filter(
      ([x, z]) => x >= 0 && x < w.grid && z >= 0 && z < w.rows,
    );
    const addresses = knots.map(([x, z]) =>
      index((x + 0.5) * step, (z + 0.5) * step),
    );
    const queue = [addresses[0]];
    scratch.fill(0);
    scratch[queue[0] / 4] = 1;
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i];
      for (const q of [p - 4, p + 4, p - 4 * n, p + 4 * n]) {
        if (
          field[q + 2] < 4.8 * 24 &&
          !scratch[q / 4] &&
          Math.abs((p % (n * 4)) - (q % (n * 4))) <= 4
        ) {
          scratch[q / 4] = 1;
          queue.push(q);
        }
      }
    }
    for (const [i, p] of addresses.entries()) {
      assert.ok(
        scratch[p / 4] && field[p + 2] < 3 * 24,
        stage.name + " disconnected at " + knots[i],
      );
    }
    for (const { vertical, start, end, axis } of crossings(w)) {
      bridges++;
      for (let s = start - 2; s <= end + 2; s += 0.5) {
        const off = (d) =>
          vertical ? offset(axis + d, s) : offset(s, axis + d);
        assert.ok(off(0) < 0.65, stage.name + " deck centre at " + s);
        for (const d of [-4.5, 4.5])
          assert.ok(off(d) < 5.1, stage.name + " narrow deck at " + s);
      }
    }
    if (w.map.id === 5) {
      // The farm crossroads used to have a gravel strip on the through
      // road, two overlapping centre lines and four square corners.
      assert.equal(field[index(520, 520) + 3], 255);
      assert.ok(offset(526, 525) < 5.1);
      assert.ok(offset(535, 535) > 6);
    }
  }
  assert.equal(bridges, 10);
});

test("trail branches are reachable and shift orders retain the chosen route", () => {
  for (const stage of stages) {
    const g = encounter(stage, [0]),
      w = g.world;
    for (const [id, path] of w.trails.entries()) {
      for (const [x, z] of w.map.trails[id])
        assert.ok(path.some(([a, b]) => a === x && b === z));

      for (let i = 1; i < path.length; i++) {
        const [a, b] = path[i - 1],
          [x, z] = path[i];
        for (let k = 0; k <= 4; k++) {
          const index =
            Math.round(a + ((x - a) * k) / 4) +
            64 * Math.round(b + ((z - b) * k) / 4);
          assert.ok(w.mainRegion("wheel").has(index));
          assert.ok(w.tiles[index].trail || w.tiles[index].road);
        }
      }
    }
  }
  const g = encounter(s, [0]),
    u = g.team(0)[0];
  const via = center(31 * 64 + 9),
    end = center(22 * 64 + 26);
  g.move([u], via);
  assert.deepEqual(u.goal, via);
  g.move([u], end, true);
  assert.ok(u.path.some((p) => cell(p) === cell(via)));
  assert.deepEqual(u.goal, end);
  for (let i = 0; i < 6000 && u.path.length; i++) {
    g.drive(u, 1 / 60);
    assert.ok(g.world.pass(cell(u), u.d.mode));
  }
  assert.ok(dist(u, end) < 1);
});
test("ranged weapons have distinct, finite bursts synced to the tracer count", async () => {
  const { renderWeaponSound } = await import("../src/weapon-audio.ts");
  const { profiles, burstInterval } = await import("../src/weapon-effects.ts");
  const signatures = new Set<string>();
  for (const { effect } of weapons) {
    const samples = renderWeaponSound(effect);
    if (effect === "contact") {
      assert.equal(samples, undefined);
      continue;
    }
    assert.ok(samples);
    assert.ok(samples.every((v) => Number.isFinite(v) && Math.abs(v) <= 1));
    assert.equal(samples[0], 0);
    assert.ok(Math.abs(samples.at(-1)!) < 0.001);
    signatures.add(samples.slice(1, 10).join(","));
    const gap = Math.round(burstInterval(effect) * 24000);
    for (let i = 0; i < profiles[effect].count; i++) {
      const start = i * gap;
      const peak = (at: number) =>
        Math.max(...samples.slice(at, at + 240).map(Math.abs));
      assert.ok(peak(start) > 0.15, effect);
      if (i) assert.ok(peak(start) > peak(start - 240), effect);
    }
  }
  assert.equal(signatures.size, weapons.length - 1);
});
test("each ranged weapon has a visual profile; a tracer burst still resolves once", async () => {
  const { profiles } = await import("../src/weapon-effects.ts");
  for (const weapon of weapons)
    if (weapon.effect !== "contact")
      assert.ok(profiles[weapon.effect], weapon.name);

  const g = encounter({ ...stages[2], fixed: [7] }, [0]);
  const [scout, squad] = g.all;
  Object.assign(scout, { x: 300, z: 520, y: 100 });
  Object.assign(squad, { x: 400, z: 520, y: 100, seen: true });
  g.nextScan = g.nextCPU = Infinity;
  squad.cool.fill(Infinity);
  const launches: string[] = [];
  g.event = (name, _, effect) => {
    if (name === "発射" && effect) launches.push(effect);
  };
  let rolls = 0;
  g.roll = () => {
    rolls++;
    return 0;
  };
  g.tick(1 / 60);
  assert.equal(g.shots.length, 1);
  const shot = g.shots[0];
  assert.equal(profiles[weapons[shot.weapon].effect].count, 4);
  assert.deepEqual(launches, ["lightMG"]);
  const remaining = shot.left;
  g.paused = true;
  g.tick(2);
  assert.equal(shot.left, remaining);
  g.paused = false;
  for (let i = 0; i < 25 && g.shots.length; i++) g.tick(1 / 60);
  assert.equal(rolls, 1);
  assert.equal(squad.hp, squad.d.hp - (14 - squad.d.armor));
  assert.equal(g.effects.length, 1);
  const impact = g.effects[0];
  assert.equal(impact.shot, shot);
  assert.ok(impact.hit && dist(impact, squad) === 0);
  g.fadeEffects(impact.duration);
  assert.equal(g.effects.length, 0);
});
test("enemy destruction removes the model immediately and leaves only a timed visible blast", () => {
  for (const seen of [true, false]) {
    const g = fresh(),
      u = g.team(1)[0];
    g.nextScan = g.nextCPU = 10;
    u.seen = seen;
    u.hp = 1;
    g.shots.push({
      from: g.team(0)[0],
      x: u.x + 1,
      z: u.z,
      y: u.y,
      dx: 0,
      dy: 0,
      dz: 0,
      weapon: g.team(0)[0].d.guns[0],
      launchY: g.team(0)[0].y,
      travelled: 0,
      duration: 1,
      left: 1,
    });
    g.tick(1 / 60);
    assert.equal(u.hp, 0);
    assert.equal(u.wreckUntil, undefined);
    assert.ok(!g.visible.includes(u));
    assert.equal(g.effects.length, Number(seen));
    if (seen) {
      const e = g.effects[0];
      assert.equal(e.blastSize, u.d.size);
      assert.deepEqual([e.x, e.y, e.z], [u.x, u.y, u.z]);
      const life = e.life;
      g.paused = true;
      g.tick(2);
      assert.equal(e.life, life);
      g.fadeEffects(life + 0.01);
      assert.equal(g.effects.length, 0);
    }
  }
});
test("each stage assigns its own mission", () => {
  assert.deepEqual(
    stages.map((stage) => encounter(stage, stage.preset).mission.kind),
    ["control", "escort", "defend"],
  );
});
test("elimination wins without capturing any zone, even at the time limit", () => {
  for (const elapsed of [0, s.time - 1 / 60]) {
    const g = fresh();
    g.mission.points = [0, 499];
    g.elapsed = elapsed;
    for (const u of g.team(1)) u.hp = 0;
    g.tick(1 / 60);
    assert.equal(g.result, "勝利");
    assert.equal(g.mission.reason, "敵軍全滅");
    assert.deepEqual(g.mission.points, [0, 499]);
    assert.ok(g.mission.zones.every((z) => z.owner === -1));
  }
});
test("valley attack wins while trailing on points when the final enemy falls", () => {
  const g = fresh();
  g.move(g.team(0), g.mission.zones[0]);
  for (let i = 0; i < s.time * 60 && !g.result; i++) g.tick(1 / 60);
  assert.equal(g.result, "勝利");
  assert.equal(g.mission.reason, "敵軍全滅");
  assert.equal(g.team(1).length, 0);
  assert.ok(g.mission.points[0] < g.mission.points[1]);
});
test("all nine control points are reachable and AI pursues them", () => {
  for (const s of stages) {
    const g = encounter({ ...s, mission: "control" }, s.preset);
    assert.equal(g.mission.zones.length, 3);
    for (const z of g.mission.zones)
      assert.ok(g.world.mainRegion("wheel").has(cell(z)));
    for (let i = 0; i < 60 * 150; i++) g.tick(1 / 60);
    assert.ok(g.mission.points[1] > 0);
  }
});
test("capture freezes under contest, resumes, scores, and changes hands", () => {
  const g = encounter(s, s.preset),
    m = g.mission,
    z = m.zones[0],
    ally = g.team(0)[0],
    enemy = g.team(1)[0];
  const at = (u: typeof ally) => Object.assign(u, { x: z.x, z: z.z });
  at(ally);
  m.tick(g, 4);
  g.paused = true;
  g.tick(6);
  assert.equal(z.progress, 4);
  g.paused = false;
  at(enemy);
  m.tick(g, 10);
  assert.ok(z.contested);
  assert.equal(z.progress, 4);
  enemy.x += 100;
  m.tick(g, 4);
  assert.equal(z.owner, 0);
  m.tick(g, 2);
  assert.equal(m.points[0], 2);
  at(enemy);
  m.tick(g, 7);
  assert.equal(m.points[0], 2);
  ally.x += 100;
  m.tick(g, 8);
  assert.equal(z.owner, 1);
  m.points[1] = 499;
  m.tick(g, 1);
  assert.equal(g.result, "敗北");
});
test("control uses points at timeout, not surviving strength", () => {
  for (const [a, b, result] of [
    [1, 2, "敗北"],
    [2, 1, "勝利"],
    [1, 1, "引き分け"],
  ] as const) {
    const g = encounter({ ...s, mission: "control" }, s.preset);
    g.mission.points = [a, b];
    g.elapsed = s.time;
    g.mission.tick(g, 0);
    assert.equal(g.result, result);
  }
});
test("escort requires the transport itself, even after wiping out the enemy", () => {
  const g = encounter(stages[1], stages[1].preset),
    m = g.mission;
  for (const u of g.team(1)) u.hp = 0;
  const dest = m.zones[1];
  Object.assign(g.team(0)[0], { x: dest.x, z: dest.z });
  m.tick(g, 1);
  assert.equal(g.result, "");
  m.transport!.hp = 0;
  m.tick(g, 1);
  assert.equal(g.result, "敗北");
});
test("escort can secure the bridge and reach the goal via real movement orders", () => {
  const g = encounter(stages[1], stages[1].preset),
    m = g.mission,
    t = m.transport!;
  g.roll = seededRoll(17319);
  const escort = g.team(0).filter((u) => u !== t);
  assert.equal(t.d.guns.length, 0);
  assert.equal(score(g.team(0)), g.initial);
  g.move(escort, m.zones[0]);
  g.move(escort, m.zones[1], true);
  for (let i = 0; i < 360 * 60 && !g.result; i++) {
    if (i === 130 * 60) g.move([t], m.zones[1]);
    g.tick(1 / 60);
  }
  assert.equal(g.result, "勝利");
  assert.ok(m.bonus(g));
});
test("defense requires uninterrupted enemy occupation and ends after five minutes", () => {
  for (const hold of [true, false]) {
    const g = encounter(stages[2], stages[2].preset),
      m = g.mission,
      z = m.zones[0];
    assert.equal(g.stage.time, 300);
    const a = g.team(0)[0],
      b = g.team(1)[0];
    Object.assign(b, { x: z.x, z: z.z });
    m.tick(g, 19);
    assert.equal(g.result, "");
    Object.assign(a, { x: z.x, z: z.z });
    m.tick(g, 1);
    assert.equal(z.progress, 0);
    if (hold) g.elapsed = 300;
    else a.x += 100;
    m.tick(g, 20);
    assert.equal(g.result, hold ? "勝利" : "敗北");
  }
});
test("valley control mission can be won with split orders", () => {
  const bonuses = new Set<boolean>();
  for (const seed of [1, 2, 3, 4]) {
    const g = encounter(s, s.preset);
    g.roll = seededRoll(seed);
    g.team(0).forEach((u, i) => g.move([u], g.mission.zones[i % 3]));
    for (let i = 0; i < 60 * s.time && !g.result; i++) g.tick(1 / 60);
    assert.equal(g.result, "勝利");
    const bonus = g.mission.bonus(g);
    assert.equal(bonus, g.team(0).length >= 3);
    bonuses.add(bonus);
  }
  assert.equal(bonuses.size, 2);
});
test("stations keep roads and capture centres open, redirect orders and block ground vehicles", () => {
  for (const s of stages) {
    const g = encounter({ ...s, mission: "control" }, s.preset),
      w = g.world,
      u = g.team(0).find((t) => t.d.mode === "wheel")!;
    assert.equal(w.stations.size, 6);
    for (const z of g.mission.zones) {
      assert.ok(!w.stations.has(cell(z)));
      for (const i of z.post!) {
        assert.ok(dist(z, center(i)) < 56);
        assert.ok(!w.tiles[i].road && !w.tiles[i].cliff);
        assert.ok(
          !w.pass(i, "wheel") && !w.pass(i, "armor") && !w.pass(i, "boat"),
        );
        assert.ok(w.pass(i, "air"));
        g.move([u], center(i));
        assert.ok(dist(u.goal, z) < 1);
        assert.ok(u.path.every((p) => !w.stations.has(cell(p))));
      }
    }
    for (const path of w.trails)
      for (const [x, z] of path)
        assert.ok(
          w.mainRegion("wheel").has(Math.round(x) + 64 * Math.round(z)),
        );
    assert.equal(
      encounter({ ...s, mission: "classic" }, s.preset).world.stations.size,
      0,
    );
  }
});
test("attack coverage uses selected weapons, terrain and deployment while paused", async () => {
  const { GroundVisibility, resolution } = await import("../src/visibility.ts");
  const g = encounter(stages[1], [1, 5]);
  g.paused = true;
  const [tank, gun, truck] = g.team(0);
  const mask = new GroundVisibility();
  const place = (u, x, z) => {
    Object.assign(u, { x, z });
    u.y = g.alt(u);
  };
  place(tank, 204, 324);
  place(gun, 764, 980);
  const covered = (x, z) =>
    mask.shade[Math.floor(z / 8) * resolution + Math.floor(x / 8)] === 0;
  mask.update(g, [truck]);
  assert.ok(mask.shade.every((n) => n === 255));
  mask.update(g, [gun]);
  assert.ok(!covered(gun.x, gun.z));
  gun.deploy = 1;
  mask.update(g, [gun]);
  assert.ok(covered(gun.x, gun.z));
  mask.update(g, [tank, gun]);
  assert.ok(covered(tank.x, tank.z) && covered(gun.x, gun.z));
  gun.hp = 0;
  mask.update(g, [tank, gun]);
  assert.ok(!covered(gun.x, gun.z));
  let blocked = 0,
    open = 0;
  for (let x = 4; x < 440; x += 8)
    for (let z = 132; z < 548; z += 8) {
      const p = { x, z, y: g.world.height({ x, z }) + 4 };
      const clear = g.clear(tank, p);
      const dh = Math.min(30, Math.max(-30, tank.y - p.y));
      const limit =
        300 *
        (dh >= 0
          ? 1 + dh / 300
          : dh >= -15
            ? 1 + dh / 500
            : 0.97 + (dh + 15) / 750);
      if (dist(tank, p) <= limit) clear ? open++ : blocked++;
      assert.equal(covered(x, z), dist(tank, p) <= limit && clear);
    }
  assert.ok(blocked > 0 && open > 0);
  mask.update(g, []);
  assert.ok(mask.shade.every((n) => n === 255));
});
test("accuracy uses the weapon, target affinity and fraction of effective range", () => {
  const [cannon, mg] = units[1].guns;
  assert.deepEqual(accuracyAt(cannon, "track", 100), {
    base: 94,
    affinity: 4,
    penalty: 14,
    shooterPenalty: 0,
    targetPenalty: 0,
    chance: 84,
  });
  assert.equal(accuracyAt(cannon, "track", 300)?.chance, 56);
  assert.equal(accuracyAt(mg, "heli", 100)?.chance, 47);
  assert.ok(
    accuracyAt(mg, "air", 100)!.chance > accuracyAt(mg, "heli", 100)!.chance,
  );
  assert.ok(
    accuracyAt(units[4].guns[1], "heli", 100)!.chance >
      accuracyAt(mg, "heli", 100)!.chance,
  );
  for (const [id, weapon] of weapons.entries()) {
    for (const { mode } of units) {
      const target = weapon.targets[mode];
      if (!target) {
        assert.equal(accuracyAt(id, mode, 0), undefined);
        continue;
      }
      const near = accuracyAt(id, mode, 0)!.chance;
      const mid = accuracyAt(id, mode, target.range / 2)!.chance;
      const far = accuracyAt(id, mode, target.range)!.chance;
      if (weapon.name === "突入")
        assert.deepEqual([near, mid, far], [100, 100, 100]);
      else assert.ok(100 >= near && near > mid && mid > far && far > 0);
      assert.equal(accuracyAt(id, mode, target.range + 0.01), undefined);
    }
  }
});
test("movement penalties depend on the mount and target, including stable helicopter missiles", () => {
  const both = { shooterMoving: true, targetMoving: true };
  for (const [id, weapon] of weapons.entries()) {
    for (const { mode } of units) {
      const profile = weapon.targets[mode];
      if (!profile) {
        assert.equal(accuracyAt(id, mode, 0, both), undefined);
        continue;
      }
      const range = profile.range;
      const still = accuracyAt(id, mode, range)!;
      const moving = accuracyAt(id, mode, range, both)!;
      if (weapon.name === "突入") assert.equal(moving.chance, 100);
      else assert.ok(moving.chance > 0 && moving.chance < still.chance);
      assert.equal(
        moving.chance,
        still.chance - weapon.shooterPenalty - profile.targetPenalty,
      );
      assert.equal(accuracyAt(id, mode, range + 1, both), undefined);
    }
  }
  const [cannon, mg] = units[1].guns;
  assert.equal(accuracyAt(cannon, "armor", 100, both)!.targetPenalty, 15);
  assert.equal(accuracyAt(mg, "heli", 100, both)!.shooterPenalty, 8);
  assert.equal(
    accuracyAt(units[6].guns[0], "track", 100, both)!.shooterPenalty,
    0,
  );
  assert.equal(
    accuracyAt(units[6].guns[0], "track", 100, both)!.targetPenalty,
    3,
  );
});
test("both sides fire with the current tick's movement and recover accuracy when stopped", () => {
  for (const [self, enemy, chance, reverse] of [
    [false, false, 84, 84],
    [true, false, 68, 76],
    [false, true, 76, 68],
    [true, true, 60, 60],
  ] as const) {
    const g = encounter({ ...stages[2], fixed: [1], random: [] }, [1]);
    const [a, b] = g.all;
    g.nextCPU = g.nextScan = Infinity;
    for (const [u, x, move] of [
      [a, 300, self],
      [b, 400, enemy],
    ] as const) {
      Object.assign(u, {
        x,
        z: 220,
        seen: true,
        yaw: 0,
        path: move ? [{ x, z: 270 }] : [],
      });
      u.y = g.alt(u);
    }
    g.roll = () => 0.75;
    g.tick(1 / 60);
    assert.equal(shotAccuracy(a, a.d.guns[0], b)?.chance, chance);
    assert.equal(shotAccuracy(b, b.d.guns[0], a)?.chance, reverse);
    assert.deepEqual(
      g.shots.map((s) => s.missed),
      [chance <= 75, reverse <= 75],
    );
    g.paused = true;
    a.path = [];
    b.path = [];
    g.tick(1 / 60);
    assert.equal(shotAccuracy(a, a.d.guns[0], b)?.chance, chance);
    g.paused = false;
    g.tick(1 / 60);
    assert.equal(shotAccuracy(a, a.d.guns[0], b)?.chance, 84);
    assert.deepEqual(
      g.shots.map((s) => s.missed),
      [chance <= 75, reverse <= 75],
    );
  }
});
test("turning on the spot and deploying do not count as travel", () => {
  const g = encounter(stages[2], [1, 5]);
  const [tank, gun] = g.team(0);
  tank.yaw = 0;
  tank.path = [{ x: tank.x, z: tank.z - 30 }];
  g.drive(tank, 1 / 60);
  assert.ok(tank.v > 0 && !tank.moving);
  gun.moving = true;
  g.drive(gun, 1 / 60);
  assert.ok(gun.deploy > 0 && !gun.moving);
});
test("100 evenly spaced rolls reproduce the forecast and only hits subtract armour-adjusted damage", () => {
  const g = encounter({ ...stages[2], fixed: [1], random: [] }, [1]);
  const [tank, enemy] = g.all;
  g.nextScan = g.nextCPU = Infinity;
  Object.assign(tank, { x: 300, z: 520, y: 100 });
  Object.assign(enemy, { z: 520, y: 100, seen: true });
  enemy.cool.fill(Infinity);
  for (const range of [40, 100, 300]) {
    enemy.x = tank.x + range;
    const forecast = accuracyAt(tank.d.guns[0], "track", range)!;
    let hits = 0,
      rolls = 0;
    g.roll = () => (rolls++ + 0.5) / 100;
    for (let n = 0; n < 100; n++) {
      enemy.hp = enemy.d.hp;
      tank.cool.fill(0);
      g.fire(tank, 1 / 60);
      assert.equal(g.shots.length, 1);
      const missed = g.shots[0].missed;
      assert.equal(tank.cool[0], 2.4);
      for (let frame = 0; frame < 150 && g.shots.length; frame++)
        g.tick(1 / 60);
      assert.equal(enemy.d.hp - enemy.hp, missed ? 0 : 52);
      if (enemy.hp < enemy.d.hp) hits++;
    }
    assert.equal(rolls, 100);
    assert.equal(hits, forecast.chance);
  }
});
test("orders and previews consume no rolls, and each firing mount rolls once", () => {
  const g = encounter({ ...stages[2], fixed: [1, 0], random: [] }, [1]);
  const [tank, a, b] = g.all;
  Object.assign(tank, { x: 300, z: 520, y: 100 });
  Object.assign(a, { x: 400, z: 520, y: 100, seen: true });
  Object.assign(b, { x: 300, z: 420, y: 100, seen: true });
  const rolls = [0.87, 0];
  g.roll = () => rolls.shift()!;
  g.nextScan = g.nextCPU = Infinity;
  a.cool.fill(Infinity);
  b.cool.fill(Infinity);
  g.paused = true;
  g.order([tank], a);
  g.acquire(tank, tank.d.guns[0]);
  g.tick(1 / 60);
  assert.equal(rolls.length, 2);
  g.paused = false;
  g.tick(1 / 60);
  assert.deepEqual(
    g.shots.map((s) => s.missed),
    [true, false],
  );
  assert.equal(rolls.length, 0);
  for (let f = 0; f < 18; f++) g.tick(1 / 60);
  assert.equal(a.hp, a.d.hp);
  assert.equal(b.hp, b.d.hp - 8);
});
test("all 11 units use their assigned weapons across all 12 targets", () => {
  const slots = [
    [0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1],
    Array(12).fill(0),
    Array(12).fill(-1),
    [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
    [0, 0, 0, -1, 0, 0, -1, 0, -1, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0],
    [0, 0, 0, -1, 0, 0, -1, 0, -1, 0, 0, 0],
    [-1, -1, -1, 1, -1, -1, 0, -1, 1, -1, -1, -1],
    Array(12).fill(-1),
  ];
  for (const [i, matrix] of slots.entries()) {
    for (const [j, def] of [...units, transport].entries()) {
      const g = encounter({ ...stages[2], fixed: [1], random: [] }, [i]);
      g.roll = () => 0;
      g.nextCPU = g.nextScan = Infinity;
      g.alt = () => 100;
      const [u, t] = g.all;
      Object.assign(u, { x: 300, z: 520, y: 100, deploy: 1 });
      const key = u.d.name + " → " + def.name;
      Object.assign(t, {
        d: def,
        hp: def.hp,
        x: 350,
        z: 520,
        y: 100,
        seen: true,
        cool: def.guns.map(() => Infinity),
      });
      u.cool.fill(0);
      g.order([u], t);
      const slot = matrix[j];
      if (slot === -1) {
        assert.ok(
          u.d.guns.every((id) => !weapons[id].targets[def.mode]),
          key,
        );
        g.fire(u, 1 / 60);
        assert.equal(g.shots.length, 0, key);
        continue;
      }
      const id = u.d.guns[slot];
      const profile = weapons[id].targets[def.mode]!;
      assert.equal(maxRange(u), profile.range, key);
      t.x = u.x + profile.range + 0.01;
      g.fire(u, 1 / 60);
      assert.equal(g.shots.length, 0, key);
      t.x = u.x + profile.range;
      g.fire(u, 1 / 60);
      assert.deepEqual(
        g.shots.map((s) => s.weapon),
        [id],
        key,
      );
      u.cool.fill(Infinity);
      for (let frame = 0; frame < 150 && g.shots.length; frame++)
        g.tick(1 / 60);
      assert.equal(
        t.hp,
        Math.max(0, def.hp - Math.max(1, profile.power - def.armor)),
        key,
      );
      assert.equal(g.shots.length, 0, key);
    }
  }
});
test("tank cannon and heavy machine gun can engage separate targets and reload independently", () => {
  const g = encounter({ ...stages[2], fixed: [1, 0], random: [] }, [1]);
  const [u, tank, scout] = g.all;
  Object.assign(u, { x: 300, z: 520, y: 100 });
  Object.assign(tank, { x: 450, z: 520, y: 100, seen: true });
  Object.assign(scout, { x: 300, z: 420, y: 100, seen: true });
  g.order([u], tank);
  g.fire(u, 1 / 60);
  assert.deepEqual(
    g.shots.map((s) => s.weapon),
    u.d.guns,
  );
  assert.equal(u.aim, Math.PI / 2);
  assert.equal(u.secondaryAim, Math.PI);
  assert.deepEqual(u.cool, [2.4, 0.4]);
  g.fire(u, 0.4);
  assert.deepEqual(
    g.shots.map((s) => s.weapon),
    [...u.d.guns, u.d.guns[1]],
  );
  assert.equal(u.cool[0], 2);
  scout.hp = 0;
  g.fire(u, 0.4);
  assert.equal(g.shots.length, 3);
});
test("an intervening vehicle cannot take damage from an incompatible gun", () => {
  for (const blocker of [0, 2]) {
    const g = encounter({ ...stages[2], fixed: [1, blocker], random: [] }, [1]);
    g.roll = () => 0;
    g.nextCPU = g.nextScan = Infinity;
    const [u, t, b] = g.all;
    Object.assign(u, { x: 300, z: 520, y: 100 });
    Object.assign(t, { x: 480, z: 520, y: 100, seen: true });
    Object.assign(b, { x: 390, z: 520, y: 100, seen: false });
    g.order([u], t);
    for (let f = 0; f < 40; f++) g.tick(1 / 60);
    assert.equal(b.hp, b.d.hp - (blocker === 0 ? 0 : 48 - b.d.armor));
    assert.equal(t.hp, t.d.hp - (blocker === 0 ? 52 : 0));
  }
});
test("priority orders update the displayed range while paused and restore it on loss of sight", async () => {
  const { GroundVisibility, resolution } = await import("../src/visibility.ts");
  const g = encounter(stages[0], [1]);
  const u = g.team(0)[0],
    t = g.team(1)[0],
    mask = new GroundVisibility();
  Object.assign(u, { x: 204, z: 324, y: 80 });
  Object.assign(t, { x: 324, z: 324, y: 80, seen: true, d: units[6] });
  g.paused = true;
  assert.ok(mask.update(g, [u]));
  const previous = mask.shade.slice();
  g.order([u], t);
  assert.equal(maxRange(u), 125);
  assert.ok(mask.update(g, [u]));
  assert.notDeepEqual(mask.shade, previous);
  assert.equal(
    mask.shade[Math.floor(u.z / 8) * resolution + Math.floor(u.x / 8)],
    0,
  );
  t.seen = false;
  assert.equal(maxRange(u), 300);
  assert.ok(mask.update(g, [u]));
  assert.deepEqual(mask.shade, previous);
});
test("attack markers respect sight, weapon limits, air targets and line of fire", () => {
  const g = encounter(s, [1]),
    tank = g.team(0)[0],
    enemy = g.team(1)[0];
  const [main, secondary] = tank.d.guns;
  Object.assign(tank, { x: 200, z: 250, y: 80 });
  Object.assign(enemy, { x: 500, z: 250, y: 80, seen: false });
  assert.ok(!g.inRange(tank, enemy, main));
  enemy.seen = true;
  assert.ok(g.inRange(tank, enemy, main));
  assert.ok(!g.inRange(tank, enemy, secondary));
  enemy.x += 0.1;
  assert.ok(!g.inRange(tank, enemy, main));
  enemy.d = units[3];
  enemy.x = 360;
  assert.ok(!g.inRange(tank, enemy, main));
  assert.ok(g.inRange(tank, enemy, secondary));
  enemy.d = units[0];
  Object.assign(tank, center(27 * 64 + 11), { y: 9 });
  Object.assign(enemy, center(27 * 64 + 16), { y: 9 });
  assert.ok(
    !g.inRange(tank, enemy, main) && !g.inRange(tank, enemy, secondary),
  );
});
test("summit headquarters has a level, impassable site and an accessible gate", () => {
  const g = encounter(stages[2], stages[2].preset),
    w = g.world;
  const hq = g.mission.zones[0],
    scout = g.team(0)[0];
  assert.ok(hq.headquarters && hq.post?.length === 6);
  assert.equal(w.stations.size, 6);
  const elevation = w.surface(center(hq.post[0]));
  for (const i of hq.post) {
    assert.ok(dist(center(i), hq) < 56);
    const t = w.tiles[i];
    assert.ok(!t.water && !t.road && !t.trail && !t.cliff && !t.forest);
    assert.equal(w.surface(center(i)), elevation);
    for (const m of ["wheel", "track", "armor", "deploy", "boat"])
      assert.ok(!w.pass(i, m));
    assert.ok(w.pass(i, "air"));
    g.move([scout], center(i));
    assert.equal(dist(scout.goal, hq), 0);
  }
  assert.ok(w.mainRegion("wheel").has(cell(hq)));
  for (const start of [
    center(46 * 64 + 10),
    center(46 * 64 + 42),
    center(37 * 64 + 13),
    center(53 * 64 + 20),
  ]) {
    const route = w.path(start, hq, "wheel", 5);
    assert.ok(route?.length && route.every((p) => !w.stations.has(cell(p))));
  }
  for (let frame = 0; frame < 6000 && scout.path.length; frame++) {
    g.drive(scout, 1 / 60);
    assert.ok(!w.stations.has(cell(scout)));
  }
  assert.ok(dist(scout, hq) < 1);
});

test("boats decline dry points inside water tiles, including group and queued orders", () => {
  const g = encounter(stages[2], [0, 4, 4]),
    w = g.world;
  const [scout, boat, second] = g.team(0);
  const dry = { x: 534, z: 310 };
  assert.ok(w.tiles[cell(dry)].water);
  assert.ok(w.shore(dry.x / 16 - 0.5, dry.z / 16 - 0.5) > 0);
  assert.equal(w.path(boat, dry, "boat", boat.d.size), null);
  g.move([scout, boat, second], g.mission.zones[0]);
  assert.ok(scout.path.length && !boat.path.length && !second.path.length);
  const river = center(32 * 64 + 23);
  g.move([boat, second], river);
  for (const u of [boat, second]) {
    assert.ok(u.path.length);
    const before = u.path.slice();
    g.move([u], dry, true);
    g.move([u], center(46 * 64 + 10));
    assert.deepEqual(u.path, before);
  }
});

test("summit channel is connected and boats clear the banks along both bends and bridges", async () => {
  const { noise } = await import("../src/roadbed.ts");
  const g = encounter(stages[2], [4]),
    w = g.world,
    boat = g.team(0)[0];
  const channel = w.mainRegion("boat");
  assert.equal(channel.size, w.tiles.filter((t) => t.navigable).length);
  for (const i of channel) {
    assert.ok(w.boatFits(center(i)) && w.tiles[i].water);
    for (const d of [1, 64, 63, 65]) {
      if (!channel.has(i + d)) continue;
      const a = center(i),
        b = center(i + d);
      for (let j = 1; j < 16; j++) {
        const p = {
          x: a.x + ((b.x - a.x) * j) / 16,
          z: a.z + ((b.z - a.z) * j) / 16,
        };
        assert.ok(w.boatFits(p));
      }
    }
  }
  const north = center(2 * 64 + 34),
    south = center(60 * 64 + 40);
  g.move([boat], north);
  g.move([boat], south, true);
  const bridges = new Set<number>();
  let reachedNorth = false;
  for (let i = 0; i < 14000 && boat.path.length; i++) {
    g.drive(boat, 1 / 60);
    assert.ok(w.fits(boat, "boat", boat.d.size));
    if (dist(boat, north) < 1) reachedNorth = true;
    const t = w.tiles[cell(boat)];
    if (w.map.bridges.includes(t.z)) bridges.add(t.z);
    // Probe the hull against the detailed shoreline used by the terrain mask.
    for (const d of [-6, 0, 7]) {
      const x = boat.x + d * Math.sin(boat.yaw),
        z = boat.z + d * Math.cos(boat.yaw);
      const bank =
        16 * w.shore(x / 16 - 0.5, z / 16 - 0.5) +
        (noise(x / 12, z / 12) - 0.5) * 8 +
        (noise(x / 3, z / 3) - 0.5) * 3;
      assert.ok(bank < -3);
    }
  }
  assert.ok(reachedNorth && dist(boat, south) < 1);
  assert.deepEqual(bridges, new Set(w.map.bridges));
});

// A level line over the estuary bridge. Only the forward observer sees the tank.
function artilleryLane() {
  const g = encounter({ ...stages[1], fixed: [1], random: [] }, [5, 0]);
  g.roll = () => 0;
  g.nextCPU = Infinity;
  const [gun, observer] = g.team(0),
    target = g.team(1)[0];
  for (const [unit, x] of [
    [gun, 750],
    [observer, 640],
    [target, 450],
  ] as const) {
    Object.assign(unit, { x, z: 520 });
    unit.y = g.alt(unit);
  }
  observer.d = { ...observer.d, guns: [] };
  const shots: number[] = [];
  g.event = (msg, p) => {
    if (msg === "発射" && p === gun) shots.push(Math.round(g.elapsed * 60));
  };
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) g.tick(1 / 60);
  };
  return { g, gun, observer, target, shots, advance };
}
test("artillery fires after 3 seconds using shared sight, hits and repeats every 3.6s", () => {
  const { g, gun, target, advance, shots } = artilleryLane();
  assert.ok(dist(gun, target) > gun.d.sight);
  advance(179);
  assert.deepEqual(shots, []);
  assert.match(g.artilleryStatus(gun), /発射準備/);
  advance(1);
  assert.deepEqual(shots, [180]);
  assert.equal(g.artilleryStatus(gun), "次弾まで 3.6秒");
  assert.equal(g.shots[0].from, gun);
  assert.equal(gun.aim, -Math.PI / 2);
  advance(120);
  assert.equal(target.hp, target.d.hp - (72 - target.d.armor));
  advance(96);
  assert.deepEqual(shots, [180, 396]);
});
test("artillery reloads through travel and fires the instant redeployment completes", () => {
  const { g, gun, advance, shots } = artilleryLane();
  advance(180);
  g.move([gun], { x: 760, z: 520 });
  assert.equal(g.artilleryStatus(gun), "移動準備 3.0秒");
  advance(60);
  assert.equal(gun.x, 750);
  g.paused = true;
  const remaining = gun.cool[0];
  advance(300);
  assert.equal(gun.cool[0], remaining);
  g.paused = false;
  advance(160);
  assert.equal(g.artilleryStatus(gun), "移動中");
  assert.equal(gun.cool[0], 0);
  for (let i = 0; i < 300 && gun.path.length; i++) advance(1);
  assert.equal(gun.x, 760);
  advance(179);
  assert.deepEqual(shots, [180]);
  advance(1);
  assert.equal(gun.deploy, 1);
  assert.equal(shots[1], Math.round(g.elapsed * 60));
});
test("artillery respects detection, target class, range and fires over cliffs with shared sight", () => {
  const { g, gun, target, observer, advance, shots } = artilleryLane();
  observer.hp = 0;
  advance(185);
  assert.equal(g.artilleryStatus(gun), "敵未発見");
  target.seen = true;
  g.order([gun], target);
  for (const [mode, x, reason] of [
    ["air", 600, "対空不可"],
    ["track", 289, "射程外"],
  ] as const) {
    target.d = { ...target.d, mode };
    target.x = x;
    g.fire(gun, 1 / 60);
    assert.equal(g.artilleryStatus(gun), reason);
  }
  target.x = 290;
  const tile = g.world.tiles[cell({ x: 520, z: 520 })];
  tile.cliff = 30;
  g.fire(gun, 1 / 60);
  assert.equal(shots.length, 1);
  assert.ok(g.shots[0].arc);
  gun.cool[0] = 0;
  shots.length = 0;
  tile.cliff = 0;
  target.d = units[4];
  assert.equal(g.artilleryStatus(gun), "発射可能");
  g.fire(gun, 1 / 60);
  assert.equal(shots.length, 1);
});

test("simulation fixtures enforce the mandatory counts, allowed types, and budget on both sides", () => {
  assert.deepEqual(
    units.map((u) => u.cost),
    [100, 250, 150, 80, 120, 200, 250, 80, 60, 160, 120],
  );
  assert.deepEqual(
    trials.map((s) => [
      s.available.length,
      cost(s.preset),
      s.budget - cost(s.preset),
    ]),
    [
      [3, 410, 200],
      [5, 680, 400],
      [9, 570, 500],
    ],
  );
  assert.equal(new Set(trials.flatMap((s) => s.available)).size, 11);
  for (const stage of trials) {
    const mandatory = stage.preset;
    for (const id of stage.random)
      assert.ok(cost(stage.fixed) + units[id].cost <= stage.cpu);
    assert.ok(validRoster(stage, mandatory));
    for (let j = 0; j < mandatory.length; j++) {
      const below = mandatory.filter((_, k) => k !== j);
      assert.throws(() => new Game(stage, below));
    }
    for (const [i, u] of units.entries()) {
      const allowed = stage.available.includes(i);
      if (!allowed) {
        assert.throws(() => new Game(stage, [...mandatory, i]));
        assert.throws(() => validate({ ...stage, random: [i] }));
        continue;
      }
      const extra = Array(
        Math.floor((stage.budget - cost(mandatory)) / u.cost),
      ).fill(i);
      const list = [...mandatory, ...extra];
      assert.ok(validRoster(stage, list));
      assert.throws(() => new Game(stage, [...list, i]));
      const g = new Game(stage, list);
      assert.equal(g.initial, cost(list));
      assert.deepEqual(
        g
          .team(0)
          .filter((t) => t.type >= 0)
          .map((t) => t.type),
        list,
      );
      assert.ok(g.team(1).every((t) => stage.available.includes(t.type)));
      assert.ok(score(g.team(1)) <= stage.cpu);
    }
  }
});
test("a deployed infantry squad secures the site in four seconds and is concealed in woodland", () => {
  const g = new Game(trials[0], trials[0].preset);
  const squad = g.team(0)[0],
    zone = g.mission.zones[0];
  Object.assign(squad, { x: zone.x, z: zone.z });
  g.mission.tick(g, 3.99);
  assert.equal(zone.owner, -1);
  g.mission.tick(g, 0.01);
  assert.equal(zone.owner, 0);
  const observer = g.team(1)[0];
  g.all.filter((t) => t !== observer && t !== squad).forEach((t) => (t.hp = 0));
  Object.assign(observer, { x: zone.x + 125, z: zone.z, y: 180 });
  squad.y = 180;
  const tile = g.world.tiles[cell(squad)];
  tile.forest = 0;
  g.scan();
  assert.ok(squad.seen);
  tile.forest = 1;
  g.scan();
  assert.ok(!squad.seen);
});
test("EW halves both drone classes only, overlapping support is capped and resets", () => {
  const g = encounter({ ...stages[2], fixed: [1, 10, 10] }, [3, 3, 8, 6, 1, 5]);
  const [a, b, strike, heli, tank, mortar, enemy, j1, j2] = g.all;
  for (const u of g.all) Object.assign(u, { x: 300, z: 520, y: 160 });
  enemy.x = 500;
  j1.x = j2.x = 480;
  g.scan();
  for (const u of [a, b, strike]) assert.ok(u.jammed);
  assert.ok(!heli.jammed && !tank.jammed && !enemy.observed);
  assert.ok(!enemy.seen);
  j1.x = j2.x = 481;
  g.scan();
  assert.ok(!a.jammed && enemy.observed && enemy.seen);
  assert.equal(shotAccuracy(tank, 1, enemy)?.bonus, 10);
  assert.equal(shotAccuracy(mortar, 3, enemy)?.bonus, 15);
  assert.equal(shotAccuracy(heli, 5, enemy)?.bonus, 10);
  enemy.x = 310;
  assert.equal(shotAccuracy(tank, 1, enemy)?.chance, 100);
  a.hp = b.hp = 0;
  g.scan();
  assert.equal(shotAccuracy(tank, 1, enemy)?.bonus, 0);
});
test("strike drones wait for orders, can abort, and expend themselves only on ground contact", () => {
  const g = encounter({ ...stages[2], fixed: [1, 6] }, [8, 1]);
  g.nextScan = g.nextCPU = Infinity;
  const [drone, friend, enemy, heli] = g.all;
  Object.assign(drone, { x: 300, z: 520, yaw: Math.PI / 2 });
  Object.assign(enemy, { x: 309, z: 520, seen: true });
  heli.seen = true;
  heli.cool.fill(Infinity);
  enemy.cool.fill(Infinity);
  friend.cool.fill(Infinity);
  g.order([drone], heli);
  g.tick(1 / 60);
  assert.ok(drone.hp && !drone.target && enemy.hp === enemy.d.hp);
  enemy.x = 380;
  g.order([drone], enemy);
  g.tick(1 / 60);
  assert.ok(drone.target === enemy && drone.moving);
  g.move([drone], { x: 320, z: 510 });
  assert.ok(!drone.target);
  g.order([drone], enemy);
  enemy.seen = false;
  g.tick(1 / 60);
  assert.ok(!drone.target && !drone.path.length && drone.hp);
  enemy.seen = true;
  g.paused = true;
  g.order([drone], enemy);
  g.tick(1);
  assert.ok(drone.hp);
  g.paused = false;
  for (let i = 0; i < 480; i++) g.tick(1 / 60);
  assert.equal(drone.hp, 0);
  assert.equal(enemy.hp, enemy.d.hp - (120 - enemy.d.armor));
  assert.equal(g.shots.length, 0);
});
test("an enemy strike drone autonomously commits when it spots a valid target", () => {
  const g = encounter({ ...stages[2], fixed: [8] }, [1]);
  const [tank, drone] = g.all;
  Object.assign(tank, { x: 300, z: 520, y: 50 });
  Object.assign(drone, { x: 390, z: 520, y: 50 });
  g.scan();
  g.cpu();
  assert.equal(drone.target, tank);
});

test("squads ride with the column and dismount inside every valley post", () => {
  for (let i = 0; i < 3; i++) {
    const g = new Game(trials[0], trials[0].preset);
    g.nextCPU = g.nextScan = Infinity;
    const group = g.team(0),
      z = g.mission.zones[i];
    const first = new Map<string, number>();
    g.move(group, z);
    g.paused = true;
    g.tick(5);
    assert.ok(!group[0].mounted);
    g.paused = false;
    g.tick(1 / 60);
    assert.ok(group[0].mounted && group[1].mounted && !group[2].mounted);
    // The long route over the bridge now moves at the column’s pace.
    for (let t = 0; t < 75 * 60; t++) {
      g.tick(1 / 60);
      for (const u of group)
        if (dist(u, z) <= 56) {
          assert.ok(!u.mounted);
          if (!first.has(u.d.mode)) first.set(u.d.mode, g.elapsed);
        }
    }
    assert.ok(Math.abs(first.get("foot")! - first.get("wheel")!) < 4);
    assert.equal(z.owner, 0);
    assert.equal(z.income, 2);
  }
});
test("squad carriers respect shared vision, contact cooldown and short moves", () => {
  const g = new Game(trials[0], trials[0].preset);
  const squad = g.team(0)[0],
    rival = g.team(1)[0];
  g.move([squad], { x: squad.x, z: squad.z - 16 });
  g.drive(squad, 1 / 60);
  assert.ok(!squad.mounted);
  g.move([squad], g.mission.zones[0]);
  Object.assign(rival, { x: squad.x, z: squad.z - 100, seen: false });
  g.drive(squad, 1 / 60);
  assert.ok(squad.mounted);
  rival.seen = true;
  g.drive(squad, 1 / 60);
  assert.ok(!squad.mounted);
  rival.seen = false;
  g.elapsed += 3.99;
  g.drive(squad, 1 / 60);
  assert.ok(!squad.mounted);
  g.elapsed += 0.02;
  g.drive(squad, 1 / 60);
  assert.ok(squad.mounted);
});
test("infantry can reinforce vehicle captures, cannot stack income and earn nothing under contest", () => {
  const g = new Game(trials[0], trials[0].preset);
  const [a, b, car] = g.team(0),
    enemy = g.team(1)[0];
  const m = g.mission,
    z = m.zones[0];
  const enter = (u: typeof a) => Object.assign(u, { x: z.x, z: z.z });
  enter(car);
  m.tick(g, 8);
  assert.equal(z.owner, 0);
  m.tick(g, 1);
  assert.equal(m.points[0], 1);
  enter(a);
  m.tick(g, 1);
  assert.equal(m.points[0], 3);
  enter(b);
  m.tick(g, 1);
  assert.equal(m.points[0], 5);
  enter(enemy);
  m.tick(g, 1);
  assert.equal(z.income, 0);
  assert.equal(m.points[0], 5);
  enemy.x += 80;
  a.hp = 0;
  b.x += 80;
  car.x += 80;
  m.tick(g, 1);
  assert.equal(m.points[0], 6);
  enter(enemy);
  m.tick(g, 4);
  assert.equal(z.owner, 1);
  m.tick(g, 1);
  assert.equal(m.points[1], 2);
  assert.equal(m.points[0], 10);
});

test("woodland curves pass through every navigation point and stay in the foot corridor", () => {
  for (const stage of trials) {
    const { world } = new Game(stage, stage.preset);
    for (const path of world.footpaths) {
      const curve = footpathCurve(path);
      assert.deepEqual(curve, footpathCurve(path));
      const cells = new Set(path.map((p) => cell(p)));
      for (const point of path) assert.ok(curve.includes(point));
      const a = path[0],
        b = path.at(-1)!;
      let bend = 0;
      for (const [i, p] of curve.entries()) {
        assert.ok(cells.has(cell(p)));
        if (i > 0) assert.ok(dist(p, curve[i - 1]) < 1.1);
        bend = Math.max(bend, Math.abs(a.x === b.x ? p.x - a.x : p.z - a.z));
      }
      assert.ok(bend > 0.35 && bend < 1);
    }
  }
});

test("all 21 marked paths cross dense woodland on foot, with a vehicle detour", () => {
  for (const stage of trials) {
    const g = new Game(stage, stage.preset);
    const w = g.world,
      squad = g.team(0)[0];
    assert.equal(w.footpaths.length, 7);
    for (const line of w.footpaths) {
      const a = line[0],
        b = line.at(-1)!;
      const foot = w.path(a, b, "foot", squad.d.size)!;
      assert.deepEqual(foot.slice(0, -1), line.slice(1));
      for (const p of line.slice(1, -1)) {
        const i = cell(p);
        assert.ok(w.tiles[i].footpath && w.mainRegion("foot").has(i));
        for (const { mode } of units)
          if (!["air", "heli", "strike", "foot"].includes(mode))
            assert.ok(!w.pass(i, mode), mode);
      }
      const car = w.path(a, b, "wheel", 5)!;
      assert.ok(
        car.length > foot.length &&
          car.every((p) => !w.tiles[cell(p)].footpath),
      );
      Object.assign(squad, a, { v: 0, y: g.alt({ ...squad, ...a }) });
      g.move([squad], b);
      let walked = false;
      for (let i = 0; i < 60 * 50 && squad.path.length; i++) {
        g.drive(squad, 1 / 60);
        if (w.tiles[cell(squad)].forest === 2) {
          walked = true;
          assert.ok(!squad.mounted);
        }
      }
      assert.ok(walked && dist(squad, b) < 0.01);
    }
    for (const [i, t] of w.tiles.entries()) {
      if (t.cliff || (t.water && !t.bridge) || w.stations.has(i))
        assert.ok(!w.pass(i, "foot"));
      if (t.bridge) assert.ok(w.map.bridges.includes(t.z));
    }
  }
});
test("infantry-only destination leaves vehicle orders untouched", () => {
  const g = new Game(trials[0], trials[0].preset),
    [a, b, scout, car] = g.team(0);
  const target = g.world.footpaths[1][2];
  g.move([car, scout], g.mission.zones[0]);
  const original = [car.path, scout.path];
  g.move([a, b, car, scout], target);
  assert.equal(car.path, original[0]);
  assert.equal(scout.path, original[1]);
  assert.ok(
    a.path.length &&
      b.path.length &&
      a.march === b.march &&
      a.march !== car.march,
  );
  assert.ok(
    g.world.tiles[cell(a.goal)].forest === 2 ||
      g.world.tiles[cell(b.goal)].forest === 2,
  );
});
test("formation pace follows the slowest unit; single orders and losses release it", () => {
  const g = encounter(s, [0, 1, 5]);
  const [car, tank, mortar] = g.team(0);
  g.nextCPU = g.nextScan = Infinity;
  const p = g.mission.zones[0];
  g.paused = true;
  g.move([tank, car, mortar], p);
  const goals = g.team(0).map((u) => u.goal);
  assert.equal(new Set(goals.map(cell)).size, 3);
  assert.ok(dist(mortar.goal, p) > dist(tank.goal, p));
  g.tick(3);
  assert.ok(g.team(0).every((u) => !u.moving));
  g.paused = false;
  g.tick(1 / 60);
  assert.ok(car.pace! <= mortar.d.speed && car.march === tank.march);
  g.move([car], p);
  assert.ok(!car.march && !car.pace);
  assert.equal(dist(car.goal, p), 0);
  mortar.hp = 0;
  g.tick(1 / 60);
  assert.ok(!tank.march && !tank.pace);
});
test("01 the scout leads both squads around the switchback and they spread out again", () => {
  const { g, rescue, scout, a, b } = firstStage();
  // Isolate movement from the tutorial pause and enemy fire. Project each
  // position onto the actual road so a westbound turn reverses the test axis.
  g.nextCPU = g.nextScan = Infinity;
  const road = [
    { x: scout.x, z: scout.z },
    ...g.world.path(scout, rescue.post, "wheel", scout.d.size)!,
  ];
  function progress(u: typeof scout) {
    let best = Infinity,
      along = 0,
      total = 0;
    for (let i = 1; i < road.length; i++) {
      const p = road[i - 1],
        q = road[i],
        d = dist(p, q);
      if (!d) continue;
      const dx = (q.x - p.x) / d,
        dz = (q.z - p.z) / d;
      const t = Math.max(0, Math.min(d, (u.x - p.x) * dx + (u.z - p.z) * dz));
      const cross = dist(u, { x: p.x + t * dx, z: p.z + t * dz });
      if (cross < best) {
        best = cross;
        along = total + t;
      }
      total += d;
    }
    return along;
  }
  g.move([b, a, scout], rescue.post);
  let samples = 0,
    west = false,
    reopened = false;
  for (let i = 0; i < 90 * 60 && scout.path.length; i++) {
    g.tick(1 / 60);
    const lead = progress(scout);
    if (lead <= 40 || dist(scout, rescue.post) <= 35) continue;
    for (const squad of [a, b]) {
      const gap = lead - progress(squad);
      assert.ok(gap > 0 && gap < 42, `gap ${gap}m at ${lead}m`);
    }
    if (scout.x < 220) west = true;
    if (west && scout.x > 330 && Math.abs(a.z - b.z) >= 14) reopened = true;
    samples++;
  }
  assert.ok(samples > 60 * 30 && reopened && !scout.path.length);
});
test("the column stays together through the valley bridge without stopping in the river", () => {
  const g = new Game(trials[0], trials[0].preset),
    team = g.team(0);
  g.nextCPU = g.nextScan = Infinity;
  g.move(team, g.mission.zones[2]);
  const seen = new Set();
  let inColumn = 0;
  for (let t = 0; t < 90 * 60 && team.some((u) => u.path.length); t++) {
    g.tick(1 / 60);
    if (team.every((u) => g.world.tiles[cell(u)].bridge)) {
      const line = [...team].sort((a, b) => b.x - a.x);
      assert.deepEqual(
        line.map((u) => u.d.mode),
        ["wheel", "armor", "foot", "foot"],
      );
      for (let i = 1; i < line.length; i++) {
        assert.ok(Math.abs(line[i].z - line[0].z) < 2);
        assert.ok(Math.abs(line[i - 1].x - line[i].x - 12) < 2);
      }
      inColumn++;
    }
    for (const u of team) {
      const tile = g.world.tiles[cell(u)];
      if (tile.water) {
        assert.ok(tile.bridge);
        seen.add(u.id);
      }
      assert.ok(tile.forest !== 2);
      for (const v of team) assert.ok(dist(u, v) < 70);
    }
  }
  assert.equal(seen.size, team.length);
  assert.ok(inColumn >= 60);
  assert.ok(team.every((u) => !u.path.length && dist(u, u.goal) < 1));
});
test("map scale uses physical metre envelopes for all detailed and distant assets", async () => {
  const T = await import("three");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { readFileSync } = await import("node:fs");
  const { sizeModel } = await import("../src/scale.ts");
  const { fittings } = await import("../src/vehicle-detail.ts");
  const { ranger } = await import("../src/ranger.ts");
  function vertexCount(body: import("three").Object3D) {
    let n = 0;
    body.traverse((o) => {
      if (o instanceof T.Mesh) n += o.geometry.attributes.position.count;
    });
    return n;
  }
  const data = readFileSync(new URL("../public/fleet.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    "",
  );
  for (const u of units)
    for (const prefix of ["", "LOD_"]) {
      const name = prefix + u.model,
        body = scene.getObjectByName(name)!.clone();
      if (!prefix) {
        // Gallery fittings must not alter the shared map mesh or its dimensions.
        const display = u.mode === "foot" ? ranger() : body.clone();
        if (u.mode !== "foot") {
          fittings(body, name, false);
          const before = vertexCount(body);
          fittings(display, name, true);
          assert.equal(vertexCount(body), before, name);
          assert.ok(vertexCount(display) > before, name);
        }
        const bounds = new T.Box3().setFromObject(display, true);
        assert.ok(
          bounds
            .getSize(new T.Vector3())
            .toArray()
            .every((v) => Number.isFinite(v) && v > 0),
          name,
        );
        if (u.mode === "foot")
          assert.ok(
            Math.abs(bounds.max.y - bounds.min.y - u.dimensions[1]) < 0.06,
          );
      }
      sizeModel(body, name, u.dimensions);
      const actual = new T.Box3()
        .setFromObject(body, true)
        .getSize(new T.Vector3())
        .toArray();
      assert.ok(
        actual.every((v, i) => Math.abs(v - u.dimensions[i]) < 1e-4),
        name,
      );
    }
  assert.equal(units[7].dimensions[1], 1.8);
  assert.ok(units[8].dimensions[0] < 1 && units[3].dimensions[0] < 2);
  assert.ok(
    units[1].dimensions[2] > units[2].dimensions[2] &&
      units[6].dimensions[0] > units[1].dimensions[2],
  );
});

test("a full escort queues the bridge and destination without sending the column back to its tail", () => {
  const stage = trials[1];
  const g = new Game(stage, [...stage.preset, 7, 7, 7, 7, 7]);
  const team = g.team(0);
  g.nextCPU = g.nextScan = Infinity;
  g.paused = true;
  const [bridge, exit] = g.mission.zones;
  g.move(team, bridge);
  const slots = team.map((u) => u.goal);
  assert.ok(
    slots.every((p) => Math.abs(p.z - bridge.z) < 1 && dist(p, bridge) < 56),
  );
  g.move(team, exit, true);
  for (const [i, u] of team.entries()) assert.ok(u.path.includes(slots[i]));
  g.paused = false;
  for (let k = 0; k < 210 * 60 && !g.result; k++) g.tick(1 / 60);
  assert.equal(g.result, "勝利");
  assert.ok(g.mission.bridgeHeld);
});

function slopeLane(length: number, drop: number) {
  const g = encounter(s, [1]);
  const a = g.team(0)[0],
    b = g.team(1)[0];
  g.all = [a, b];
  Object.assign(a, { x: 204, z: 324, d: units[1], moving: false });
  Object.assign(b, {
    x: 204 + length,
    z: 324,
    d: units[1],
    moving: false,
    hp: 270,
  });
  for (const tile of g.world.tiles) tile.forest = 0;
  g.world.height = ({ x }) =>
    5 +
    Math.max(0, -drop) +
    drop * (1 - Math.max(0, Math.min(1, (x - 204) / length)));
  a.y = g.alt(a);
  b.y = g.alt(b);
  g.scan();
  return { g, a, b, id: a.d.guns[0] };
}

test("slope adjustments interpolate and saturate at 30 m on both sides", async () => {
  const { sightAt, reachAt } = await import("../src/game.ts");
  for (const [h, sight, range, points] of [
    [-50, 0.8, 0.95, -4],
    [-30, 0.8, 0.95, -4],
    [-15, 0.9, 0.97, -2],
    [0, 1, 1, 0],
    [7.5, 1.075, 1.025, 2],
    [15, 1.15, 1.05, 3],
    [30, 1.3, 1.1, 5],
    [50, 1.3, 1.1, 5],
  ]) {
    const { a, b, id } = slopeLane(120, h);
    assert.ok(Math.abs(sightAt(a, b.y) - 165 * sight) < 1e-6);
    assert.ok(Math.abs(reachAt(a, 300, b.y) - 300 * range) < 1e-6);
    const hit = shotAccuracy(a, id, b)!;
    assert.equal(hit.elevation, points);
    assert.equal(
      hit.penalty,
      Math.round((weapons[id].falloff * 120) / (300 * range)),
    );
    assert.equal(
      hit.chance,
      Math.min(100, hit.base + hit.affinity - hit.penalty + points),
    );
  }
});
test("a high observer sees downhill first, while a ridge or steep drop leaves blind ground", async () => {
  const { GroundVisibility, rangeOutline, resolution } =
    await import("../src/visibility.ts");
  const { g, a, b, id } = slopeLane(160, 30);
  assert.ok(b.seen && !a.seen);
  const shade = new GroundVisibility();
  const cellAt = (x: number) =>
    Math.floor(324 / 8) * resolution + Math.floor(x / 8);
  shade.update(g, [a], true);
  assert.equal(shade.shade[cellAt(b.x)], 0);
  assert.ok(
    Math.abs(rangeOutline(g, a, 165, "sight")[0].x - a.x - 214.5) < 0.1,
  );
  shade.update(g, [a]);
  assert.equal(shade.shade[cellAt(a.x + 328)], 0);
  assert.equal(shade.shade[cellAt(a.x + 336)], 255);
  const initial = g.world.height;
  g.world.height = (p) => initial(p) + (Math.abs(p.x - 284) < 7 ? 20 : 0);
  g.scan();
  assert.ok(!b.seen);
  b.seen = true;
  assert.equal(g.blockedBy(a, b, id), "障害物あり");
  const steep = slopeLane(24, 15);
  assert.ok(!steep.b.seen && steep.a.seen);
  assert.ok(slopeLane(30, 15).b.seen);
  assert.ok(!slopeLane(140, -30).b.seen);
});
test("downhill shot beyond base range hits using launch height; uphill limit still applies", () => {
  const { g, a, b, id } = slopeLane(320, 30);
  b.seen = true;
  g.nextScan = g.nextCPU = Infinity;
  g.roll = () => 0;
  assert.ok(g.inRange(a, b, id));
  g.fire(a, 1 / 60);
  assert.equal(g.shots.length, 1);
  a.y = b.y;
  for (const u of g.all) u.cool.fill(Infinity);
  for (let i = 0; i < 50 && g.shots.length; i++) g.tick(1 / 60);
  assert.ok(b.hp < 270);
  for (const [d, h] of [
    [286, -30],
    [331, 30],
  ]) {
    const lane = slopeLane(d, h);
    lane.b.seen = true;
    assert.equal(lane.g.blockedBy(lane.a, lane.b, id), "射程外");
    assert.equal(shotAccuracy(lane.a, id, lane.b), undefined);
  }
});
test("air contacts, drone sight and indirect fire preserve base profiles", async () => {
  const { sightAt, reachAt } = await import("../src/game.ts");
  const { rangeOutline } = await import("../src/visibility.ts");
  const { g, a, b } = slopeLane(120, 30);
  a.d = units[5];
  assert.equal(reachAt(a, 460, b.y), 460);
  assert.equal(shotAccuracy(a, a.d.guns[0], b)!.elevation, 0);
  a.d = units[3];
  assert.equal(sightAt(a, b.y), 285);
  a.jammed = true;
  assert.equal(sightAt(a, b.y), 142.5);
  a.jammed = false;
  a.d = units[9];
  b.d = units[6];
  assert.equal(reachAt(a, 375, b.y, b.d.mode), 375);
  assert.equal(sightAt(a, b.y, b.d.mode), 245);
  assert.equal(rangeOutline(g, a, 375, "fire", a.d.guns[0])[0].x - a.x, 375);
  assert.equal(shotAccuracy(a, a.d.guns[0], b)!.elevation, 0);
});

test("briefing arrows follow traversable lanes over bridges and use public zones", async () => {
  const { forecast } = await import("../src/operation.ts");
  for (const [i, stage] of trials.entries()) {
    const g = new Game(stage, stage.preset);
    const paths = forecast(g.world, routes[i]);
    assert.equal(paths.length, routes[i].arrows.length);
    const [left, right, top, bottom] = stage.zones[1];
    for (const path of paths) {
      const origin = g.world.tiles[cell(path[0])];
      assert.ok(
        origin.x >= left &&
          origin.x <= right &&
          origin.z >= top &&
          origin.z <= bottom,
      );
      for (const [k, p] of path.entries()) {
        const tile = g.world.tiles[cell(p)];
        assert.ok(!tile.water || tile.bridge);
        assert.ok(g.world.pass(cell(p), "wheel"));
        if (k) assert.ok(g.world.can(cell(path[k - 1]), cell(p), "wheel"));
      }
    }
  }
});
test("deployment obeys zone, spacing and water limits and is restored at launch", () => {
  for (const [i, stage] of trials.entries()) {
    const list = [...stage.preset, [0, 2, 4][i]];
    const g = new Game(stage, list);
    const squad = g.team(0),
      extra = squad[list.length - 1];
    assert.ok(!g.reposition(extra, cell(squad[0])));
    assert.ok(!g.reposition(extra, cell(g.team(1)[0])));
    assert.deepEqual(g.deploymentCells(g.team(1)[0]), []);
    const free = g.deploymentCells(extra).filter((k) => k !== cell(extra));
    assert.ok(free.length);
    for (const k of free) {
      const t = g.world.tiles[k];
      assert.equal(t.water, i === 2);
      if (t.water) assert.ok(g.world.boatFits(center(k)));
      for (const u of squad)
        if (u !== extra) assert.ok(dist(center(k), u) >= 16 * Math.SQRT2);
    }
    const slot = free.at(-1)!;
    assert.ok(g.reposition(extra, slot));
    assert.deepEqual(extra.goal, center(slot));
    const selected = squad.map((u) => cell(u));
    const battle = new Game(stage, list, selected);
    assert.deepEqual(
      battle.team(0).map((u) => cell(u)),
      selected,
    );
    if (i === 1) assert.equal(battle.mission.transport!.type, -1);
    const invalid = selected.slice();
    invalid[0] = slot;
    assert.throws(() => new Game(stage, list, invalid));
    battle.elapsed = 1;
    assert.ok(!battle.reposition(battle.team(0)[0], selected[0]));
  }
});
test("victory needs 50% or the bonus, major victory needs both 55% and the bonus", async () => {
  const { report } = await import("../src/operation.ts");
  const g = new Game(trials[1], trials[1].preset);
  const ally = g.team(0);
  for (const [result, ratio, bonus, grade, stars] of [
    ["敗北", 1, true, "敗北", 0],
    ["引き分け", 1, true, "敗北", 0],
    ["勝利", 0.49, false, "辛勝", 1],
    ["勝利", 0.5, false, "勝利", 2],
    ["勝利", 0.45, true, "勝利", 2],
    ["勝利", 0.5, true, "勝利", 2],
    ["勝利", 0.54999, true, "勝利", 2],
    ["勝利", 0.55, true, "大勝", 3],
    ["勝利", 0.55, false, "勝利", 2],
    ["勝利", 1, false, "勝利", 2],
  ] as const) {
    g.result = result;
    g.mission.bridgeHeld = bonus;
    for (const u of ally) u.hp = u.d.hp * ratio;
    const r = report(g);
    assert.equal(r.grade, grade);
    assert.equal(r.stars, stars);
    assert.ok(Math.abs(r.sides[0].ratio - ratio) < 1e-7);
    assert.equal(r.sides[0].total, g.initial);
  }
  g.team(1)[0].hp = 0;
  assert.equal(report(g).sides[1].lost, 1);
});

test("chapter III raises the retention threshold without changing normal victory", () => {
  for (const [i, stage] of campaign.entries()) {
    const g = new Game(stage, stage.preset);
    const threshold = i === 9 ? 65 : i === 8 ? 62 : 55;
    g.result = "勝利";
    for (const [percent, bonus, grade] of [
      [49, false, "辛勝"],
      [50, false, "勝利"],
      [100, false, "勝利"],
      [49, true, "勝利"],
      [threshold - 0.001, true, "勝利"],
      [threshold, true, "大勝"],
    ] as const) {
      g.mission.bonus = () => bonus;
      for (const u of g.team(0)) u.hp = (u.d.hp * percent) / 100;
      const r = sortieReport(g);
      assert.equal(r.sides[0].percent, Math.floor(percent), stage.name);
      assert.equal(r.requiredPercent, bonus ? threshold : 50, stage.name);
      assert.equal(r.grade, grade, stage.name);
    }
  }
});

function firstStage() {
  const s = campaign[0],
    g = new Game(s, s.preset);
  let seed = 2;
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rescue = g.mission.rescue!;
  const [a, b, scout] = g.team(0);
  const until = (done: () => boolean, seconds: number) => {
    for (let i = 0; i < seconds * 60 && !done() && !g.result; i++)
      g.tick(1 / 60);
    assert.ok(done(), rescue.status + " t=" + g.elapsed);
  };
  const approach = () => {
    g.move(g.team(0), rescue.junction);
    until(() => g.paused, 30);
    assert.equal(rescue.guard.seen, true);
    const t = g.elapsed;
    g.tick(1);
    assert.equal(g.elapsed, t);
    g.paused = false;
    until(() => rescue.unlocked, 30);
  };
  return { g, rescue, a, b, scout, until, approach };
}
test("all stages start at normal speed and cancel fast forward on contact", () => {
  for (const stage of [...trials, ...campaign]) {
    const g = new Game(stage, stage.preset);
    assert.ok(!g.fast && g.canAccelerate, stage.name);
    g.fast = true;
    g.paused = true;
    g.tick(1 / 60);
    assert.ok(g.fast && g.elapsed === 0);
    g.paused = false;
    g.tick(1 / 60);
    assert.ok(g.fast, stage.name);
    const enemy = g.team(1)[0];
    const ally = g.team(0)[0];
    Object.assign(enemy, { x: ally.x + 2, z: ally.z, y: ally.y });
    g.nextScan = 0;
    g.tick(1 / 60);
    assert.ok(!g.fast && !g.canAccelerate, stage.name);
    assert.equal(g.paused, !!g.mission.rescue);
  }
});
test("enemy progress against a friendly flag interrupts fast forward outside sight", () => {
  const stage = trials[0];
  const g = new Game(stage, stage.preset);
  const flag = g.mission.zones[0];
  flag.owner = 0;
  const enemy = g.team(1)[0];
  Object.assign(enemy, { x: flag.x, z: flag.z });
  g.fast = true;
  g.tick(1 / 60);
  assert.ok(!enemy.seen && flag.claim === 1);
  assert.ok(!g.fast && !g.canAccelerate);
  enemy.hp = 0;
  g.tick(1 / 60);
  assert.ok(!g.fast && g.canAccelerate);
});
test("01 starts on dry land with an infantry-only eastern trail and two optional purchases", () => {
  const { g, rescue: r } = firstStage();
  assert.deepEqual(g.stage.preset, [7, 7, 0]);
  assert.equal(g.stage.budget - g.initial, 100);
  assert.equal(g.stage.time, 600);
  for (const extra of [7, 0])
    assert.equal(
      new Game(g.stage, [...g.stage.preset, extra]).team(0).length,
      4,
    );
  assert.equal(validRoster(g.stage, [...g.stage.preset, 2]), false);
  assert.ok(g.world.tiles.every((t) => !t.water));
  assert.equal(g.team(0, true).length, 3);
  assert.equal(g.deploymentCells(r.car).length, 0);
  assert.ok(
    g.world.footpaths.flat().every((p) => g.world.pass(cell(p), "foot")),
  );
  for (const line of g.world.footpaths)
    assert.ok(line.some((p) => !g.world.pass(cell(p), "wheel")));
  assert.ok(g.world.path(r.post, r.home, "wheel"));
  assert.deepEqual(g.team(1).map(cell), r.positions);
});
test("01 the seventh post and its gate clear the bend without cutting the road", () => {
  const { g, rescue: r, scout } = firstStage();
  const w = g.world;
  const site = r.post.post!.map(center);
  const road = w.paved.map(([x, z]) => ({
    x: (x + 0.5) * step,
    z: (z + 0.5) * step,
  }));
  for (const p of site) {
    assert.equal(w.tiles[cell(p)].road, false);
    assert.ok(!w.pass(cell(p), "wheel"));
    assert.ok(dist(p, r.post) < 56);
    // The 34 by 18 metre gravel apron and the 15 metre road must stay apart.
    assert.ok(road.every((q) => dist(p, q) > 30));
  }
  assert.ok(road.every((q) => w.stations.has(cell(q)) === false));
  assert.ok(!w.tiles[cell(r.post)].road && w.tiles[cell(r.post)].trail);
  assert.deepEqual(w.trails[1][0], [
    r.post.x / step - 0.5,
    r.post.z / step - 0.5,
  ]);
  assert.ok(
    w.trails[1].some(([a, b]) => w.paved.some(([x, z]) => x === a && z === b)),
  );
  for (const p of site) {
    g.move([scout], p);
    assert.equal(dist(scout.goal, r.post), 0);
    assert.ok(
      scout.path.length && scout.path.every((q) => !w.stations.has(cell(q))),
    );
  }
});
test("01 the forest is a steep two-way shortcut and the switchback takes vehicles", () => {
  const { g, rescue: r, a, b, scout } = firstStage();
  const w = g.world;
  assert.equal(w.surface(r.post) - w.surface(r.home), 120);
  const trail = w.footpaths.flat();
  for (let i = 1; i < trail.length; i++) {
    const from = trail[i - 1],
      to = trail[i];
    const drop = w.surface(from) - w.surface(to);
    assert.ok(drop >= 0 && drop <= 10.01);
    assert.ok(
      w.can(cell(from), cell(to), "foot") &&
        w.can(cell(to), cell(from), "foot"),
    );
  }
  const summary = (start: typeof r.post, end: typeof r.post, mode: string) => {
    const points = w.path(start, end, mode)!;
    assert.ok(points?.length);
    let previous: { x: number; z: number } = start,
      distance = 0,
      steepest = 0;
    for (const p of points) {
      const d = dist(previous, p);
      if (d > 0)
        steepest = Math.max(
          steepest,
          Math.abs(w.surface(p) - w.surface(previous)) / d,
        );
      distance += d;
      previous = p;
    }
    return {
      distance,
      steepest,
      forest: points.some((p) => w.tiles[cell(p)].footpath),
    };
  };
  for (const [start, end] of [
    [r.post, r.home],
    [r.home, r.post],
  ]) {
    const direct = summary(start, end, "foot");
    assert.ok(direct.forest && direct.steepest >= 0.6);
    for (const mode of ["wheel", "track", "armor"]) {
      const detour = summary(start, end, mode);
      assert.ok(!detour.forest && detour.steepest < 0.32);
      assert.ok(detour.distance > direct.distance * 1.45);
    }
  }
  for (const u of [a, b, scout]) Object.assign(u, { x: r.post.x, z: r.post.z });
  const west = (u: typeof a) => u.path.some((p) => p.x < 16 * 16);
  g.move([a], r.home);
  assert.ok(!west(a) && a.path.some((p) => w.tiles[cell(p)].footpath));
  g.move([a], r.home, false, "road");
  assert.ok(west(a));
  g.move([a, b], r.home, false, "road");
  assert.ok(west(a) && west(b));
  g.move([a, scout], r.home);
  assert.ok(west(a) && west(scout));
});
test("01 the guard gates recovery, a scout cannot repair, and the 8s repair restarts after departure", () => {
  const { g, rescue: r, a, b, scout } = firstStage();
  const place = (u: typeof a, p: typeof r.post) =>
    Object.assign(u, { x: p.x, z: p.z });
  place(a, r.post);
  place(b, r.junction);
  r.tick(g, 9);
  assert.equal(r.recovered || r.repaired, false);
  r.guard.hp = 0;
  place(a, r.home);
  place(b, r.home);
  place(scout, r.junction);
  r.tick(g, 10);
  assert.equal(r.repaired, false);
  place(a, r.junction);
  r.tick(g, 7.99);
  assert.equal(r.repaired, false);
  place(a, r.home);
  r.tick(g, 0.1);
  assert.equal(r.junction.progress, 0);
  place(a, r.junction);
  r.tick(g, 7.99);
  assert.equal(r.repaired, false);
  r.tick(g, 0.01);
  assert.ok(r.saved);
  assert.equal(g.team(0, true).length, 4);
  assert.equal(g.team(0).length, 3);
  assert.equal(sortieReport(g).sides[0].count, 3);
  r.car.hp = 0;
  assert.equal(g.mission.bonus(g), false);
  assert.match(r.epilogue, /戦闘中に撃破/);
});
test("01 playthrough with a repair and road extraction keeps the patrol alive", () => {
  const { g, rescue: r, b, until, approach } = firstStage();
  approach();
  g.move([b], r.post);
  until(() => r.recovered, 60);
  assert.ok(r.saved);
  assert.equal(r.carrier, b);
  assert.ok(dist(r.west, r.junction) < 220);
  g.move([b], r.home, false, "road");
  until(() => !!g.result, 90);
  assert.equal(sortieReport(g).grade, "大勝");
  assert.match(r.epilogue, /偵察車は引き続き街道を警戒/);
});
test("01 skipping repairs enables a full return on the eastern path, with no second automatic pause", () => {
  const { g, rescue: r, approach, until } = firstStage();
  approach();
  g.move(g.team(0), r.post);
  until(() => r.recovered, 60);
  assert.ok(!r.repaired);
  assert.ok(r.choosing);
  const record = r.carrier!;
  const hp = record.hp;
  r.takeTrail(g);
  assert.ok(record.path.some((p) => g.world.tiles[cell(p)].footpath));
  until(() => !!g.result, 90);
  assert.equal(record.hp, hp);
  assert.equal(r.choosing, false);
  assert.equal(g.result, "勝利");
  assert.equal(sortieReport(g).secondary, false);
  assert.match(r.epilogue, /偵察車を残して退避/);
});
test("01 the road allows escorts and exposes the party to the quarry patrol", () => {
  const { g, rescue: r, approach, until } = firstStage();
  approach();
  g.move(g.team(0), r.post);
  until(() => r.recovered, 60);
  const carrier = r.carrier!;
  const hp = g.team(0).reduce((n, u) => n + u.hp, 0);
  const others = g.team(0).filter((u) => u !== carrier);
  assert.deepEqual(r.roadParty(others), [carrier]);
  assert.deepEqual(r.roadParty([carrier, others[0], r.car]), [
    carrier,
    others[0],
  ]);
  assert.ok(r.flank.hp && r.west.hp);
  g.move(r.roadParty(g.team(0)), r.home, false, "road");
  until(() => !!g.result, 90);
  assert.equal(g.result, "勝利");
  assert.ok(g.team(0).reduce((n, u) => n + u.hp, 0) < hp);
});
test("01 clearing the map cannot replace a four-second read, infantry pickup or extraction", () => {
  const { g, rescue: r, a, b, scout } = firstStage();
  for (const u of g.team(1)) u.hp = 0;
  Object.assign(scout, { x: r.post.x, z: r.post.z });
  g.mission.tick(g, 10);
  assert.equal(g.result, "");
  assert.equal(r.recovered, false);
  Object.assign(a, { x: r.post.x, z: r.post.z });
  r.tick(g, 3.99);
  assert.equal(r.recovered, false);
  r.tick(g, 0.01);
  assert.equal(r.carrier, a);
  a.hp = 0;
  r.tick(g, 0.1);
  assert.ok(r.dropped);
  assert.equal(r.carrier, undefined);
  Object.assign(b, r.dropped);
  r.tick(g, 0.1);
  assert.equal(r.carrier, b);
  assert.equal(r.dropped, undefined);
  Object.assign(b, { x: r.home.x, z: r.home.z });
  r.tick(g, 0.1);
  assert.equal(g.result, "勝利");
});
test("01 loss occurs on infantry wipe or timeout even with a surviving scout", () => {
  for (const timeout of [true, false]) {
    const { g, rescue: r, a, b } = firstStage();
    if (timeout) g.elapsed = 600;
    else a.hp = b.hp = 0;
    r.tick(g, 0);
    assert.equal(g.result, "敗北");
    assert.ok(g.team(0).length);
    assert.equal(sortieReport(g).stars, 0);
  }
});

function secondStage(extra: number[] = []) {
  const stage = campaign[1],
    g = new Game(stage, [...stage.preset, ...extra]);
  let seed = 1;
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = g.mission.railway!;
  const until = (time: number) => {
    while (g.elapsed + 1e-8 < time && !g.result) g.tick(1 / 60);
  };
  return { stage, g, r, until };
}
test("02 the county bridge is the only vehicle crossing and the rail yard stays traversable", async () => {
  const { stage, g, r } = secondStage();
  const w = g.world;
  assert.equal(stage.time, 180);
  assert.equal(stage.budget - g.initial, 180);
  assert.deepEqual(stage.preset, [7, 7, 0]);
  assert.ok(validRoster(stage, [...stage.preset, 7, 0]));
  assert.ok(validRoster(stage, [...stage.preset, 2]));
  assert.ok(!validRoster(stage, [...stage.preset, 0, 0]));
  assert.deepEqual(g.team(1).map(cell), r.positions);
  assert.deepEqual(
    g.team(1).map((u) => u.type),
    [2, 0, 7, 7, 7],
  );
  const west = w.path(g.team(1)[0], r.points, "armor")!;
  assert.ok(west.some((p) => w.tiles[cell(p)].bridge));
  assert.ok(w.tiles.filter((t) => t.bridge).every((t) => t.x === 18));
  assert.ok(
    w.tiles
      .filter((t) => t.water && !t.bridge)
      .every((t) => !w.pass(t.x + t.z * 64, "armor")),
  );
  assert.equal(w.rails.length, 3);
  assert.ok(w.tiles[cell(r.points)].rail);
  for (const m of ["foot", "armor", "wheel"]) {
    assert.ok(w.path(g.team(0)[0], r.points, m));
    assert.ok(w.path(r.points, r.signal, m));
  }
  const { operations, forecast } = await import("../src/operation.ts");
  assert.equal(forecast(w, operations[1]).length, 3);
});
test("02 enemy-only intrusion resets on relief, and wins no race against the 20 second limit", () => {
  const { g, r } = secondStage();
  const [u] = g.team(0),
    [v] = g.team(1);
  Object.assign(v, { x: r.points.x, z: r.points.z });
  g.mission.tick(g, 19.99);
  assert.equal(g.result, "");
  Object.assign(u, { x: r.points.x, z: r.points.z });
  g.mission.tick(g, 1);
  assert.equal(r.points.progress, 0);
  assert.ok(r.points.contested);
  Object.assign(u, center(52 * 64 + 43));
  g.mission.tick(g, 19.99);
  assert.equal(g.result, "");
  g.elapsed = g.stage.time;
  g.mission.tick(g, 0.01);
  assert.equal(g.result, "敗北");
  assert.equal(sortieReport(g).stars, 0);
});
test("02 the first whistle cuts the signal, contested time does not count, either side can restore it", () => {
  const { g, r } = secondStage();
  const [p, , v] = g.team(0),
    [e] = g.team(1);
  const enter = (u: typeof p) =>
    Object.assign(u, { x: r.signal.x, z: r.signal.z });
  const leave = (u: typeof p) => Object.assign(u, center(53 * 64 + 42));
  g.fast = true;
  g.elapsed = 60;
  g.mission.tick(g, 1 / 60);
  assert.deepEqual([r.whistles, g.fast, r.signal.owner], [1, false, -1]);
  enter(v);
  g.mission.tick(g, 7.99);
  assert.ok(!r.saved);
  g.mission.tick(g, 0.01);
  assert.ok(r.saved);
  enter(e);
  g.mission.tick(g, 10);
  assert.ok(!r.saved);
  assert.ok(r.signal.contested);
  leave(v);
  g.mission.tick(g, 8);
  assert.equal(r.signal.owner, 1);
  leave(e);
  enter(p);
  g.mission.tick(g, 3.99);
  assert.ok(!r.saved);
  g.mission.tick(g, 0.01);
  assert.ok(r.saved);
});
test("02 a cleared map still waits for the train, including with a dark signal", () => {
  const { g, r } = secondStage();
  for (const u of g.team(1)) u.hp = 0;
  g.elapsed = g.stage.time - 0.1;
  g.mission.tick(g, 0.1);
  assert.equal(g.result, "");
  g.elapsed = g.stage.time;
  g.mission.tick(g, 0.1);
  assert.equal(g.result, "勝利");
  assert.equal(r.whistles, 2);
  assert.match(r.epilogue, /手旗/);
  assert.equal(sortieReport(g).secondary, false);
});
test("02 the last wave interrupts fast forward but the final minute can be accelerated again", () => {
  const { g, r, until } = secondStage([2]);
  g.move(g.team(0), r.points);
  until(110);
  assert.ok(g.canAccelerate);
  g.fast = true;
  until(120);
  assert.ok(!g.fast && g.canAccelerate);
  g.fast = true;
  until(142);
  assert.ok(!g.fast);
});
test("02 automatic fast forward waits for the signal and respects a manual return to normal", () => {
  const { g, r } = secondStage();
  for (const u of g.team(1)) u.hp = 0;
  g.elapsed = 125;
  g.mission.tick(g, 1 / 60);
  assert.ok(!r.saved && !g.fast);
  Object.assign(g.team(0)[0], { x: r.signal.x, z: r.signal.z });
  g.mission.tick(g, 4);
  assert.ok(r.saved && g.fast);
  g.fast = false;
  g.tick(1 / 60);
  assert.ok(!g.fast);
});
test("02 a defended junction and a detachment at the signal can escort the last train", () => {
  const { g, r, until } = secondStage([2]);
  g.move(g.team(0), r.points);
  until(50);
  assert.ok(!r.eastSent && !r.lastSent);
  const armor = g.team(0).find((u) => u.type === 2)!;
  assert.ok(armor);
  g.move([armor], r.signal);
  until(61);
  assert.equal(r.whistles, 1);
  assert.ok(r.eastSent && !r.lastSent);
  until(121);
  assert.ok(r.lastSent);
  until(181);
  assert.equal(r.whistles, 2);
  assert.equal(g.result, "勝利");
  assert.equal(sortieReport(g).secondary, true);
  assert.match(r.epilogue, /青信号/);
});

function thirdStage(extra = [1]) {
  const stage = campaign[2],
    g = new Game(stage, [...stage.preset, ...extra]);
  const r = g.mission.crossroads!;
  let seed = 1;
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const until = (seconds: number) => {
    while (!g.result && g.elapsed + 1e-8 < seconds) g.tick(1 / 60);
  };
  return { stage, g, r, until };
}
test("03 equipment, named sites and three briefing paths are reachable", async () => {
  const { stage, g, r } = thirdStage();
  validate(stage);
  assert.equal(stage.budget - cost(stage.preset), 250);
  assert.ok(validRoster(stage, [...stage.preset, 2, 0]));
  assert.ok(!validRoster(stage, [...stage.preset, 1, 7]));
  assert.ok(!validRoster(stage, [...stage.preset, 3]));
  assert.deepEqual(g.team(1).map(cell), r.positions);
  assert.deepEqual(
    r.detachment(g).map((u) => u.type),
    [7, 0],
  );
  const [a, b] = r.zones;
  assert.ok(g.world.surface(a) - g.world.surface(b) > 25);
  for (const z of r.zones) {
    for (const i of z.post!)
      assert.ok(!g.world.pass(i, "foot") && !g.world.tiles[i].road);
    for (const u of g.team(0))
      assert.ok(g.world.path(u, z, u.d.mode, u.d.size));
  }
  const { operations, forecast } = await import("../src/operation.ts");
  assert.equal(forecast(g.world, operations[2]).length, 3);
});
test("03 hedgerow openings follow the eastern infantry path at both field boundaries", () => {
  const { g } = thirdStage();
  const { footpaths, tiles } = g.world;
  const { field, footDistance } = footpathField(2048, footpaths);
  const crossings = footpaths.flat().filter((p) => tiles[cell(p)].hedge);
  assert.ok(crossings.length >= 2);
  for (const { x, z } of crossings) {
    assert.ok(footDistance(x, z) < 0.5);
    assert.ok(footDistance(x - 6, z) > 3.9);
    assert.ok(footDistance(x + 6, z) > 3.9);
    const pixel = z * 2 * 2048 + x * 2;
    assert.equal(footDistance(x, z), field[pixel * 4 + 1] / 64);
  }
});

test("03 the eastern hedge stops sight and vehicles, while infantry can cross directly", () => {
  const { g } = thirdStage(),
    w = g.world;
  const start = center(36 * 64 + 45),
    end = center(42 * 64 + 45);
  const short = w.path(start, end, "foot")!;
  assert.ok(short.some((p) => w.tiles[cell(p)].hedge));
  for (const m of ["wheel", "armor", "track"]) {
    const path = w.path(start, end, m)!;
    assert.ok(path.length > short.length * 2);
    assert.ok(path.every((p) => !w.tiles[cell(p)].hedge));
  }
  const observer = g.team(0)[0];
  Object.assign(observer, start, { y: 9 });
  assert.ok(!g.clear(observer, { ...end, y: 9 }));
});
test("03 two different friendly flags need living infantry, and contested sites stop paying", () => {
  const { g, r } = thirdStage();
  const [a, b] = r.zones,
    [first, second, scout] = g.team(0);
  const enter = (u: typeof first, z: typeof a) =>
    Object.assign(u, { x: z.x, z: z.z });
  enter(first, a);
  enter(second, a);
  enter(scout, b);
  g.mission.tick(g, 4);
  assert.equal(r.income(0), 2);
  assert.equal(r.defended(g), 1);
  g.mission.tick(g, 4);
  assert.equal(r.income(0), 3);
  assert.ok(!g.mission.bonus(g));
  enter(second, b);
  g.mission.tick(g, 1);
  assert.equal(r.income(0), 4);
  assert.ok(g.mission.bonus(g));
  enter(g.team(1)[0], a);
  g.fast = true;
  g.tick(1 / 60);
  assert.equal(r.income(0), 2);
  assert.equal(g.fast, false);
  first.hp = 0;
  assert.ok(!g.mission.bonus(g));
});
test("03 the northern tank moves first and the reserve only commits at 400", () => {
  const { g, r } = thirdStage();
  const [tank, armor, reserve, scout] = g.team(1);
  r.cpu(g);
  assert.ok(tank.path.length && !armor.path.length && !scout.path.length);
  r.zones[1].owner = 0;
  g.fast = true;
  r.cpu(g);
  assert.ok(r.east && !g.fast && armor.path.length && scout.path.length);
  r.zones[2].owner = 1;
  r.zones[2].income = 2;
  g.mission.points[0] = 220;
  g.fast = true;
  r.cpu(g);
  assert.ok(!g.fast && r.counter && dist(scout.goal, r.zones[1]) < 1);
  g.mission.points[0] = 399.9;
  r.cpu(g);
  assert.ok(!reserve.path.length);
  g.mission.points[0] = 400;
  g.fast = true;
  r.cpu(g);
  assert.ok(!g.fast && reserve.path.length && r.reserve);
});
test("03 central concentration loses on points, splitting across the flanks wins by score", () => {
  const centre = thirdStage();
  centre.g.move(centre.g.team(0), centre.r.zones[1]);
  centre.until(301);
  assert.equal(centre.g.result, "敗北");
  assert.ok(centre.g.mission.points[1] >= 500 - 1e-7);
  const { g, r, until } = thirdStage([2, 0]);
  g.move(g.team(0), r.zones[2]);
  g.move(r.detachment(g), r.zones[0]);
  until(301);
  assert.equal(g.result, "勝利");
  assert.ok(g.mission.points[0] >= 500 - 1e-7);
  assert.ok(!r.millSafe);
  assert.match(r.epilogue, /裏道/);
});
test("03 elimination, timeout and ties use the control rules, with the mill route when secure", () => {
  const { g, r } = thirdStage();
  r.zones[1].owner = 0;
  for (const u of g.team(1)) u.hp = 0;
  g.mission.tick(g, 1 / 60);
  assert.equal(g.result, "勝利");
  assert.match(r.epilogue, /北部病院/);
  for (const [points, result] of [
    [3, "勝利"],
    [2, "引き分け"],
    [1, "敗北"],
  ] as const) {
    const { g } = thirdStage();
    g.elapsed = g.stage.time;
    g.mission.points = [points, 2];
    g.mission.tick(g, 1 / 60);
    assert.equal(g.result, result);
  }
});

const savedView: BattleView = {
  x: 400,
  z: 501,
  span: 350,
  angle: 0.25,
  selected: [0],
  groups: [[0, 1], [], []],
  elevation: true,
  mapHidden: true,
  range: "sight",
};
test("retired battles cannot be restored into the campaign", () => {
  for (const stage of trials) {
    const g = new Game(stage, stage.preset);
    const raw = encodeBattle(g, g.team(0).map(cell), savedView);
    assert.throws(() => restoreBattle(raw), /ステージと一致/);
  }
});
test("autosaves restore all missions and preserve the following simulation ticks", () => {
  for (const [index, stage] of campaign.entries()) {
    const g = new Game(stage, stage.preset);
    const planned = g.team(0).map(g.world.cell);
    g.move(g.team(0), g.mission.zones[0]);
    const run = (game: Game, n: number) => {
      game.roll = seededRoll(456);
      for (let i = 0; i < n; i++) {
        game.paused = false;
        game.tick(1 / 60);
      }
    };
    run(g, 600);
    const save = (game: Game) => encodeBattle(game, planned, savedView);
    const raw = save(g);
    const {
      game: h,
      selected,
      groups,
      view,
      index: restoredIndex,
    } = restoreBattle(raw);
    assert.equal(restoredIndex, index);
    assert.ok(h.paused);
    assert.equal([...selected][0], h.all[0]);
    assert.equal(groups[0][1], h.all[1]);
    assert.deepEqual(view, savedView);
    assert.deepEqual(JSON.parse(save(h)), JSON.parse(raw), stage.name);
    if (h.mission.transport)
      assert.equal(h.mission.transport, h.all[stage.preset.length]);
    if (h.mission.railway)
      assert.equal(h.mission.railway.signal, h.mission.zones[1]);
    if (h.mission.crossroads)
      assert.equal(h.mission.crossroads.zones, h.mission.zones);
    run(g, 1200);
    run(h, 1200);
    assert.deepEqual(JSON.parse(save(h)), JSON.parse(save(g)), stage.name);
  }
});
test("autosaves preserve record carrier, reinforcements and the repaired patrol", () => {
  const { g, rescue: r, approach, until } = firstStage();
  const cells = g.team(0).map(cell);
  approach();
  until(() => r.repaired, 25);
  g.move(g.team(0), r.post);
  until(() => r.recovered, 75);
  const save = JSON.parse(encodeBattle(g, cells, savedView));
  // Old saves kept the previous place names and a status on the stranded car.
  ["修理完了", "哨所", "帰投点"].forEach(
    (label, i) => (save.zones[i].label = label),
  );
  const { game: h } = restoreBattle(JSON.stringify(save));
  assert.deepEqual(
    h.mission.zones.map((z) => z.label),
    [r.junction.label, "監視所", "南の基地"],
  );
  const restored = h.mission.rescue!;
  assert.equal(restored.carrier, h.all[r.carrier!.id]);
  assert.equal(restored.car, h.all[r.car.id]);
  assert.deepEqual(restored.checkpoint(), r.checkpoint());
  assert.equal(restored.post, h.mission.zones[1]);
});
test("autosaves keep in-flight shots, priority targets and objective progress", () => {
  const { g, r } = thirdStage([1]);
  const cells = g.team(0).map(cell);
  g.move(g.team(0), r.zones[1]);
  for (let i = 0; i < 60 * 80 && !g.shots.length; i++) g.tick(1 / 60);
  assert.ok(g.shots.length);
  const ally = g.team(0)[0],
    enemy = g.team(1)[0];
  ally.target = enemy;
  enemy.target = ally;
  r.zones[0].owner = 0;
  g.mission.points[0] = 401;
  r.cpu(g);
  const raw = encodeBattle(g, cells, savedView);
  const { game: h } = restoreBattle(raw);
  assert.equal(h.shots[0].from, h.all[g.shots[0].from.id]);
  assert.equal(h.all[ally.id].target, h.all[enemy.id]);
  assert.equal(h.all[enemy.id].target, h.all[ally.id]);
  assert.equal(h.mission.points[0], 401);
  assert.equal(h.mission.crossroads!.reserve, r.reserve);
  assert.throws(() => restoreBattle("broken"));
  assert.throws(() =>
    restoreBattle(JSON.stringify({ ...JSON.parse(raw), version: -1 })),
  );
  const bad = JSON.parse(raw);
  bad.units[0].target = 999;
  assert.throws(() => restoreBattle(JSON.stringify(bad)));
});

function fourthStage() {
  const stage = campaign[3];
  const g = new Game(stage, [...stage.preset, 1]);
  g.roll = seededRoll(1);
  const r = g.mission.evacuation!;
  const until = (check: () => boolean, maxSeconds: number) => {
    for (let i = 0; i < 60 * maxSeconds && !check() && !g.result; i++)
      g.tick(1 / 60);
    assert.ok(check(), g.elapsed + " " + g.mission.reason);
  };
  return { g, r, until };
}

test("04 has two traversable crossings, separate clinics and four forecast routes", async () => {
  const { forecast, operations } = await import("../src/operation.ts");
  const { g, r } = fourthStage();
  assert.equal(g.stage.budget - cost(g.stage.preset), 300);
  assert.equal(g.stage.time, 780);
  assert.deepEqual(
    g.team(1).map((u) => u.type),
    [1, 7, 1, 7, 2, 2, 5],
  );
  assert.deepEqual(
    r.wing(g, 0).map((u) => u.type),
    [7, 1],
  );
  assert.deepEqual(
    r.wing(g, 1).map((u) => u.type),
    [7, 2, 1],
  );
  assert.equal(forecast(g.world, operations[3]).length, 4);
  assert.deepEqual(
    [...new Set(g.world.tiles.filter((t) => t.bridge).map((t) => t.z))],
    [29, 49],
  );
  for (const z of r.zones) {
    assert.ok(g.world.mainRegion("wheel").has(cell(z)));
    for (const k of z.post ?? [])
      assert.ok(
        !g.world.tiles[k].road &&
          !g.world.tiles[k].water &&
          !g.world.pass(k, "foot"),
      );
  }
  for (const u of g.team(0))
    assert.ok(u.x < 512 && !g.world.tiles[cell(u)].water);
});

test("04 the south exit stays open and the valley buildings sit on level ground", () => {
  const { g, r } = fourthStage();
  const w = g.world;
  const exit = r.zones[3];
  assert.ok(exit.post?.length === 2);
  for (const x of [26, 27]) {
    const i = 55 * w.grid + x;
    assert.ok(w.tiles[i].road && w.pass(i, "wheel"));
  }
  const revisit = campaign.find((s) => s.en === "14B")!;
  const old = new Game(revisit, revisit.preset).mission.zones;
  for (const i of [0, 1]) assert.deepEqual(r.zones[i].post, old[i].post);
  for (const z of [r.zones[0], r.zones[1], exit]) {
    const floor = w.surface(w.center(z.post![0]));
    for (const k of z.post!) {
      const p = w.center(k);
      for (const dx of [-step / 2, step / 2])
        for (const dz of [-step / 2, step / 2])
          assert.equal(w.surface({ x: p.x + dx, z: p.z + dz }), floor);
    }
  }
});

test("04 each clinic needs contact even after elimination, and a parked ambulance can resume after a save", () => {
  const { g, r, until } = fourthStage();
  const cells = g.team(0).map(cell);
  for (const u of g.team(1)) u.hp = 0;
  g.tick(1 / 60);
  assert.ok(!g.result && r.cars.every((u) => !u.hp));
  g.move(g.team(0), r.zones[0]);
  until(() => r.canPark, 160);
  assert.equal(r.cars[1].hp, 0);
  assert.ok(
    g.team(0, true).includes(r.cars[0]) && !g.team(0).includes(r.cars[0]),
  );
  r.park(g);
  const raw = encodeBattle(g, cells, savedView);
  const h = restoreBattle(raw).game;
  const e = h.mission.evacuation!;
  const [a, b] = e.cars;
  assert.ok(e.parking && !a.waiting);
  assert.equal(a, h.all[a.id]);
  h.paused = false;
  for (let n = 0; n < 60 * 70 && !a.waiting; n++) h.tick(1 / 60);
  assert.ok(a.waiting && dist(a, center(39 * 64 + 12)) < 11);
  const stopped = cell(a);
  for (let n = 0; n < 300; n++) h.tick(1 / 60);
  assert.equal(cell(a), stopped);
  a.waiting = false;
  // Order the southern crossing explicitly. A direct A-to-B order can
  // capture the central bridge in transit, even without a separate order.
  h.move(h.team(0), center(49 * 64 + 19));
  h.move(h.team(0), center(49 * 64 + 45), true);
  h.move(h.team(0), e.zones[1], true);
  let crossed = false;
  for (let n = 0; n < 60 * 360 && !h.result; n++) {
    h.tick(1 / 60);
    if (b.hp && h.world.tiles[cell(b)].bridge) {
      assert.equal(h.world.tiles[cell(b)].z, 49);
      crossed = true;
    }
  }
  assert.ok(crossed);
  assert.equal(h.result, "勝利");
  assert.equal(e.count, 2);
  assert.equal(sortieReport(h).sides[0].lost, 0);
  assert.ok(!h.mission.bonus(h));
});

test("04 losing the bridge breaks the bonus even if recaptured, and either ambulance loss ends the mission", () => {
  for (const i of [0, 1]) {
    const { g, r } = fourthStage();
    const [a, b, bridge, home] = r.zones;
    const team = g.team(0),
      enemy = g.team(1);
    const move = (u: (typeof team)[number], p: typeof a) =>
      Object.assign(u, { x: p.x, z: p.z });
    move(team[0], bridge);
    r.tick(g, 4);
    assert.equal(bridge.owner, 0);
    assert.ok(g.mission.bonus(g));
    move(team[0], home);
    move(enemy[0], bridge);
    r.tick(g, 8);
    assert.equal(bridge.owner, 1);
    move(enemy[0], home);
    move(team[0], bridge);
    r.tick(g, 4);
    assert.equal(bridge.owner, 0);
    assert.ok(!g.mission.bonus(g));
    move(team[1], i ? b : a);
    r.tick(g, 1 / 60);
    assert.ok(r.cars[i].hp);
    r.cars[i].hp = 0;
    r.tick(g, 1 / 60);
    assert.equal(g.result, "敗北");
    assert.ok(g.mission.reason.includes(r.cars[i].d.name));
  }
});

test("04 escort both vans from the west via the central bridge for a major victory", () => {
  const { g, r, until } = fourthStage();
  const [a, b, bridge] = r.zones;
  g.move(g.team(0), a);
  until(() => r.response, 165);
  g.move(g.team(0), bridge);
  until(() => r.held, 140);
  g.move(
    g.team(0).filter((u) => u.id !== 0),
    b,
  );
  until(() => !!g.result, 300);
  assert.equal(r.count, 2);
  assert.equal(sortieReport(g).grade, "大勝");
});

function fifthStage(extra = [1]) {
  const stage = campaign[4];
  const g = new Game(stage, [...stage.preset, ...extra]);
  g.roll = seededRoll(121);
  const r = g.mission.broadcast!;
  return { g, r };
}

test("05 has two vehicle approaches, a shorter forest crossing and three enemy routes", async () => {
  const { forecast, operations } = await import("../src/operation.ts");
  const { g, r } = fifthStage([3, 2]);
  const w = g.world;
  assert.equal(g.stage.budget - cost(g.stage.preset), 250);
  assert.equal(g.stage.time, 720);
  assert.deepEqual(
    r.squad(g, false).map((u) => u.type),
    [7, 0, 2, 3],
  );
  assert.deepEqual(
    r.squad(g, true).map((u) => u.type),
    [1, 5, 2],
  );
  assert.equal(forecast(w, operations[4]).length, 3);
  for (const z of g.mission.zones) {
    assert.ok(w.mainRegion("wheel").has(cell(z)));
    for (const k of z.post!) {
      assert.ok(!w.tiles[k].road && !w.tiles[k].trail && !w.pass(k, "foot"));
    }
  }
  for (const p of r.landmarks) assert.ok(!w.tiles[p.cell].trail);
  const detour = (mode: string) =>
    Math.max(...w.path(r.west, r.east, mode, 2)!.map((p) => p.z)) / step;
  assert.ok(detour("foot") < 44);
  for (const mode of ["wheel", "track"]) assert.ok(detour(mode) > 47);
});

test("05 only ground units capture, a second relay prevents interruption, and airtime resumes after reload", () => {
  const { g, r } = fifthStage([3]);
  const cells = g.team(0).map(cell);
  const [foot, scout, , , , drone] = g.team(0);
  const [first, second] = g.team(1);
  const move = (u: typeof foot, p: typeof r.west) => {
    u.x = p.x;
    u.z = p.z;
  };
  const stepMission = (n: number) => {
    for (let i = 0; i < n * 60; i++) g.mission.tick(g, 1 / 60);
  };
  move(drone, r.east);
  stepMission(10);
  assert.equal(r.seconds, 0);
  move(foot, r.west);
  move(scout, r.east);
  stepMission(4);
  assert.equal(r.west.owner, 0);
  assert.equal(r.east.owner, -1);
  stepMission(4);
  assert.equal(r.east.owner, 0);
  move(first, r.west);
  stepMission(3);
  assert.ok(r.live && !r.interrupted);
  assert.equal(Math.floor(r.seconds), 7);
  move(second, r.east);
  const before = r.seconds;
  stepMission(4);
  assert.equal(r.seconds, before);
  assert.ok(r.interrupted && !r.live);
  const h = restoreBattle(encodeBattle(g, cells, savedView)).game;
  const restored = h.mission.broadcast!;
  assert.deepEqual(restored.checkpoint(), r.checkpoint());
  for (const u of h.team(1)) u.hp = 0;
  h.mission.tick(h, 1 / 60);
  assert.ok(restored.live);
  assert.equal(h.result, "");
  for (let i = 0; i < 120 * 60 && !h.result; i++) h.mission.tick(h, 1 / 60);
  assert.equal(h.result, "勝利");
  assert.equal(restored.seconds, 120);
  assert.ok(!sortieReport(h).secondary);
});

test("05 enemy presence silences the transmitter and only 20 consecutive seconds alone take it", () => {
  const { g, r } = fifthStage();
  const [ally] = g.team(0),
    [enemy] = g.team(1);
  for (const u of g.team(0)) u.z += 70;
  r.west.owner = 0;
  g.mission.tick(g, 1);
  enemy.x = r.transmitter.x;
  enemy.z = r.transmitter.z;
  for (let i = 0; i < 19; i++) g.mission.tick(g, 1);
  assert.equal(r.transmitter.progress, 19);
  assert.ok(r.interrupted);
  ally.x = enemy.x;
  ally.z = enemy.z;
  g.mission.tick(g, 1);
  assert.equal(r.transmitter.progress, 0);
  assert.equal(r.seconds, 1);
  ally.z -= 100;
  for (let i = 0; i < 19; i++) g.mission.tick(g, 1);
  assert.equal(g.result, "");
  g.mission.tick(g, 1);
  assert.equal(g.result, "敗北");
  assert.match(g.mission.reason, /送信所/);
});

test("05 destroying the attackers alone does not win, and the deadline still applies", () => {
  const { g } = fifthStage();
  for (const u of g.team(1)) u.hp = 0;
  g.mission.tick(g, 1);
  assert.equal(g.result, "");
  g.elapsed = g.stage.time;
  g.mission.tick(g, 1);
  assert.equal(g.result, "敗北");
  assert.match(g.mission.reason, /時間切れ/);
});

test("05 sending the forward squad west and guarding the transmitter survives the scripted raid", () => {
  const { g, r } = fifthStage();
  g.move(r.squad(g, false), r.west);
  g.move(r.squad(g, true), r.transmitter);
  for (let i = 0; i < 60 * 240 && !g.result; i++) g.tick(1 / 60);
  assert.ok(r.counter && r.raid);
  assert.equal(g.result, "勝利");
});

test("05 the quarry reserve waits for the raid, including after reload, and targets the active route", () => {
  for (const west of [true, false]) {
    const { g, r } = fifthStage();
    const planned = g.team(0).map(cell);
    r.cpu(g);
    const reserve = g.team(1)[1];
    const original = cell(reserve.goal);
    (west ? r.west : r.east).owner = 0;
    r.seconds = 1;
    r.cpu(g);
    assert.equal(cell(reserve.goal) === original, west);
    r.seconds = 59;
    r.cpu(g);
    assert.ok(!r.raid);
    const h = restoreBattle(encodeBattle(g, planned, savedView)).game;
    const radio = h.mission.broadcast!;
    radio.seconds = 60;
    radio.cpu(h);
    assert.ok(radio.raid);
    const [, infantry, , tank, , car] = h.team(1);
    assert.equal(
      cell(infantry.goal),
      cell(west ? radio.west : radio.transmitter),
    );
    assert.equal(cell(car.goal), cell(radio.transmitter));
    if (west) assert.equal(cell(tank.goal), cell(radio.transmitter));
  }
});

function sixthStage(extra: number[] = [1]) {
  const s = campaign[5],
    g = new Game(s, [...s.preset, ...extra]);
  g.roll = seededRoll(1);
  const r = g.mission.estuary!,
    truck = g.mission.transport!;
  const guards = g.team(0).filter((u) => u !== truck && u.d.mode !== "boat");
  return {
    g,
    r,
    truck,
    guards,
    run: (seconds: number) => {
      for (let i = 0; i < seconds * 60 && !g.result; i++) g.tick(1 / 60);
    },
  };
}

test("06 both road choices cross the bridge and the river patrol stays afloat", async () => {
  const { g, r, truck } = sixthStage([4, 2]);
  const w = g.world;
  const { forecast, operations } = await import("../src/operation.ts");
  const arrows = forecast(w, operations[5]);
  assert.equal(arrows.length, 3);
  assert.ok(arrows[2].every((p) => w.boatFits(p)));
  assert.ok(arrows[2].some((p) => w.tiles[cell(p)].bridge));
  const boats = g.all.filter((u) => u.d.mode === "boat");
  assert.equal(boats.length, 3);
  assert.ok(boats.every((u) => w.boatFits(u)));
  assert.ok(!w.path(boats[0], r.ridge, "boat"));
  for (const route of ["coast", "inland"] as const) {
    r.send(g, route);
    assert.ok(truck.path.some((p) => cell(p) === cell(r[route])));
    assert.ok(truck.path.some((p) => w.tiles[cell(p)].bridge));
    assert.ok(truck.path.every((p) => w.pass(cell(p), "wheel")));
    assert.equal(cell(truck.goal), cell(r.zones[1]));
  }
  const inlandLength = truck.path.length;
  r.send(g, "coast");
  assert.ok(truck.path.length < inlandLength);
  g.move([boats[0]], center(36 * 64 + 31));
  for (let i = 0; i < 60 * 45; i++) {
    g.tick(1 / 60);
    for (const u of boats) assert.ok(w.boatFits(u));
  }
});

test("06 a scout on the crest spots a tank on the northern track before being seen, with dead ground behind", () => {
  const { g, r } = sixthStage();
  const scout = g.team(0).find((u) => u.type === 0)!,
    tank = g.team(1).find((u) => u.type === 1)!;
  for (const u of g.all) if (u !== scout && u !== tank) u.hp = 0;
  Object.assign(scout, r.ridge);
  scout.y = g.alt(scout);
  Object.assign(tank, center(21 * 64 + 42));
  tank.y = g.alt(tank);
  assert.ok(g.world.tiles[cell(tank)].trail);
  assert.ok(scout.y - tank.y > 30 && dist(scout, tank) > scout.d.sight);
  g.scan();
  assert.ok(tank.seen && !scout.seen);
  Object.assign(tank, center(44 * 64 + 39));
  tank.y = g.alt(tank);
  g.scan();
  assert.ok(dist(scout, tank) < scout.d.sight && !tank.seen);
});

test("06 a rush loses the truck, but an unopposed truck still needs orders and cannot take the checkpoint", () => {
  const rush = sixthStage();
  rush.r.send(rush.g, "coast");
  rush.run(60);
  assert.equal(rush.g.result, "敗北");
  assert.equal(rush.truck.hp, 0);
  const { g, r, truck, run } = sixthStage();
  for (const enemy of g.team(1)) enemy.hp = 0;
  g.move([truck], r.zones[0]);
  run(60);
  assert.equal(g.result, "");
  assert.equal(r.zones[0].owner, -1);
  g.elapsed = g.stage.time - 0.01;
  run(1);
  assert.equal(g.result, "敗北");
});

test("06 a bridge crossing launches the reserve and reload keeps the selected road and the live checkpoint", () => {
  const { g, r, truck, guards, run } = sixthStage();
  const planned = g.team(0).map(cell);
  g.move(guards, r.ridge);
  run(55);
  g.move(guards, r.zones[0]);
  run(35);
  assert.equal(r.crossing, false);
  r.send(g, "inland");
  run(43);
  assert.ok(r.crossing && truck.path.length > 0);
  const h = restoreBattle(encodeBattle(g, planned, savedView)).game;
  assert.ok(h.mission.estuary!.crossing);
  assert.deepEqual(
    h.mission.transport!.path,
    truck.path.map(({ x, z }) => ({ x, z })),
  );
  h.paused = false;
  h.roll = seededRoll(1);
  for (let i = 0; i < 60 * 100 && !h.result; i++) h.tick(1 / 60);
  assert.equal(h.result, "勝利");
  assert.ok(h.mission.bonus(h));
  const enemy = h.all.find((u) => u.side && u.type === 2)!;
  Object.assign(enemy, { ...center(32 * 64 + 38), hp: 10 });
  h.mission.tick(h, 1 / 60);
  assert.ok(!h.mission.bonus(h));
});

function seventhStage(extra: number[] = [1]) {
  const stage = campaign[6];
  const g = new Game(stage, [...stage.preset, ...extra]);
  return { g, p: g.mission.polder!, m: g.mission, w: g.world };
}

test("07 the two banks, reserve, guard and patrol deploy once and the levee screens the southern slope", async () => {
  const { g, p, w } = seventhStage([4, 4, 7]);
  assert.equal(g.stage.budget - cost(g.stage.preset), 320);
  assert.equal(g.stage.preset.length, 12);
  assert.equal(g.team(1).length, 30);
  assert.deepEqual(g.team(1).map(g.world.cell), p.positions);
  assert.equal(g.team(0).filter((u) => u.d.mode === "boat").length, 2);
  assert.ok(w.tiles.every((t) => !t.bridge));
  assert.ok([...w.stations].every((i) => !w.tiles[i].water));
  const { forecast, operations } = await import("../src/operation.ts");
  const routes = forecast(w, operations[6]);
  assert.equal(routes.length, 6);
  for (const path of routes.slice(4))
    assert.ok(path.every((q) => w.boatFits(q)));
  const at = (x: number, z: number) => g.world.center(z * w.grid + x);
  for (const x of [15, 23])
    assert.ok(!w.pass(g.world.cell(at(x, 34)), "track"));
  assert.ok(w.pass(g.world.cell(at(19, 34)), "track"));
  const [a, b] = g.team(0);
  Object.assign(a, at(21, 40));
  a.y = g.alt(a);
  for (const row of [46, 54]) {
    Object.assign(b, at(21, row));
    b.y = g.alt(b);
    assert.equal(g.clear(a, b), row === 46);
  }
});

test("07 the eastern infantry cross on foot and vehicles detour past the end of the channel", () => {
  const { g, p, w } = seventhStage();
  const east = p.detachment(g, true);
  const foot = east.filter((u) => u.type === 7);
  const road = east.filter((u) => u.type === 1);
  g.move(foot, p.zones[1]);
  g.move(road, p.zones[1]);
  const deck = 55 * w.grid + 68;
  for (const mode of ["wheel", "armor", "track", "deploy", "boat"])
    assert.ok(!w.pass(deck, mode));
  assert.ok(
    road.every(
      (u) =>
        u.path.some((q) => q.x > 84 * 16) &&
        u.path.every((q) => !w.tiles[g.world.cell(q)].water),
    ),
  );
  assert.equal(foot.length, 2);
  const crossed = new Set();
  for (let i = 0; i < 75 * 60; i++) {
    g.tick(1 / 60);
    for (const u of foot)
      if (g.world.cell(u) === deck) {
        assert.ok(!u.mounted);
        crossed.add(u);
      }
  }
  assert.equal(crossed.size, 2);
});

test("07 first bank taken commits only the five reserves, even after a reload", () => {
  for (const side of [0, 1]) {
    const { g, p, m } = seventhStage();
    const planned = g.team(0).map(g.world.cell);
    const guards = g.team(1).slice(14, 17),
      reserve = g.team(1).slice(17, 22);
    g.cpu();
    assert.ok(reserve.every((u) => !u.path.length));
    const foot = g.team(0)[0];
    Object.assign(foot, p.zones[side]);
    m.tick(g, 4);
    assert.equal(p.flank, side);
    g.cpu();
    assert.ok(reserve.every((u) => dist(u.goal, p.zones[side]) < 56));
    assert.ok(guards.every((u) => !u.path.length));
    Object.assign(foot, p.zones[1 - side]);
    m.tick(g, 4);
    const restored = restoreBattle(encodeBattle(g, planned, savedView)).game;
    assert.equal(restored.mission.polder!.flank, side);
    assert.equal(restored.team(1).length, 30);
  }
});

test("07 contested sites stop scoring, break a hold, and cannot undo a completed hold", () => {
  const { g, m, p } = seventhStage([4]);
  const planned = g.team(0).map(g.world.cell);
  const [west, east, north] = p.zones;
  const enemies = g.team(1);
  for (const u of enemies)
    Object.assign(u, g.world.center(24 * g.world.grid + 19));
  for (const u of g.team(0).filter((u) => ["air", "boat"].includes(u.d.mode)))
    Object.assign(u, east);
  west.owner = 0;
  m.tick(g, 10);
  assert.equal(east.owner, -1);
  assert.equal(p.income(0), 0);
  east.owner = 0;
  m.tick(g, 1);
  assert.deepEqual(m.points, [1, 0]);
  north.owner = 0;
  m.tick(g, 20);
  assert.equal(p.held, 20);
  assert.deepEqual(m.points, [81, 0]);
  const restored = restoreBattle(encodeBattle(g, planned, savedView)).game;
  assert.equal(restored.mission.polder!.held, 20);
  Object.assign(enemies[0], west);
  m.tick(g, 1);
  assert.equal(p.held, 0);
  assert.equal(p.income(0), 1);
  Object.assign(g.team(0)[0], west);
  m.tick(g, 1);
  assert.ok(west.contested);
  assert.equal(p.income(0), 1);
  Object.assign(enemies[0], g.world.center(24 * g.world.grid + 19));
  m.tick(g, 29);
  assert.ok(!m.bonus(g));
  m.tick(g, 1);
  assert.ok(m.bonus(g));
  Object.assign(enemies[0], west);
  m.tick(g, 1);
  assert.ok(m.bonus(g));
});

test("07 both sides can win on points or annihilation and an equal score at timeout is a draw", () => {
  for (const side of [0, 1]) {
    const { g, m } = seventhStage();
    for (const u of g.team(1))
      Object.assign(u, g.world.center(24 * g.world.grid + 19));
    m.zones.forEach((z) => (z.owner = side));
    m.points[side] = 296;
    m.tick(g, 1);
    assert.equal(g.result, side ? "敗北" : "勝利");
    const b = seventhStage().g;
    b.team(1 - side).forEach((u) => (u.hp = 0));
    b.mission.tick(b, 1);
    assert.equal(b.result, side ? "敗北" : "勝利");
  }
  for (const [points, result] of [
    [25, "勝利"],
    [24, "引き分け"],
    [23, "敗北"],
  ] as const) {
    const { g, m } = seventhStage();
    g.elapsed = g.stage.time;
    m.points = [points, 24];
    m.tick(g, 1 / 60);
    assert.equal(g.result, result);
  }
});

function northernStage(number: number, extra: number[] = []) {
  const stage = campaign[number - 1],
    g = new Game(stage, [...stage.preset, ...extra]);
  const m = g.mission,
    n = m.north!,
    z = n.zones;
  return { stage, g, m, n, z, plan: g.team(0).map(g.world.cell) };
}

test("08–10 fixed columns, budgets, route previews and objective buildings match each battlefield", async () => {
  const { forecast, operations } = await import("../src/operation.ts");
  for (const [id, budget, routes] of [
    [8, 360, 3],
    [9, 420, 3],
    [10, 500, 2],
  ]) {
    const { g, n, stage } = northernStage(id);
    assert.equal(stage.preset.length, id * 2 - 2);
    assert.equal(stage.budget - cost(stage.preset), budget);
    assert.equal(cost(stage.fixed), stage.cpu);
    assert.equal(n.positions.length, stage.preset.length * 2.5);
    assert.deepEqual(g.team(1).map(g.world.cell), n.positions);
    assert.equal(forecast(g.world, operations[id - 1]).length, routes);
    assert.ok(
      [...g.world.stations].every(
        (i) => !g.world.tiles[i].water && !g.world.tiles[i].road,
      ),
    );
    g.elapsed = stage.time;
    g.mission.tick(g, 1 / 60);
    assert.equal(g.result, "敗北");
  }
});

test("08 and 10 require twenty uninterrupted seconds of enemy occupation to lose the base", () => {
  for (const id of [8, 10]) {
    const { g, n, m } = northernStage(id);
    const base = n.base!,
      safe = g.world.center(n.positions[0]);
    for (const u of g.team(0)) Object.assign(u, safe);
    Object.assign(g.team(1)[0], base);
    m.tick(g, 19);
    assert.equal(base.progress, 19);
    Object.assign(g.all[0], base);
    m.tick(g, 1);
    assert.equal(base.progress, 0);
    Object.assign(g.all[0], safe);
    m.tick(g, 19);
    assert.ok(!g.result);
    m.tick(g, 1);
    assert.equal(g.result, "敗北");
  }
});

test("08 the office or second tank activates the north once and the fifth tank ends combat", () => {
  for (const early of [false, true]) {
    const { g, n, m, z, plan } = northernStage(8);
    g.cpu();
    const tanks = g.team(1).filter((u) => u.type === 1);
    assert.equal(tanks.length, 5);
    tanks[0].hp = 0;
    if (early) Object.assign(g.all[0], z[1]);
    m.tick(g, 1);
    assert.equal(n.state.reserves, early);
    tanks[1].hp = 0;
    m.tick(g, 3);
    assert.ok(n.state.reserves);
    assert.equal(n.state.kills, 2);
    g.elapsed = 128;
    m.tick(g, 1 / 60);
    assert.ok(n.state.rear);
    const h = restoreBattle(encodeBattle(g, plan, savedView)).game;
    assert.deepEqual(h.mission.north!.state, n.state);
    h.team(1)
      .filter((u) => u.type === 1)
      .forEach((u) => (u.hp = 0));
    h.mission.tick(h, 1 / 60);
    assert.equal(h.result, "勝利");
    assert.equal(h.team(1).length, 30);
    assert.equal(h.mission.north!.bonus, early);
  }
});

test("09 the summit footbridges exclude vehicles and the hold pauses during a contest, resets after recapture", () => {
  const { g, n, m, z, plan } = northernStage(9);
  const [west, east, watch] = z;
  const crossing = (mode: "foot" | "track") =>
    g.world
      .path(west, east, mode, 3)!
      .filter((p) => g.world.tiles[g.world.cell(p)].footpath);
  assert.ok(crossing("foot").length > 5);
  assert.equal(crossing("track").length, 0);
  g.cpu();
  const [a, b] = g.team(0);
  Object.assign(a, west);
  m.tick(g, 4);
  assert.equal(n.state.first, 0);
  assert.ok(!n.state.reserves);
  Object.assign(b, east);
  m.tick(g, 4);
  assert.ok(n.state.reserves);
  m.tick(g, 20);
  const seconds = n.state.seconds;
  const enemy = g
    .team(1)
    .filter((u) => u.type === 7)
    .slice(0, 2);
  enemy.forEach((u) => Object.assign(u, west));
  m.tick(g, 30);
  assert.equal(n.state.seconds, seconds);
  Object.assign(a, g.world.center(plan[0]));
  m.tick(g, 4);
  assert.equal(n.state.seconds, 0);
  assert.ok(n.state.transferred[0]);
  assert.ok(dist(enemy[1].goal, east) < 56);
  for (const u of g.team(0))
    if (u !== b) Object.assign(u, g.world.center(n.positions[0]));
  enemy.forEach((u) => Object.assign(u, watch));
  m.tick(g, 4);
  assert.equal(n.bonus, false);
  enemy.forEach((u) => Object.assign(u, g.world.center(n.positions[0])));
  Object.assign(a, west);
  m.tick(g, 4);
  const h = restoreBattle(encodeBattle(g, plan, savedView)).game;
  assert.deepEqual(h.mission.north!.state, n.state);
  h.mission.tick(h, 59 - n.state.seconds);
  assert.ok(!h.result);
  h.mission.tick(h, 1);
  assert.equal(h.result, "勝利");
  assert.ok(!h.mission.north!.bonus);
});

test("10 only two fixed infantry can start across the river, recall survives reload and HQ requires an uncontested post", () => {
  const { g, n, stage } = northernStage(10, [7]);
  const [x, y] = n.landing!;
  assert.ok(!g.reposition(g.all[5], x));
  assert.ok(!g.reposition(g.all[stage.preset.length], x));
  assert.ok(g.reposition(g.all[0], x) && g.reposition(g.all[1], y));
  assert.ok(!g.reposition(g.all[2], x));
  assert.deepEqual(
    n.detachment(g, 2).map((u) => u.id),
    [0, 1],
  );
  const plan = g.team(0).map(g.world.cell),
    list = g.team(0).map((u) => u.type);
  const h = new Game(stage, list, plan),
    m = h.mission,
    [north, south, hq] = m.zones;
  h.cpu();
  for (const u of h.team(1)) Object.assign(u, g.world.center(n.positions[0]));
  Object.assign(h.all[0], south);
  Object.assign(h.all[1], hq);
  m.tick(h, 1);
  assert.ok(m.north!.state.recalled);
  assert.equal(hq.progress, 0);
  assert.ok(!m.north!.state.reserves);
  m.tick(h, 3);
  assert.equal(m.north!.state.first, 1);
  assert.equal(hq.progress, 6);
  Object.assign(h.team(1)[0], south);
  m.tick(h, 1);
  assert.equal(hq.progress, 6);
  const r = restoreBattle(encodeBattle(h, plan, savedView)).game;
  assert.deepEqual(r.mission.north!.state, m.north!.state);
  assert.equal(north.owner, 1);
  Object.assign(r.team(1)[0], g.world.center(n.positions[0]));
  r.mission.tick(r, 1);
  assert.equal(r.result, "勝利");
  assert.equal(r.mission.north!.bonus, false);
});

test("07–10 separate the local victory from the adjacent brigade's outcome", () => {
  for (const [stage, brigade, advance, retreat] of [
    [7, "第2旅団", /橋を渡った/, /橋を渡れず/],
    [8, "第6旅団", /峠を越えた/, /山を下りる/],
    [9, "第2旅団", /駅は無事/, /駅を離れて/],
    [10, "第6旅団", /街道を抜けて/, /南へ退く/],
  ] as const) {
    const mission = stage === 7 ? seventhStage().p : northernStage(stage).n;
    const [scene, report] = mission.epilogue(false).split("\n\n");
    const [majorScene, majorReport] = mission.epilogue(true).split("\n\n");
    assert.ok(scene && scene === majorScene);
    assert.ok(report.includes(brigade) && majorReport.includes(brigade));
    assert.match(report, retreat);
    assert.match(majorReport, advance);
  }
});

test("chapter three only branches on three successive major victories in 07–10", async () => {
  const { frontRoute, frontOrders } = await import("../src/north.ts");
  for (const [grades, route] of [
    [[3, 3, 3, 2], "B"],
    [[2, 3, 3, 3], "B"],
    [[3, 2, 3, 3], "A"],
    [[3, 3, 1, 3], "A"],
    [[2, 2, 2, 2], "A"],
  ] as const) {
    const stars = [3, 3, 3, 3, 3, 3, ...grades];
    assert.equal(frontRoute(stars), route);
    for (const major of [false, true]) {
      const orders = frontOrders(stars, major);
      assert.ok(orders.startsWith(route));
      assert.match(orders, route === "B" ? /北へ進め/ : /ノルン峠で敵を止めろ/);
    }
  }
});

test("10 both crossings carry vehicles and boats can navigate under them without going ashore", async () => {
  const { point } = await import("../src/north.ts");
  const { g } = northernStage(10, [4, 4, 4, 4]);
  const w = g.world;
  const water = w.path(point(83, 110), point(83, 19), "boat", 3)!;
  assert.ok(water.every((p) => w.tiles[g.world.cell(p)].water));
  assert.deepEqual(
    water
      .filter((p) => w.tiles[g.world.cell(p)].bridge)
      .map((p) => w.tiles[g.world.cell(p)].z),
    [99, 29],
  );
  for (const row of [29, 99]) {
    const road = w.path(point(72, row), point(96, row), "track", 3)!;
    assert.ok(road.some((p) => w.tiles[g.world.cell(p)].bridge));
    assert.ok(
      road.every(
        (p) =>
          !w.tiles[g.world.cell(p)].water ||
          (w.tiles[g.world.cell(p)].bridge &&
            w.tiles[g.world.cell(p)].z === row),
      ),
    );
  }
});

test("large stages balance two starts, including full rosters and water-only boats", () => {
  for (const [index, stage] of campaign.entries()) {
    const fixed = new Game(stage, stage.preset);
    if (!stage.deployment) {
      assert.deepEqual(fixed.deploymentAreas, [stage.zones[0]]);
      continue;
    }
    assert.equal(fixed.deploymentAreas.length, 2);
    for (const area of [0, 1])
      assert.equal(
        fixed.initialArea.filter((a) => a === area).length,
        Math.ceil((stage.preset.length - area) / 2),
      );
    for (const type of stage.available) {
      const list = [...stage.preset];
      while (cost(list) + units[type].cost <= stage.budget) list.push(type);
      const g = new Game(stage, list);
      const allies = g.team(0);
      for (const u of allies) {
        const i = g.world.cell(u);
        assert.ok(g.initialArea[u.id] >= 0);
        assert.ok(!g.world.stations.has(i));
        assert.equal(g.initialArea[u.id], g.areaOf(i));
        assert.equal(g.world.tiles[i].water, u.d.mode === "boat");
        assert.ok(g.world.mainRegion(u.d.mode).has(i));
        assert.ok(
          allies.every((v) => v === u || dist(u, v) >= step * Math.SQRT2),
        );
      }
      assert.deepEqual(
        g.team(1).map(g.world.cell),
        fixed.team(1).map(g.world.cell),
      );
    }
  }
});

test("changing starts changes battle shortcuts and survives movement, losses, reload and retry", () => {
  for (const stage of campaign.slice(6, 10)) {
    const g = new Game(stage, stage.preset);
    const [unit, other] = g.team(0);
    const east = (game: Game) =>
      (
        game.mission.polder?.detachment(game, true) ??
        game.mission.north!.detachment(game, 1)
      ).map((u) => u.id);
    assert.ok(!east(g).includes(unit.id));
    const newSpot = g.deploymentCells(unit).find((i) => g.areaOf(i) === 1)!;
    assert.ok(g.reposition(unit, newSpot));
    const plan = g.team(0).map(g.world.cell);
    assert.ok(east(g).includes(unit.id));
    const retry = new Game(stage, stage.preset, plan);
    assert.deepEqual(east(retry), east(g));
    Object.assign(unit, g.world.center(0));
    other.hp = 0;
    g.elapsed = 5;
    assert.ok(east(g).includes(unit.id));
    assert.ok(!east(g).includes(other.id));
    const saved = restoreBattle(encodeBattle(g, plan, savedView));
    assert.deepEqual(east(saved.game), east(g));
    assert.deepEqual(saved.planned, plan);
    assert.equal(g.world.cell(saved.game.all[unit.id]), 0);
  }
});

test("single-start autosaves preserve live positions and forward infantry when retry plans are split", () => {
  for (const stage of campaign.slice(6, 10)) {
    const old = new Game({ ...stage, deployment: undefined }, stage.preset);
    const landing = old.mission.north?.landing;
    if (landing) assert.ok(old.reposition(old.all[0], landing[0]));
    const plan = old.team(0).map(old.world.cell);
    old.elapsed = 10;
    const data = JSON.parse(encodeBattle(old, plan, savedView));
    delete data.splitDeployment;
    const { game, planned } = restoreBattle(JSON.stringify(data));
    assert.deepEqual(game.team(0).map(game.world.cell), plan);
    assert.equal(game.elapsed, 10);
    const retry = new Game(stage, stage.preset, planned);
    assert.ok(retry.initialArea.includes(0) && retry.initialArea.includes(1));
    if (landing) assert.deepEqual(retry.mission.north!.state.forward, [0]);
  }
});

test("deployment previews are reversible and each fixed group can change banks as a whole", () => {
  for (const s of campaign) {
    const g = new Game(s, s.preset);
    const d = new Deployment(g);
    const team = g.team(0);
    const original = team.map(g.world.cell);
    const enemies = g.team(1).map(g.world.cell);
    for (const i of g.deploymentAreas.keys()) {
      const wing = d.wing(i);
      d.select(wing);
      const area = g.deploymentAreas.length - i - 1;
      const target = areaCenter(g.deploymentAreas[area]);
      const moves = d.planner.plan(area, target)!;
      assert.equal(moves.size, wing.length);
      assert.deepEqual(team.map(g.world.cell), original);
      assert.ok(d.apply(moves));
      for (const u of team) {
        assert.equal(g.world.cell(u), moves.get(u) ?? original[u.id]);
        if (moves.has(u)) assert.equal(g.initialArea[u.id], area);
      }
      const plan = team.map(g.world.cell);
      const retry = new Game(s, s.preset, plan);
      assert.deepEqual(retry.team(0).map(g.world.cell), plan);
      assert.deepEqual(retry.initialArea, g.initialArea);
      assert.deepEqual(g.team(1).map(g.world.cell), enemies);
      d.undo();
      assert.deepEqual(team.map(g.world.cell), original);
      assert.ok(!d.canUndo);
    }
  }
});

test("deployment puts scouts and tanks ahead of infantry and support toward the closest enemy", () => {
  const s = campaign[4];
  const g = new Game(s, s.preset);
  const d = new Deployment(g);
  const p = areaCenter(g.deploymentAreas[0]);
  const enemy = g.team(1).sort((a, b) => dist(a, p) - dist(b, p))[0];
  const moves = d.planner.plan(0, p)!;
  const depth = (type: number) => {
    const pos = g.world.center(
      moves.get(g.team(0).find((u) => u.type === type)!)!,
    );
    return (pos.x - p.x) * (enemy.x - p.x) + (pos.z - p.z) * (enemy.z - p.z);
  };
  assert.ok(depth(0) >= depth(1) && depth(1) >= depth(2));
  assert.ok(depth(2) >= depth(7) && depth(7) >= depth(5));
  assert.ok(depth(0) > depth(5));
});

test("mixed groups reject dry placements, respect ferry limits, and undo multiple orders", () => {
  const s = campaign[9];
  const list = [...s.preset, 4, 4, 7];
  const g = new Game(s, list);
  const d = new Deployment(g);
  const team = g.team(0),
    original = team.map(g.world.cell);
  const [a, b, c] = team;
  const boats = team.filter((u) => u.d.mode === "boat");
  d.select(boats);
  d.select([a, b, c], true);
  d.select([c], true);
  assert.equal(d.selected.size, 4);
  assert.equal(d.planner.plan(0, areaCenter(g.deploymentAreas[0])), undefined);
  const moves = d.planner.plan(1, areaCenter(g.deploymentAreas[1]))!;
  assert.ok(d.apply(moves));
  for (const [u, i] of moves)
    assert.equal(g.world.tiles[i].water, u.d.mode === "boat");
  const moved = team.map(g.world.cell);
  const [x, y] = g.mission.north!.landing!;
  const extra = team.at(-1)!;
  assert.ok(
    !d.apply(
      new Map([
        [a, x],
        [extra, y],
      ]),
    ),
  );
  assert.ok(
    !d.apply(
      new Map([
        [a, x],
        [b, x],
      ]),
    ),
  );
  assert.ok(
    !d.apply(
      new Map([
        [a, x],
        [b, g.world.cell(c)],
      ]),
    ),
  );
  assert.deepEqual(team.map(g.world.cell), moved);
  assert.ok(
    d.apply(
      new Map([
        [a, x],
        [b, y],
      ]),
    ),
  );
  assert.deepEqual(g.mission.north!.state.forward, [a.id, b.id]);
  d.undo();
  assert.deepEqual(team.map(g.world.cell), moved);
  assert.deepEqual(g.mission.north!.state.forward, []);
  d.undo();
  assert.deepEqual(team.map(g.world.cell), original);
  assert.ok(!d.canUndo);
  g.elapsed = 1;
  assert.ok(!g.deploy(moves));
});

test("group changes can exchange occupied slots but never displace stationary units or overlap", () => {
  const s = campaign[7],
    g = new Game(s, s.preset);
  const team = g.team(0),
    orig = team.map(g.world.cell);
  const [a, b, c] = team;
  assert.ok(
    g.deploy(
      new Map([
        [a, orig[1]],
        [b, orig[0]],
      ]),
    ),
  );
  assert.ok(
    !g.deploy(
      new Map([
        [a, orig[0]],
        [b, orig[2]],
      ]),
    ),
  );
  assert.ok(
    !g.deploy(
      new Map([
        [a, orig[0]],
        [b, orig[0]],
      ]),
    ),
  );
  assert.ok(
    !g.deploy(
      new Map([
        [a, orig[0]],
        [b, orig[0] + 1],
      ]),
    ),
  );
  assert.ok(
    !g.deploy(
      new Map([
        [a, orig[0]],
        [b, 55 * 64 + 28],
      ]),
    ),
  );
  assert.equal(g.world.cell(a), orig[1]);
  assert.equal(g.world.cell(b), orig[0]);
  assert.equal(g.world.cell(c), orig[2]);
});

test("expanded chapter maps keep row indices, boundaries and saves distinct", () => {
  const sizes = [
    [1536, 1536],
    [1536, 2048],
    [2048, 1536],
    [2560, 2048],
  ];
  for (const [i, s] of campaign.entries()) {
    const g = new Game(s, s.preset),
      w = g.world;
    assert.deepEqual(
      [w.width, w.depth],
      sizes[i - 6] ??
        (i === 14 ? [1536, 1152] : i === 16 ? [1536, 1024] : [1024, 1024]),
    );
    const last = w.grid * w.rows - 1;
    assert.deepEqual(w.center(last), { x: w.width - 8, z: w.depth - 8 });
    assert.equal(w.cell(w.center(last)), last);
    assert.equal(w.path(g.all[0], { x: w.width, z: 8 }, "land"), null);
    const data = JSON.parse(encodeBattle(g, g.team(0).map(w.cell), savedView));
    delete data.field;
    if (w.width === 1024)
      assert.equal(restoreBattle(JSON.stringify(data)).index, i);
    else assert.throws(() => restoreBattle(JSON.stringify(data)), /地形が変更/);
  }
});

test("advancing both wings brings the first visible shot within 35s on the expanded maps", () => {
  for (const stage of campaign.slice(6, 10)) {
    const g = new Game(stage, stage.preset);
    let seed = 1;
    g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let fired = false;
    g.event = (name) => {
      if (name === "発射") fired = true;
    };
    const { north, polder, zones } = g.mission;
    for (const i of [0, 1]) {
      const group = polder
        ? polder.detachment(g, i === 1)
        : north!.detachment(g, i);
      g.move(group, stage === campaign[7] ? north!.targets[0][1] : zones[i]);
    }
    for (let frame = 0; frame < 35 * 60 && !fired; frame++) g.tick(1 / 60);
    assert.ok(fired, stage.name);
  }
});

test("07 counterattacks on both banks use the original trigger time after reload", () => {
  const { g, p } = seventhStage();
  const planned = g.team(0).map(g.world.cell);
  g.elapsed = 40;
  p.zones[0].owner = 0;
  p.update(g, 1 / 60);
  p.zones[0].owner = 1;
  g.elapsed = 129;
  g.cpu();
  assert.ok(
    g
      .team(1)
      .slice(24, 28)
      .every((u) => !u.path.length),
  );
  const h = restoreBattle(encodeBattle(g, planned, savedView)).game;
  h.elapsed = 130;
  h.cpu();
  for (const [i, u] of h.team(1).slice(24, 28).entries()) {
    assert.ok(u.path.length);
    assert.ok(dist(u.goal, h.mission.zones[i < 2 ? 0 : 1]) < 56);
  }
});

test("08–10 reinforcements follow their assigned routes with casualties", () => {
  for (const id of [8, 9, 10]) {
    const { g, m, n, z } = northernStage(id);
    const e = g.team(1);
    e[0].hp = 0;
    g.cpu();
    if (id === 8) {
      assert.ok(
        e.slice(30, 33).every((u) => u.path.length && dist(u.goal, z[0]) > 100),
      );
      g.elapsed = 95;
      Object.assign(g.team(0)[0], z[1]);
      m.tick(g, 1 / 60);
      assert.ok(e.slice(30, 33).every((u) => dist(u.goal, z[0]) < 56));
      assert.ok(dist(e[33].goal, z[1]) < 56 && dist(e[34].goal, z[0]) < 56);
    } else if (id === 9) {
      assert.ok(e.slice(36).every((u) => !u.path.length));
      z[1].owner = 0;
      n.update(g, 1 / 60);
      assert.ok(
        e.slice(36).every((u) => u.path.length && dist(u.goal, z[2]) < 56),
      );
    } else {
      assert.ok(e.slice(36).every((u) => !u.path.length));
      z[0].owner = 0;
      n.update(g, 1 / 60);
      assert.ok(e.slice(36, 39).every((u) => dist(u.goal, z[0]) < 56));
      assert.ok(e.slice(39).every((u) => dist(u.goal, z[1]) < 56));
    }
  }
});

test("chapter III saves from before the reinforcements finish with the original roster", () => {
  for (const stage of campaign.slice(6, 10)) {
    const oldRoster = stage.fixed.slice(0, stage.preset.length * 2);
    const g = new Game(stage, stage.preset, [], oldRoster);
    const saved = encodeBattle(g, g.team(0).map(g.world.cell), savedView);
    const h = restoreBattle(saved).game;
    assert.deepEqual(
      h.team(1).map((u) => u.type),
      oldRoster,
    );
    h.cpu();
    h.mission.zones[0].owner = 0;
    h.mission.tick(h, 1 / 60);
    h.cpu();
    assert.equal(h.team(1).length, oldRoster.length);
  }
});
