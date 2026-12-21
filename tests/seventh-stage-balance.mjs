import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";

// The same eastern attack succeeds only with cover on the vacated bank.
// A successful hold still requires enough remaining combat power for ★3.
for (const [seed, tactical, grade, held] of [
  [3, false, "勝利", false],
  [3, true, "大勝", true],
  [1, true, "勝利", true],
]) {
  const game = sortie(7, undefined, seed, tactical);
  const r = report(game);
  console.log(
    tactical ? "揚水場に守備を戻す" : "東隊全員で北上",
    seed,
    Math.floor(game.elapsed) + "秒",
    r.sides[0].percent + "%",
    r.grade,
  );
  assert.equal(r.grade, grade);
  assert.equal(game.mission.polder.achieved, held);
}
