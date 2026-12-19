import assert from "node:assert/strict";
import { Game } from "../src/game.ts";
import { report, grades, majorVictoryPercent } from "../src/operation.ts";
import { campaign } from "../src/world.ts";

const stage = campaign[5];
// Same extra tank, deployment and random seeds for every order sequence.
function play(seed, { rush, ridge, ahead, route }) {
  const g = new Game(stage, [...stage.preset, 1]);
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = g.mission.estuary;
  const guards = g.team(0).filter((u) => u !== g.mission.transport);
  g.move(guards, ridge ? r.ridge : r.zones[0]);
  for (let frame = 0; frame < 240 * 60 && !g.result; frame++) {
    if (frame === ridge * 60 && ridge) g.move(guards, r.zones[0]);
    if (frame === 104 * 60 && ahead)
      g.move(
        guards.filter((u) => u.d.mode !== "foot" && u.d.mode !== "deploy"),
        r.coast,
      );
    if (frame === (rush ? 0 : 105 * 60)) r.send(g, route);
    g.tick(1 / 60);
  }
  if (!g.result) throw Error("輸送車が到着できません");
  return report(g);
}
const inland = new Map();
for (const [label, orders] of [
  ["開始直後に輸送車を出す", { rush: true, route: "coast" }],
  ["橋で迎撃・川沿いに車だけ送る", { route: "coast" }],
  ["橋で迎撃・丘回り", { route: "inland" }],
  ["高台から55秒で橋へ移動・丘回り", { ridge: 55, route: "inland" }],
  ["高台から75秒で橋へ移動・丘回り", { ridge: 75, route: "inland" }],
  [
    "高台で待ち伏せ・西岸に護衛を先行・川沿い",
    { ridge: 75, ahead: true, route: "coast" },
  ],
]) {
  const results = Array.from({ length: 12 }, (_, i) => play(i + 1, orders));
  const mean =
    results.reduce((sum, r) => sum + r.sides[0].percent, 0) / results.length;
  if (orders.route === "inland") inland.set(orders.ridge ?? 0, mean);
  console.log(
    label,
    "平均残存率 " + mean.toFixed(1) + "%",
    grades
      .map(
        (grade) =>
          grade + " " + results.filter((r) => r.grade === grade).length,
      )
      .join(" / "),
  );
}
assert.ok(
  inland.get(0) < majorVictoryPercent(stage),
  "橋への直行で戦力が残りすぎます",
);
assert.ok(
  inland.get(75) >= majorVictoryPercent(stage),
  "高台での待ち伏せが不利です",
);
assert.ok(
  inland.get(75) - inland.get(0) >= 20,
  "高台と橋の残存率の差が20ポイント未満です",
);
