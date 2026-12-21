import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";
// Check both sides of the major victory threshold with the same orders.
for (const [id, seed, grade] of [
  [8, 2, "大勝"],
  [9, 2, "大勝"],
  [10, 34, "勝利"],
  [10, 8, "大勝"],
]) {
  const game = sortie(id, undefined, seed);
  const result = report(game);
  console.log(
    game.stage.name,
    game.mission.reason,
    Math.floor(game.elapsed) + "秒",
    result.sides[0].percent + "%",
    result.grade,
  );
  assert.equal(result.grade, grade);
  if (id === 10) assert.equal(result.sides[0].percent >= 58, grade === "大勝");
  assert.ok(result.secondary);
}
