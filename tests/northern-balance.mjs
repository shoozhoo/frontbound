import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";
// For each encounter compare the same roster and combat rolls. The second
// order set must still be capable of a major victory under normal rules.
for (const [id, seed] of [
  [8, 1],
  [9, 1],
  [10, 2],
]) {
  for (const tactical of [false, true]) {
    const game = sortie(id, undefined, seed, tactical);
    const result = report(game);
    console.log(
      game.stage.name,
      tactical ? "分担" : "直進",
      game.mission.reason,
      Math.floor(game.elapsed) + "秒",
      result.sides[0].percent + "%",
      result.grade,
    );
    assert.ok(game.result);
    assert.equal(result.grade === "大勝", tactical);
    if (tactical) assert.ok(result.secondary);
  }
}
