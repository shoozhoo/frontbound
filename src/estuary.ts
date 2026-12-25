import { tr } from "./i18n.ts";
import { center, dist, grid, step, type Point } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";

const at = (x: number, z: number) => z * grid + x;
const point = (x: number, z: number) => center(at(x, z));

export class Estuary {
  positions = [
    at(46, 17),
    at(48, 16),
    at(55, 21),
    at(56, 16),
    at(54, 14),
    at(32, 8),
    at(35, 4),
    at(24, 19),
  ];
  ridge = point(44, 38);
  inland = point(7, 25);
  coast = point(24, 22);
  crossing = false;
  readonly zones: Mission["zones"];
  constructor(zones: Mission["zones"]) {
    this.zones = zones;
  }
  get held() {
    const bridge = this.zones[0];
    return bridge.owner === 0 && bridge.claim !== 1 && !bridge.contested;
  }
  get epilogue() {
    return tr(
      "満潮前に輸送車が西岸に到着し、河口の住民の移送が始まった。南部からの増援がラウ湖湿原に集まり、第7中隊にも合流命令が出た。",
    );
  }
  // Keep orders on the ordinary movement queue so stop, manual orders and saves work.
  send(g: Game, route: "coast" | "inland") {
    const truck = g.mission.transport!;
    const via = this[route];
    if (truck.z <= via.z) {
      g.move([truck], this.zones[1]);
      return;
    }
    g.move([truck], via);
    g.move([truck], this.zones[1], true);
  }
  guidance(g: Game) {
    const truck = g.mission.transport!;
    if (truck.x < 26 * step && g.team(1).some((u) => u.x < 26 * step && u.seen))
      return tr(
        "輸送隊「西の林からも撃ってくる！」　護衛を西岸へ。丘を回れば川沿いの敵を避けられます。",
      );
    if (truck.x < 26 * step)
      return this.held
        ? tr(
            "輸送隊「渡橋完了。北の集合所へ向かいます」　到着まで検問所を守ってください。",
          )
        : tr("輸送車は西岸です。到着時に検問所を守っていれば副任務達成です。");
    if (this.crossing && g.team(1).some((u) => u.d.mode === "boat"))
      return tr(
        "輸送隊「北から敵艇がもう一隻！」　危ないときは「車を止める」で待機できます。",
      );
    if (truck.path.length)
      return tr("輸送隊「発進します」　橋を渡った先にも護衛を送ってください。");
    if (this.held || !g.team(1).some((u) => u.x >= 37 * step))
      return tr("車の道を選択。川沿いは近道。丘回りなら水上艇を避けられます。");
    if (g.elapsed >= 8 && g.team(1).some((u) => u.d.mode === "track"))
      return tr(
        "東の街道に敵戦車。橋に直行すると横から撃たれます。高台の北側から迎撃しましょう。",
      );
    return tr(
      "輸送車は待機中。「陸の護衛」→「高台へ」で待ち伏せ。敵を撃退したら「橋へ」で検問所を確保しましょう。",
    );
  }
  cpu(g: Game) {
    const [lead, foot, tank, armor, rear, boat, reserve, ambush] = g.all.filter(
      (u) => u.side,
    );
    const bridge = this.zones[0];
    const order = (u: Unit, ...route: Point[]) => {
      const goal = route.at(-1)!;
      if (!u.hp || dist(u.goal, goal) < 1) return;
      route.forEach((p, i) => g.move([u], p, i > 0));
    };
    order(lead, point(42, 21), bridge);
    order(foot, point(42, 21), point(37, 33));
    order(boat, point(31, 27), point(30, 35));
    // Fire down the road from below the ridge while the patrol spots at the bridge.
    const firingPoint = point(44, 32);
    if (tank.goal.x > firingPoint.x) order(tank, point(54, 32), firingPoint);
    if (g.elapsed >= 8) {
      order(armor, point(54, 32), bridge);
      order(rear, point(54, 32), point(37, 31));
    }
    // The second boat sails on the bridge crossing, even if the truck later backs up.
    const truck = g.mission.transport!;
    if (!this.crossing && truck.x < 37 * step) {
      this.crossing = true;
      g.fast = false;
    }
    if (this.crossing) {
      order(reserve, point(32, 19), point(30, 30));
      order(ambush, point(24, 23));
    }
  }
}
