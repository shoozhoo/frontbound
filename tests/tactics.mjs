import assert from "node:assert/strict";
import { Game, shotAccuracy } from "../src/game.ts";
import { cell, units } from "../src/world.ts";
import { trials } from "./fixtures/battles.ts";

function setup(preset, enemy, distance) {
  const game = new Game(
    {
      ...trials[2],
      available: units.map((_, i) => i),
      preset,
      fixed: [enemy],
      random: [],
      budget: 1300,
      cpu: 1300,
    },
    preset,
  );
  game.nextCPU = Infinity;
  game.world.height = () => 5;
  game.world.can = () => true;
  for (const tile of game.world.tiles)
    Object.assign(tile, { forest: 0, road: false, trail: false, y: 5 });
  const [gun, spotter] = game.team(0);
  const [target] = game.team(1);
  function place(u, x, z) {
    Object.assign(u, { x, z });
    u.y = game.alt(u);
  }
  place(gun, 300, 324);
  place(target, 300 + distance, 324);
  if (spotter) place(spotter, target.x - 120, 374);
  game.scan();
  return { game, gun, target };
}

// One salvo per matchup. Sample every percentile of the game's hit roll.
function firstShot(type, distance, shooterMoves, targetMoves) {
  const { game, gun, target } = setup([type, 0], 1, distance);
  const dt = 1 / 60;
  game.nextScan = Infinity;
  for (const u of game.all) u.cool.fill(Infinity);
  gun.deploy = 1;
  let hits = 0,
    forecast;
  for (let n = 0; n < 100; n++) {
    for (const [u, moves] of [
      [gun, shooterMoves],
      [target, targetMoves],
    ]) {
      Object.assign(u, {
        z: 324,
        yaw: 0,
        v: moves ? u.d.speed : 0,
        moving: moves,
        path: moves ? [{ x: u.x, z: 424 }] : [],
        hp: u.d.hp,
      });
    }
    game.roll = () => (n + 0.5) / 100;
    forecast = shotAccuracy(gun, gun.d.guns[0], target).chance;
    gun.cool[0] = 0;
    game.fire(gun, dt);
    gun.cool[0] = Infinity;
    assert.equal(game.shots.length, 1);
    for (let frame = 0; game.shots.length && frame < 180; frame++)
      game.tick(dt);
    assert.equal(game.shots.length, 0);
    if (targetMoves) assert.ok(target.z > 324);
    if (target.hp < target.d.hp) hits++;
  }
  return [forecast, hits];
}
for (const [type, distance, shooter, target, forecast, hits] of [
  [1, 290, false, false, 57, 57],
  [1, 290, false, true, 49, 49],
  [1, 290, true, false, 41, 41],
  [1, 290, true, true, 33, 33],
  [5, 400, false, false, 58, 58],
  [5, 400, false, true, 46, 0],
]) {
  const result = firstShot(type, distance, shooter, target);
  console.log(units[type].name, distance, shooter, target, result);
  assert.deepEqual(result, [forecast, hits]);
}

// Compare both weapons with shared vision, then remove the spotter.
for (const [type, enemy, distance, solo] of [
  [0, 7, 145, true],
  [2, 7, 170, true],
  [2, 7, 180, false],
  [2, 0, 170, true],
  [1, 2, 250, false],
]) {
  const { game, gun, target } = setup([type, 0], enemy, distance);
  const canFire = (a, b) => a.d.guns.some((id) => game.inRange(a, b, id));
  assert.ok(canFire(gun, target));
  gun.seen = true;
  assert.ok(!canFire(target, gun));
  game.team(0)[1].hp = 0;
  game.scan();
  assert.equal(canFire(gun, target), solo);
}

// A forest strip between the gun and scout leaves the target visible.
for (const type of [1, 5]) {
  const { game, gun, target } = setup([type, 0], 1, 270);
  gun.deploy = 1;
  const id = gun.d.guns[0];
  assert.ok(game.inRange(gun, target, id));
  for (let x = 350; x <= 390; x++)
    game.world.tiles[cell({ x, z: 324 })].forest = 1;
  game.scan();
  assert.ok(target.seen);
  assert.equal(game.inRange(gun, target, id), type === 5);
}

// Shift the scout ten metres closer while the tank stays at 250 m.
{
  const { game, gun, target } = setup([1, 0], 2, 250);
  const scout = game.team(0)[1];
  for (const advance of [35, 45]) {
    scout.x = gun.x + advance;
    game.scan();
    assert.ok(game.inRange(gun, target, gun.d.guns[0]));
    scout.seen = true;
    assert.equal(game.inRange(target, scout, target.d.guns[0]), advance === 45);
  }
}
