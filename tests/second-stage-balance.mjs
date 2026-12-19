import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { grades, report } from "../src/operation.ts";

// Repeat a fixed opening, varying the shot rolls. No further orders once
// the detachment heads east. This does not predict human win rates.
const stage = campaign[1];
function defend(seed, extra, east) {
  const g = new Game(stage, [...stage.preset, ...extra]);
  const rail = g.mission.railway;
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.move(g.team(0), rail.points);
  let sent = false;
  while (!g.result && g.elapsed < stage.time + 1) {
    g.tick(1 / 60);
    if (east && !sent && rail.whistles === 1) {
      sent = true;
      g.move(g.team(0).slice(-east), rail.signal);
    }
  }
  if (!g.result) throw Error("防衛判定が時間内に終了しませんでした");
  return report(g);
}
const plans = [
  ["固定部隊のみ", [], 0],
  ["装甲車を追加・全隊で分岐器", [2], 0],
  ["装甲車を追加・最後尾の1隊を東へ", [2], 1],
  ["装甲車を追加・最後尾の2隊を東へ", [2], 2],
  ["歩兵と偵察車を追加・最後尾の2隊を東へ", [7, 0], 2],
];
console.table(
  plans.map(([name, extra, east]) => {
    const runs = Array.from({ length: 12 }, (_, i) =>
      defend(i + 1, extra, east),
    );
    return {
      作戦: name,
      ...Object.fromEntries(
        grades.map((grade) => [
          grade,
          runs.filter((r) => r.grade === grade).length,
        ]),
      ),
      信号所確保: runs.filter((r) => r.won && r.secondary).length,
    };
  }),
);
