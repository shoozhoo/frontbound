import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";
for (const id of [8, 9, 10]) {
  const game = sortie(id);
  const result = report(game);
  console.log(
    game.stage.name,
    game.mission.reason,
    Math.floor(game.elapsed) + "秒",
    result.sides[0].percent + "%",
    result.grade,
  );
  assert.equal(result.grade, "大勝");
  assert.ok(result.secondary);
}
