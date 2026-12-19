import { Game } from "../src/game.ts";
import { report, grades } from "../src/operation.ts";
import { campaign, center } from "../src/world.ts";

const stage = campaign[4];
function play(seed, { extra = [1], forward, recall }) {
  const g = new Game(stage, [...stage.preset, ...extra]);
  g.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = g.mission.broadcast;
  const squad = r.squad(g, false);
  g.move(squad, r.west);
  g.move(r.squad(g, true), forward ? center(46 * 64 + 37) : r.transmitter);
  let recalled = false,
    returned = false;
  while (!g.result && g.elapsed < stage.time + 1) {
    if (recall && !recalled && r.seconds > 3) {
      recalled = true;
      g.move(
        recall === "all" ? squad : squad.filter((u) => u.type !== 2),
        r.transmitter,
      );
    }
    // If A falls, try to recover it so that losing the bonus needn't end the battle.
    if (recalled && !returned && r.west.owner === 1) {
      returned = true;
      g.move(squad, r.west);
    }
    g.tick(1 / 60);
  }
  if (!g.result) throw Error("未決着");
  return report(g).grade;
}

const plans = [
  ["戦車追加・Aと送信所を守る", {}],
  ["戦車追加・守備隊を県道に前進", { forward: true }],
  ["戦車追加・先遣隊全員を南へ戻す", { recall: "all" }],
  ["戦車追加・装甲車をAに残して戻す", { recall: "split" }],
  ["ドローンと装甲車追加・Aと送信所を守る", { extra: [3, 2] }],
];
console.table(
  plans.map(([name, plan]) => {
    const results = Array.from({ length: 12 }, (_, i) => play(i + 1, plan));
    return {
      作戦: name,
      ...Object.fromEntries(
        grades.map((grade) => [
          grade,
          results.filter((r) => r === grade).length,
        ]),
      ),
    };
  }),
);
