import assert from "node:assert/strict";
import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { report } from "../src/operation.ts";

const stage = campaign[6];
// Repeat the same opening with one extra tank. Change only the order
// after the northern reserve leaves the office.
function play(seed, counterattack, delay = 24) {
  const game = new Game(stage, [...stage.preset, 1]);
  game.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const p = game.mission.polder;
  const wings = [p.detachment(game, false), p.detachment(game, true)];
  wings.forEach((wing, i) => game.move(wing, p.zones[i]));
  let sent = false;
  while (!game.result && game.elapsed <= stage.time) {
    if (
      counterattack &&
      !sent &&
      p.flank >= 0 &&
      game.elapsed >= p.dispatchedAt + delay
    ) {
      game.move(wings[1 - p.flank], p.zones[2]);
      sent = true;
    }
    game.tick(1 / 60);
  }
  assert.ok(game.result);
  const r = report(game);
  return {
    grade: r.grade,
    result: game.mission.reason,
    flank: p.zones[p.flank].label,
    remaining: r.sides[0].percent,
    hold: p.achieved,
  };
}

const runs = [false, true].map((attack) => {
  const results = Array.from({ length: 4 }, (_, i) => play(i + 1, attack));
  console.log(attack ? "反対岸から管理所へ" : "両岸を守る");
  console.table(results);
  return results;
});
assert.ok(runs[0].some((r) => r.grade === "敗北"));
// With separate starts the eastern wing can head north as soon as the
// reserves leave, allowing enough time to hold all three sites.
const immediate = play(13, true, 0);
console.log("予備隊の出発と同時に反撃", immediate);
assert.ok(immediate.grade === "大勝" && immediate.hold);
assert.ok(runs[1].some((r) => r.result === "敵軍全滅"));
