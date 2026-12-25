import { tr, savedMessage } from "./i18n.ts";
import { center, dist, flying, grid, transport } from "./world.ts";
import { radius, captureSeconds, type Mission } from "./missions.ts";
import type { Game, Unit } from "./game.ts";

const at = (x: number, z: number) => z * grid + x;
const point = (x: number, z: number) => center(at(x, z));
export const valleySites = {
  shelter: at(12, 38),
  sawmill: [at(44, 47), at(43, 47)],
  booth: at(28, 28),
};
const turnout = point(16, 37),
  bay = point(12, 39);
const corridors = [
  [
    [10, 23],
    [12, 30],
    [16, 37],
    [19, 49],
    [28, 56],
  ],
  [
    [47, 24],
    [45, 29],
    [47, 37],
    [45, 49],
    [33, 49],
    [19, 49],
    [28, 56],
  ],
];

export class Evacuation {
  positions = [
    at(18, 7),
    at(16, 7),
    at(18, 3),
    at(20, 4),
    at(57, 29),
    at(59, 30),
    at(61, 28),
  ];
  stations = [valleySites.shelter, ...valleySites.sawmill, valleySites.booth];
  cars: Unit[] = [];
  zones: Mission["zones"];
  started = false;
  response = false;
  pursuit = false;
  parking = false;
  lost = false;
  delivered = [false, false];
  radio = "";
  until = 0;
  constructor(zones: Mission["zones"]) {
    this.zones = zones;
  }
  checkpoint() {
    const {
      started,
      response,
      pursuit,
      parking,
      lost,
      delivered,
      radio,
      until,
    } = this;
    return {
      started,
      response,
      pursuit,
      parking,
      lost,
      delivered,
      radio,
      until,
    };
  }
  setup(g: Game) {
    g.world.levelSite([valleySites.shelter]);
    g.world.levelSite(valleySites.sawmill);
    // Stable IDs survive a save even before the second driver joins the convoy.
    for (const z of this.zones.slice(0, 2)) {
      const car: Unit = {
        x: z.x,
        z: z.z,
        y: 0,
        id: g.all.length,
        side: 0,
        type: -1,
        support: true,
        ambulance: z.label,
        d: {
          ...transport,
          name: tr("救護車") + z.label,
          dimensions: [2.26, 2.67, 5.8],
          speed: 8.6,
        },
        hp: 0,
        yaw: 0,
        v: 0,
        moving: false,
        path: [],
        goal: { x: z.x, z: z.z },
        seen: false,
        cool: [],
        deploy: 0,
      };
      car.y = g.alt(car);
      this.cars.push(car);
      g.all.push(car);
    }
  }
  wing(g: Game, i: number) {
    // Keep the two detachments stable after casualties. Reinforcements join the east.
    return g.team(0).filter((u) => (u.id === 0 || u.id === 2) === (i === 0));
  }
  get canPark() {
    const car = this.cars[0];
    return (
      !!car.hp &&
      !this.parking &&
      car.z < turnout.z &&
      car.path.some((p) => dist(p, turnout) < 1)
    );
  }
  park(g: Game) {
    if (!this.canPark) return;
    const car = this.cars[0];
    const detour = g.world.path(turnout, bay, car.d.mode, car.d.size);
    if (!detour) return;
    const index = car.path.findIndex((p) => dist(p, turnout) < 1);
    car.path.splice(
      index + 1,
      0,
      ...detour,
      ...detour.slice(0, -1).reverse(),
      turnout,
    );
    this.parking = true;
    car.waiting = false;
    this.call(g, "Aは西の待避所に寄ります。出ていい時に合図をください。");
  }
  get held() {
    const bridge = this.zones[2];
    return (
      !this.lost &&
      bridge.owner === 0 &&
      !bridge.contested &&
      bridge.claim !== 1
    );
  }
  get count() {
    return this.delivered.filter(Boolean).length;
  }
  get epilogue() {
    return tr(
      "両岸の救護車二台が南口を通過。その夜、南橋が通行不能になった。谷に残る三部隊に迂回路を伝える手段は、レム台地の送信所しかない。",
    );
  }
  private call(g: Game, text: string) {
    this.radio = text;
    this.until = g.elapsed + 10;
    g.fast = false;
  }
  cpu(g: Game) {
    const [tank, infantry, reserve, guard, armor, second, mortar] =
      g.all.filter((u) => u.side);
    const [a, , bridge] = this.zones;
    if (!this.started) {
      this.started = true;
      g.move([tank], point(18, 15));
      g.move([infantry], point(13, 12));
      g.move([armor], point(46, 29));
      g.move([mortar], point(52, 29));
    }
    if (!this.response && (a.owner === 0 || this.zones[1].owner === 0)) {
      this.response = true;
      g.move([armor, second], bridge);
      g.move([tank, infantry], a);
      g.move([reserve, guard], point(22, 29));
    }
    // Respond to a public crossing, never track an unseen player's formation.
    if (
      !this.pursuit &&
      this.zones[0].owner === 0 &&
      this.zones[1].owner === 0 &&
      this.cars.every((car, i) => this.delivered[i] || car.z >= point(0, 43).z)
    ) {
      this.pursuit = true;
      if (bridge.owner !== 0) {
        g.move([armor, second], point(45, 49));
        g.move([reserve, guard], point(19, 49));
        if ([armor, second, reserve, guard].some((u) => u.hp))
          this.call(g, "南橋へ敵が動いた。合流地点に護衛を。");
      } else {
        g.move([reserve, guard], bridge);
        this.call(
          g,
          "南口です。白い屋根が見えますか。そこまで来れば、もう大丈夫です。",
        );
      }
    }
  }
  private launch(g: Game, i: number) {
    const car = this.cars[i];
    car.hp = car.d.hp;
    for (const [x, z] of corridors[i]) {
      const end = point(x, z);
      const path = g.world.path(
        car.path.at(-1) ?? car,
        end,
        car.d.mode,
        car.d.size,
      );
      if (!path) throw Error(tr("救護車の経路が途切れています"));
      car.path.push(...path);
      car.goal = end;
    }
    this.zones[i].owner = 0;
    this.call(
      g,
      "救護車" +
        car.ambulance +
        "、出ます。" +
        (this.zones[1 - i].owner === 0
          ? "南口で落ち合いましょう。"
          : "もう一台は？　……中央橋、まだ渡れますか？"),
    );
  }
  private bridge(g: Game, dt: number) {
    const z = this.zones[2];
    const inside = (u: Unit) => !flying(u.d.mode) && dist(u, z) <= radius;
    const a = g.team(0).filter(inside),
      b = g.team(1).filter(inside);
    z.contested = !!a.length && !!b.length;
    if (z.contested) return;
    const side = a.length ? 0 : b.length ? 1 : -1;
    if (side === z.owner || side !== z.claim) z.progress = 0;
    z.claim = side === z.owner ? -1 : side;
    if (z.claim < 0) return;
    z.rate = (side ? b : a).some((u) => u.d.mode === "foot") ? 2 : 1;
    z.progress += dt * z.rate;
    if (z.progress + 1e-8 < captureSeconds) return;
    if (z.owner === 0) this.lost = true;
    z.owner = side;
    z.claim = -1;
    z.progress = 0;
    this.call(
      g,
      side === 0
        ? "中央橋を確保。敵が渡る前に食い止めます。"
        : "中央橋を敵に取られた。南橋はまだ通れます。",
    );
  }
  tick(g: Game, dt: number) {
    const finish = (result: string, reason: string) => {
      g.result = result;
      g.mission.reason = reason;
    };
    const team = g.team(0);
    if (!team.length) return finish("敗北", tr("護衛部隊が全滅"));
    this.bridge(g, dt);
    for (const [i, car] of this.cars.entries()) {
      if (this.delivered[i]) continue;
      const z = this.zones[i];
      if (z.owner !== 0) {
        if (team.some((u) => !flying(u.d.mode) && dist(u, z) <= radius))
          this.launch(g, i);
        continue;
      }
      if (!car.hp) return finish("敗北", car.d.name + tr("を失った"));
      if (i === 0 && this.parking && dist(car, bay) < 11) {
        this.parking = false;
        car.waiting = true;
        this.call(g, "A、待避所に着きました。ここで発進の合図を待ちます。");
      }
      if (dist(car, this.zones[3]) <= radius) {
        this.delivered[i] = true;
        car.hp = 0;
        car.path = [];
        car.seen = false;
        car.v = 0;
        this.call(
          g,
          "救護車" + car.ambulance + "、南口を通過。もう一台、聞こえるか？",
        );
      }
    }
    if (this.count === 2) return finish("勝利", tr("救護車2台が南口を通過"));
    if (g.elapsed + 1e-8 >= g.stage.time)
      return finish(
        "敗北",
        tr("時間切れ　南口通過 ") + this.count + tr("/2台"),
      );
  }
  guidance(g: Game) {
    if (this.radio && g.elapsed < this.until) return savedMessage(this.radio);
    const waiting = this.cars.find((u) => u.hp && u.waiting);
    if (waiting)
      return (
        waiting.d.name + tr("は待機中。「発進」で護衛と合流させてください。")
      );
    if (
      !this.response &&
      g.elapsed > 8 &&
      g.canAccelerate &&
      !g.fast &&
      g.team(0).some((u) => u.path.length)
    )
      return tr(
        "救護所までの移動は4倍速で進められます。敵を見つけると元の速さに戻ります。",
      );
    if (!this.response)
      return tr(
        "全隊でAへ向かうか、西隊をA、東隊をBへ。救護車は合流すると出発します。",
      );
    const other = this.zones.slice(0, 2).find((z) => z.owner !== 0);
    if (other)
      return (
        tr("次は") +
        other.label +
        tr("を迎えに。護衛が離れる時は救護車を停止できます。")
      );
    if (this.lost)
      return tr("中央橋は奪われましたが、救護車2台が南口に着けば勝利です。");
    return tr(
      "救護車は南口へ自動走行中。中央橋を守り、南橋に護衛を残してください。",
    );
  }
}
