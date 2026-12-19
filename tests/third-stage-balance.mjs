import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { report, grades } from "../src/operation.ts";

// One opening per run, without further orders. Vary only the hit rolls.
const stage = campaign[2];
function play(seed, extra, main, split, delay) {
  const g = new Game(stage, [...stage.preset, ...extra]);
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = g.mission.crossroads,
    team = g.team(0);
  g.move(
    team.filter((u, i) => !delay || i !== 1),
    r.zones[main],
  );
  if (split) g.move(r.detachment(g), r.zones[0]);
  let sent = false;
  while (!g.result && g.elapsed < stage.time + 1) {
    if (delay && !sent && g.elapsed >= delay) {
      sent = true;
      g.move([team[1]], r.zones[main]);
    }
    g.tick(1 / 60);
  }
  if (!g.result) throw Error("未決着");
  return report(g);
}
const plans = [
  ["戦車・中央集中", [1], 1, false, 0],
  ["戦車・中央と西", [1], 1, true, 0],
  ["戦車・中央と西・歩兵1班を後発", [1], 1, true, 40],
  ["装甲車と偵察車・東西", [2, 0], 2, true, 0],
  ["装甲車と偵察車・東西・歩兵1班を後発", [2, 0], 2, true, 40],
  ["歩兵3班追加・東西", [7, 7, 7], 2, true, 0],
  ["歩兵3班追加・東西・歩兵1班を後発", [7, 7, 7], 2, true, 40],
];
console.table(
  plans.map(([name, ...args]) => {
    const runs = Array.from({ length: 12 }, (_, i) => play(i + 1, ...args));
    return {
      作戦: name,
      ...Object.fromEntries(
        grades.map((grade) => [
          grade,
          runs.filter((r) => r.grade === grade).length,
        ]),
      ),
      歩兵守備: runs.filter((r) => r.won && r.secondary).length,
    };
  }),
);
