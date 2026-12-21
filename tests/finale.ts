import test from "node:test";
import assert from "node:assert/strict";
import { campaign, cost, units, type Point } from "../src/world.ts";
import { Game, type Unit } from "../src/game.ts";
import { forecast, operations, report } from "../src/operation.ts";
import {
  nextStage,
  unlocked,
  record,
  completed,
  type Progress,
} from "../src/ending.ts";
import { encodeBattle, restoreBattle } from "../src/autosave.ts";

test("chapter IV unlocks, repeat victories, route isolation and all four endings", () => {
  const profile: Progress = {
    campaignStars: Array(10).fill(0),
    secondaryWins: [],
    seenEndings: [],
  };
  const stars = profile.campaignStars;
  assert.equal(unlocked(10, stars), false);
  stars[9] = 2;
  assert.equal(nextStage(9, stars), 10);
  assert.ok(
    unlocked(10, stars) && !unlocked(11, stars) && !unlocked(15, stars),
  );
  stars.fill(3, 6, 9);
  assert.equal(nextStage(9, stars), 15);
  assert.ok(unlocked(10, stars) && unlocked(15, stars) && !unlocked(16, stars));
  stars[15] = 1;
  assert.ok(unlocked(16, stars) && !unlocked(11, stars));
  assert.equal(nextStage(14, stars), undefined);
  assert.equal(nextStage(19, stars), undefined);
  for (const route of ["A", "B"]) {
    for (const code of [11, 11, 12]) record(profile, code + route, true);
    record(profile, "13" + route, false);
    assert.equal(completed(route, profile), 2);
    assert.equal(record(profile, "15" + route, true), route + "1");
    record(profile, "14" + route, true);
    assert.equal(record(profile, "15" + route, true), route + "2");
    assert.equal(record(profile, "15" + route, false), route + "1");
  }
  assert.deepEqual(profile.seenEndings, ["A1", "A2", "B1", "B2"]);
});

