// Run with: node tests/chapter-three-balance.mjs [stage] [number of seeds]
import assert from "node:assert/strict";
import { report } from "../src/operation.ts";
import { sortie } from "./fixtures/north.mjs";
const stages = process.argv[2] ? [Number(process.argv[2])] : [7, 8, 9, 10];
const trials = Number(process.argv[3] ?? 8);
for (const id of stages) {
  for (const tactical of [false, true]) {
    const counts = { 敗北: 0, 辛勝: 0, 勝利: 0, 大勝: 0 };
    for (let seed = 1; seed <= trials; seed++) {
      const game = sortie(id, undefined, seed, tactical);
      assert.ok(game.result);
      const result = report(game);
      counts[result.grade]++;
      console.log(
        id,
        tactical ? "分担" : "直進",
        seed,
        Math.floor(game.elapsed),
        result.sides[0].percent,
        result.grade,
        Number(result.secondary),
      );
    }
    console.log(id, tactical ? "分担集計" : "直進集計", counts);
  }
}
