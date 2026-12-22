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
import {
  encodeBattle,
  MapChangedError,
  restoreBattle,
} from "../src/autosave.ts";

test("common stages reveal only the next battle and preserve older saves", () => {
  const stars: number[] = [];
  for (let cleared = 0; cleared < 10; cleared++) {
    for (let i = 0; i < 20; i++)
      assert.equal(unlocked(i, stars), i <= cleared);
    stars.push(1);
  }
  const legacy = [0, 2, 1, 3];
  for (let i = 0; i < 20; i++) assert.equal(unlocked(i, legacy), i <= 4);
  assert.deepEqual(legacy, [0, 2, 1, 3]);
});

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
      f.spec.waves.filter((w) => w.route.length > 1).length,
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
test("replaced A battles explain why their old extraction save cannot resume", () => {
  for (const stage of ["最後の橋", "追撃", "空の輸送車", "最後の峠"]) {
    const save = JSON.stringify({ stage, finale: { exits: [] } });
    assert.throws(() => restoreBattle(save), MapChangedError);
  }
});
test("12A crossing and capture release separate waves, bridge loss costs the bonus", () => {
  for (const lose of [false, true]) {
    const { g, f, z, enemy, place, team } = fixture("12A");
    const west = enemy[f.routes.findIndex((r) => r.trigger === "bridge")];
    const east = enemy[f.routes.findIndex((r) => r.trigger === "north")];
    west.hp = east.hp = 10;
    assert.equal(f.objective(g, west), undefined);
    place(team[0], z[1]);
    g.mission.tick(g, 4);
    assert.ok(f.objective(g, west));
    assert.equal(f.objective(g, east), undefined);
    place(team[1], z[0]);
    g.mission.tick(g, 4);
    assert.ok(f.objective(g, east));
    place(east, z[0]);
    g.mission.tick(g, 10);
    assert.equal(f.state.timer, 4);
    place(east, lose ? z[1] : { x: 40, z: 40 });
    g.mission.tick(g, 55);
    assert.equal(g.result, "");
    g.mission.tick(g, 1);
    assert.equal(g.result, "勝利");
    assert.equal(f.bonus, !lose);
  }
});
test("13A requires both mortars, not occupying their markers, and grades the deadline", () => {
  for (const t of [180, 181]) {
    const { g, f, enemy, team, z, place } = fixture("13A");
    const guns = enemy.filter((u) => u.d.mode === "deploy");
    assert.equal(guns.length, 2);
    guns[1].hp = enemy.at(-1)!.hp = 10;
    place(team[0], z[1]);
    place(team[1], z[2]);
    g.mission.tick(g, 5);
    assert.deepEqual(f.state.contact, [true, false]);
    assert.equal(g.result, "");
    guns[1].hp = 0;
    g.elapsed = t;
    g.mission.tick(g, 0.1);
    assert.equal(g.result, "勝利");
    assert.equal(f.bonus, t === 180);
  }
});
test("14A counterattack targets the first relay, losing contact resets HQ capture", () => {
  for (const i of [0, 1]) {
    const { g, f, z, enemy, team, place } = fixture("14A");
    const reserve = enemy.find((_, k) => f.routes[k].trigger === "relay")!;
    reserve.hp = 10;
    place(team[0], z[2]);
    g.mission.tick(g, 5);
    assert.equal(z[2].owner, 1);
    z[i].owner = 0;
    g.mission.tick(g, 3);
    assert.equal(f.objective(g, reserve), z[i]);
    assert.ok(z[2].progress);
    z[i].owner = 1;
    g.mission.tick(g, 1);
    assert.equal(z[2].progress, 0);
    z[0].owner = 0;
    if (i === 1) z[1].owner = 0;
    g.mission.tick(g, 4);
    assert.equal(g.result, "勝利");
    assert.equal(f.bonus, i === 1);
  }
});
test("15A defending alone cannot win, valley ownership and enemy reserves persist on reload", () => {
  const { g, f, team, enemy, z } = fixture("15A");
  const air = enemy.find((u) => u.d.mode === "heli")!;
  air.hp = 10;
  const planned = team.map(g.world.cell);
  g.mission.tick(g, 540);
  assert.equal(g.result, "");
  assert.equal(f.state.timer, 0);
  assert.equal(f.objective(g, air), undefined);
  z[1].owner = 0;
  g.mission.tick(g, 1);
  assert.ok(f.objective(g, air));
  z[2].owner = 0;
  g.mission.tick(g, 15);
  z[1].owner = 1;
  g.mission.tick(g, 1);
  assert.equal(f.state.timer, 0);
  z[1].owner = 0;
  g.mission.tick(g, 29);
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
  assert.ok(h.mission.finale!.state.started);
  assert.equal(h.mission.finale!.state.timer, 29);
  for (const u of team.filter((u) => u.type === 1).slice(2)) u.hp = 0;
  for (const battle of [g, h]) {
    battle.mission.tick(battle, 1);
    assert.equal(battle.result, "勝利");
    assert.equal(report(battle).secondary, battle === h);
  }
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
  for (const code of ["11B", "13A", "15A"]) {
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
  f.command();
  place(team[0], z[0]);
  place(team[1], z[1]);
  g.tick(0.1);
  assert.equal(f.state.timer, 0);
  assert.ok(f.cars.every((u) => u.waiting));
  f.command();
  run(() => !!g.result);
  assert.ok(f.bonus);
});
test("14B northern checkpoint requires both banks and a recapture forfeits the bonus", () => {
  const { g, f, z, team, place, enemy } = fixture("14B");
  enemy[0].hp = 10;
  place(enemy[0], { x: 80, z: 80 });
  assert.deepEqual(g.world.map.bridges, [49]);
  assert.match(f.guidance, /旧救護所A・B/);
  place(team[0], z[2]);
  g.mission.tick(g, 10);
  assert.equal(z[2].owner, 1);
  z[0].owner = 0;
  g.mission.tick(g, 0.1);
  z[0].owner = 1;
  g.mission.tick(g, 0.1);
  z[0].owner = z[1].owner = 0;
  assert.match(f.guidance, /北の検問所を制圧せよ/);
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

test("only combat missions in the finale accept destroying the last enemy", () => {
  for (const stage of campaign.slice(10)) {
    const { g } = fixture(stage.en);
    g.mission.tick(g, 1 / 60);
    assert.equal(
      g.result,
      ["12A", "13A", "14A", "15A", "11B", "14B"].includes(stage.en)
        ? "勝利"
        : "",
      stage.name,
    );
    assert.equal(g.mission.bonus(g), ["13A", "15A"].includes(stage.en));
  }
});