function fixture(code: string) {
  const stage = campaign.find((s) => s.en === code)!;
  const g = new Game(stage, stage.preset);
  const f = g.mission.finale!;
  const enemy = g.team(1),
    team = g.team(0);
  for (const u of enemy) u.hp = 0;
  function place(u: Unit, p: Point) {
    u.x = p.x;
    u.z = p.z;
    u.y = g.alt(u);
    u.path = [];
  }
  function run(until: () => boolean, seconds = 300) {
    for (let i = 0; i < seconds * 10 && !g.result && !until(); i++) g.tick(0.1);
    assert.ok(until(), code + " " + f.status + " " + g.mission.reason);
  }
  return { g, f, team, enemy, place, run, z: f.zones };
}
test("finale maps support all briefing routes, field objectives, reserves and maximum additions", () => {
  assert.equal(campaign.length, 20);
  for (const [i, stage] of campaign.entries()) {
    if (i < 10) continue;
    const g = new Game(stage, stage.preset),
      w = g.world,
      f = g.mission.finale!;
    assert.equal(f.code, stage.en);
    assert.equal(f.routes.length, stage.fixed.length);
    assert.equal(
      forecast(w, operations[i]).length,
      f.spec.waves.length,
      stage.name,
    );
    for (const z of f.zones) {
      assert.ok(w.path(g.all[0], z, "wheel", 3), stage.name + z.label);
      for (const k of z.post ?? [])
        assert.ok(
          !w.tiles[k].water && !w.tiles[k].road && !w.tiles[k].cliff,
          stage.name + z.label,
        );
    }
    for (const car of f.cars) assert.ok(w.pass(w.cell(car), car.d.mode));
    for (const t of stage.available) {
      const list = [...stage.preset];
      while (cost(list) + units[t].cost <= stage.budget) list.push(t);
      const sortie = new Game(stage, list);
      assert.equal(sortie.team(0).length, list.length);
      assert.deepEqual(sortie.team(1).map(w.cell), g.team(1).map(w.cell));
    }
    g.elapsed = stage.time;
    g.mission.tick(g, 0.01);
    assert.equal(g.result, "敗北", stage.name);
  }
});
test("11A checks both shelters before allowing one return and can save both", () => {
  const { g, f, team, place, run, z } = fixture("11A");
  place(team[0], z[0]);
  run(() => f.count === 1);
  assert.equal(f.canFinish, false);
  place(team[1], z[1]);
  g.tick(0.1);
  assert.equal(f.canFinish, true);
  run(() => !!g.result);
  assert.ok(report(g).secondary);
});
test("12A bridge stops new departures, not vehicles on the deck", () => {
  const { g, f, team, place, run, z } = fixture("12A");
  place(team[0], z[0]);
  place(team[1], z[1]);
  run(() => !f.cars[0].waiting);
  z[0].owner = 1;
  place(team[0], z[1]);
  run(() => f.count === 1);
  assert.ok(f.cars[1].waiting);
  place(team[0], z[0]);
  run(() => f.canFinish);
  run(() => !!g.result);
  assert.ok(f.bonus && f.count === 4);
});
test("13A and 15A only extract after the holds and preserve remaining HP through reload", () => {
  for (const code of ["13A", "15A"]) {
    const { g, f, team, place, z } = fixture(code),
      planned = team.map(g.world.cell);
    const exit = z.at(-1)!;
    place(team[0], exit);
    if (code === "13A") {
      place(team[1], z[0]);
      g.mission.tick(g, 90);
      place(team[1], z[1]);
      g.mission.tick(g, 89);
    } else g.mission.tick(g, 539);
    assert.equal(f.state.exits.length, 0);
    team[0].hp /= 2;
    g.mission.tick(g, 1);
    assert.equal(f.state.exits.length, 1);
    const original = report(g).sides[0];
    assert.equal(original.lost, 0);
    const h = restoreBattle(
      encodeBattle(g, planned, {
        x: 450,
        z: 500,
        span: 720,
        angle: 0,
        selected: [],
        groups: [[], [], []],
        range: "attack",
        elevation: false,
        mapHidden: false,
      }),
    ).game;
    for (const u of h.team(0)) place(u, exit);
    h.mission.tick(h, 0.1);
    assert.ok(h.mission.finale!.bonus);
    assert.deepEqual(report(h).sides[0], original);
  }
});
test("14A goes out west, waits for boarding, returns east and grades HP at exactly 75%", () => {
  const { g, f, run } = fixture("14A");
  const truck = f.cars[0];
  f.command(g, 0);
  run(() => f.state.timer > 0);
  assert.equal(f.state.loaded, false);
  run(() => f.state.loaded);
  truck.hp = truck.d.hp * 0.75;
  f.command(g, 1);
  run(() => !!g.result);
  assert.ok(f.bonus);
});
test("11B contests pause the clock and cost the secondary, a 20 second breach loses either base", () => {
  const { g, f, team, enemy, place, z } = fixture("11B");
  enemy[1].hp = 10;
  place(enemy[1], { x: 60, z: 60 });
  place(team[0], z[0]);
  place(team[1], z[1]);
  g.mission.tick(g, 4);
  const elapsed = f.state.timer;
  enemy[0].hp = 10;
  place(enemy[0], z[0]);
  g.mission.tick(g, 10);
  assert.equal(f.state.timer, elapsed);
  enemy[0].hp = 0;
  g.mission.tick(g, 45);
  assert.equal(g.result, "勝利");
  assert.equal(f.bonus, false);
  assert.equal(g.mission.reason, "尾根の両端を確保");
  for (const code of ["11B", "15A"]) {
    const battle = fixture(code),
      u = battle.enemy[0];
    u.hp = 10;
    battle.place(u, battle.f.base!);
    for (const ally of battle.team) battle.place(ally, battle.z[1]);
    battle.g.mission.tick(battle.g, 19);
    assert.equal(battle.g.result, "");
    battle.g.mission.tick(battle.g, 1);
    assert.equal(battle.g.result, "敗北");
  }
});
test("12B commits to either first gate, 13B waits for both teams", () => {
  for (const first of [0, 1]) {
    const { f, g, z, place, team, run } = fixture("12B");
    place(team[0], z[first]);
    run(() => f.state.gate >= 0);
    place(team[1], z[1 - first]);
    run(() => !!g.result);
    assert.equal(f.state.gate, first);
    assert.ok(f.bonus && f.count === 2);
  }
  const { f, g, z, place, team, run } = fixture("13B");
  f.command(g, 0);
  place(team[0], z[0]);
  place(team[1], z[1]);
  g.tick(0.1);
  assert.equal(f.state.timer, 0);
  assert.ok(f.cars.every((u) => u.waiting));
  f.command(g, 0);
  run(() => !!g.result);
  assert.ok(f.bonus);
});
test("14B northern checkpoint requires both banks and a recapture forfeits the bonus", () => {
  const { g, f, z, team, place, enemy } = fixture("14B");
  enemy[0].hp = 10;
  place(enemy[0], { x: 80, z: 80 });
  assert.deepEqual(g.world.map.bridges, [49]);
  place(team[0], z[2]);
  g.mission.tick(g, 10);
  assert.equal(z[2].owner, 1);
  z[0].owner = 0;
  g.mission.tick(g, 0.1);
  z[0].owner = 1;
  g.mission.tick(g, 0.1);
  z[0].owner = z[1].owner = 0;
  g.mission.tick(g, 5);
  assert.equal(g.result, "勝利");
  assert.equal(f.bonus, false);
});
test("15B requires infantry, a full broadcast even without enemies and tests the return road", () => {
  for (const lose of [true, false]) {
    const { g, f, z, team, place, run } = fixture("15B");
    place(team[0], z[0]);
    place(team[1], z[1]);
    run(() => f.state.started);
    assert.ok(f.state.repair >= 3.99 && !g.result);
    if (lose) z[2].owner = 1;
    run(() => !!g.result);
    assert.ok(f.state.timer >= 89.99);
    assert.equal(f.bonus, !lose);
  }
  const { g, team } = fixture("15B");
  for (const u of team) if (u.type === 7) u.hp = 0;
  g.tick(0.1);
  assert.equal(g.result, "敗北");
});

test("only the two capture missions in the finale accept destroying the last enemy", () => {
  for (const stage of campaign.slice(10)) {
    const { g } = fixture(stage.en);
    g.mission.tick(g, 1 / 60);
    assert.equal(
      g.result,
      ["11B", "14B"].includes(stage.en) ? "勝利" : "",
      stage.name,
    );
    assert.equal(g.mission.bonus(g), false);
  }
});
