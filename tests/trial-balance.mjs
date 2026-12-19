import { report } from "../src/operation.ts";
import { Game } from "../src/game.ts";
import { trials as stages } from "./fixtures/battles.ts";
import { units } from "../src/world.ts";

// One simple opening per stage. These comparisons do not estimate human win rates.
const plans = [
  [[], [0, 0], [2]],
  [[], [1, 2], [5, 0, 0]],
  [[], [6, 6], [6, 5]],
];
const runs = 12;
const random = Math.random;
try {
  for (const [i, stage] of stages.entries()) {
    for (const plan of i === 0 ? [...plans[i], "split"] : plans[i]) {
      const split = plan === "split";
      const extra = split ? [] : plan;
      let wins = 0,
        stars = 0;
      for (let seed = 1; seed <= runs; seed++) {
        let x = seed * 17319;
        Math.random = () =>
          (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32;
        const g = new Game(stage, stage.preset.concat(extra));
        const t = g.mission.transport;
        const team = g.team(0).filter((u) => u !== t);
        if (split) {
          for (const side of [0, 1])
            g.move(
              team.filter((u, k) => k % 2 === side),
              g.mission.zones[side],
            );
        } else g.move(team, g.mission.zones[0]);
        if (t) g.move(team, g.mission.zones[1], true);
        for (let j = 0; j < 60 * stage.time && !g.result; j++) {
          if (j === 130 * 60 && t) g.move([t], g.mission.zones[1]);
          g.tick(1 / 60);
        }
        if (g.result === "勝利") {
          wins++;
          if (report(g).stars === 3) stars++;
        }
      }
      console.log(
        stage.name,
        split
          ? "固定のみ・AとBに分散"
          : extra.map((id) => units[id].name).join("＋") || "固定のみ",
        wins + "/" + runs + "勝",
        "★3",
        stars,
      );
    }
  }
} finally {
  Math.random = random;
}
