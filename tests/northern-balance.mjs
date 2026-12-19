import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";
// Keep the original 55% finish alongside an exact 58% finish on stage 10.
for (const [id, seed, grade] of [
  [8, 1, "大勝"],
  [9, 1, "大勝"],
  [10, 1, "勝利"],
  [10, 148854652, "大勝"],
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
  if (id === 10) assert.equal(result.sides[0].percent, seed === 1 ? 55 : 58);
  assert.ok(result.secondary);
}
