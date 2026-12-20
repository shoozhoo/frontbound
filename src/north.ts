import { cell, center, dist, flying, grid, type Point } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";

type Zone = Mission["zones"][number];
const at = (x: number, z: number) => z * grid + x;
export const point = (x: number, z: number) => center(at(x, z));
export const timberStacks = [
  [28, 55],
  [28, 57],
  [29, 57],
  [28, 58],
  [33, 53],
  [33, 54],
  [33, 55],
  [12, 23],
  [49, 32],
  [50, 33],
  [25, 46],
];
const secure = (z: Zone) => z.owner === 0 && !z.contested && z.claim !== 1;
const entered = (z: Zone) => z.claim === 0 || z.contested || z.owner === 0;

export function frontRoute(stars: number[]) {
  const streak = (start: number) =>
    [0, 1, 2].every((i) => stars[start + i] === 3);
  return streak(6) || streak(7) ? "B" : "A";
}
export function frontOrders(stars: number[], major: boolean) {
  if (frontRoute(stars) === "B")
    return (
      "B　反転攻勢\n" +
      (major
        ? "西と東から味方が合流し、両側を守れるようになった。第7中隊は灰岩尾根を越え、北へ進め。"
        : "東の第6旅団に代わり、西の駅から列車で着いた部隊が街道を守る。第7中隊は灰岩尾根を越え、北へ進め。")
    );
  return (
    "A　最後の峠\n" +
    (major
      ? "東の街道は開いたが、北へ進む部隊を両側から守るだけの兵がいない。孤立を避けるため、北部の全部隊は白峰峠を通って撤退せよ。"
      : "東の街道を抜けた敵が、我々の背後に回ろうとしている。帰り道を断たれる前に、北部の全部隊は白峰峠を通って撤退せよ。")
  );
}

// Keep the roster indices stable after casualties. Orders use normal paths,
// including their saved intermediate waypoints, and fire once per event.
export abstract class NorthernBattle {
  abstract positions: number[];
  abstract names: string[];
  abstract targets: [string, Point][];
  abstract get bonus(): boolean;
  abstract get status(): string;
  abstract get guidance(): string;
  abstract epilogue(major: boolean): string;
  abstract opening(g: Game, enemy: Unit[]): void;
  abstract update(g: Game, dt: number): string | undefined;
  base?: Zone;
  landing?: number[];
  zones: Zone[];
  state = {
    started: false,
    first: -1,
    reserves: false,
    seconds: 0,
    lost: false,
    kills: 0,
    forward: [] as number[],
    recalled: false,
    transferred: [true, true],
    rear: false,
  };
  constructor(zones: Zone[]) {
    this.zones = zones;
  }
  locked(_z: Zone) {
    return false;
  }
  setup(g: Game) {
    if (this.landing)
      this.state.forward = g
        .team(0)
        .filter((u) => this.landing!.includes(cell(u)))
        .map((u) => u.id);
  }
  detachment(g: Game, i: number) {
    return g.team(0).filter((u) => {
      if (u.d.mode === "boat") return false;
      const advance = this.state.forward.includes(u.id);
      if (i === 2) return this.landing ? advance : u.type === 7;
      return !advance && g.initialArea[u.id] === i;
    });
  }
  protected enemies(g: Game) {
    return g.all.filter((u) => u.side);
  }
  protected send(g: Game, team: Unit[], goal: Point, ...waypoints: Point[]) {
    for (const u of team) {
      if (!u.hp) continue;
      const path = flying(u.d.mode) ? [goal] : [...waypoints, goal];
      path.forEach((p, i) => g.move([u], p, i > 0));
    }
  }
  cpu(g: Game) {
    const enemy = this.enemies(g);
    if (!this.state.started) {
      this.state.started = true;
      this.opening(g, enemy);
    }
    for (const u of enemy) {
      if (
        !u.hp ||
        u.d.mode !== "strike" ||
        u.target?.hp ||
        (this.landing && !this.state.reserves)
      )
        continue;
      const target = g
        .team(0)
        .filter((t) => t.seen && !flying(t.d.mode))
        .sort((a, b) => dist(u, a) - dist(u, b))[0];
      if (target) g.order([u], target);
    }
  }
}

export class Timber extends NorthernBattle {
  positions = [
    at(17, 21),
    at(19, 21),
    at(21, 21),
    at(18, 19),
    at(20, 19),
    at(22, 19),
    at(19, 17),
    at(21, 17),
    at(23, 17),
    at(50, 23),
    at(52, 23),
    at(49, 21),
    at(51, 21),
    at(53, 21),
    at(55, 21),
    at(51, 19),
    at(53, 19),
    at(55, 19),
    at(52, 17),
    at(54, 17),
    at(41, 16),
    at(43, 16),
    at(45, 16),
    at(47, 16),
    at(42, 18),
    at(44, 18),
    at(46, 18),
    at(44, 14),
  ];
  base = this.zones[0];
  names = ["西隊", "東隊", "歩兵"];
  targets: [string, Point][] = [
    ["集材所", point(27, 47)],
    ["見晴らし台", point(42, 36)],
    ["林務所", this.zones[1]],
  ];
  get bonus() {
    return secure(this.zones[1]);
  }
  get status() {
    return "戦車 " + this.state.kills + "/5両";
  }
  get guidance() {
    if (this.base.progress)
      return "貯木場に敵が侵入。地上部隊を円内へ戻してください。";
    if (this.bonus)
      return "林務所を確保。最後の戦車を倒すまで旗を守りましょう。";
    if (this.state.reserves)
      return this.state.rear
        ? "東の後続部隊が貯木場へ向かっています。最後の戦車を倒す前に林務所を確保しましょう。"
        : "北の部隊が動きました。東の後続車両は大岩の手前で待機中です。";
    return "西の林道が近道です。集材所で迎え撃つ間に、歩兵は尾根の道で林務所へ。";
  }
  opening(g: Game, e: Unit[]) {
    const yard = this.base,
      meet = point(27, 47);
    this.send(
      g,
      e.slice(0, 9),
      yard,
      point(12, 25),
      point(10, 37),
      point(19, 41),
      meet,
    );
    // Both columns depart immediately. The rear tank and its escort
    // cover the eastern bend before following the lead vehicles.
    this.send(
      g,
      e.slice(9, 15),
      yard,
      point(47, 31),
      point(51, 38),
      point(59, 45),
      point(55, 50),
      point(39, 46),
      meet,
    );
    this.send(g, e.slice(15, 20), point(51, 38), point(47, 31));
  }
  update(g: Game) {
    const s = this.state;
    s.kills =
      5 -
      g.all.reduce(
        (n, u) => n + Number(u.side === 1 && u.type === 1 && u.hp > 0),
        0,
      );
    if (s.kills === 5) return "敵戦車5両を撃破";
    if (!s.rear && g.elapsed >= 128) {
      s.rear = true;
      this.send(
        g,
        this.enemies(g).slice(15, 20),
        this.base,
        point(59, 45),
        point(55, 50),
        point(39, 46),
        point(27, 47),
      );
    }
    if (!s.reserves && (s.kills >= 2 || entered(this.zones[1]))) {
      s.reserves = true;
      const e = this.enemies(g);
      this.send(g, e.slice(20, 22), this.zones[1]);
      this.send(g, e.slice(22, 24), this.base, this.zones[1], point(34, 34));
      this.send(g, e.slice(24, 26), this.base, point(47, 31), point(59, 45));
      this.send(g, e.slice(26, 27), point(33, 36));
      this.send(g, e.slice(27), point(48, 32));
    }
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? "「林務所で敵を食い止めてくれたおかげで、峠道を通れた。最後の車も今、峠を越えたよ」"
      : "「北から別の敵部隊が来た。峠道をふさがれたので、いったん山を下りる」";
    return (
      "林道を下ってきた戦車五両を撃破し、貯木場を守り切った。第12小隊長が車の屋根に地図を広げ、セラ双峰を指さした。\n「次はこの二つの山だ。敵が山頂から、味方の列車や車の動きを見張ってる」\n\n" +
      "東の第6旅団から第7中隊へ\n" +
      radio
    );
  }
}

export class Peaks extends NorthernBattle {
  positions = [
    at(11, 16),
    at(13, 16),
    at(10, 14),
    at(12, 14),
    at(14, 14),
    at(11, 12),
    at(13, 12),
    at(12, 10),
    at(55, 20),
    at(57, 20),
    at(54, 18),
    at(56, 18),
    at(58, 18),
    at(53, 16),
    at(55, 16),
    at(57, 16),
    at(54, 14),
    at(56, 14),
    at(31, 20),
    at(33, 20),
    at(30, 18),
    at(32, 18),
    at(31, 16),
    at(33, 16),
    at(30, 8),
    at(32, 8),
    at(30, 6),
    at(32, 6),
    at(30, 4),
    at(32, 4),
    at(30, 2),
    at(32, 2),
  ];
  names = ["西隊", "東隊", "歩兵"];
  targets: [string, Point][] = [
    ["西峰", this.zones[0]],
    ["橋の分岐", point(31, 30)],
    ["東峰", this.zones[1]],
  ];
  get bonus() {
    return !this.state.lost;
  }
  get status() {
    return "両峰 " + Math.floor(this.state.seconds + 1e-8) + "/60秒";
  }
  get guidance() {
    if (this.zones[2].claim === 1)
      return "見張り所が攻撃されています。谷を下った敵が円内にいます。";
    if (this.zones[0].owner === 0 && this.zones[1].owner === 0)
      return this.zones.slice(0, 2).every(secure)
        ? "両峰を確保。北の部隊が谷を下ります。南の見張り所にも守りを残しましょう。"
        : "山頂に敵が侵入。計時停止中です。奪われる前に撃退しましょう。";
    return this.state.first < 0
      ? "両峰を同時に60秒確保。歩兵は東の階段や峰を結ぶ歩道橋を使えます。"
      : "谷の敵が動きました。山頂を奪い返されたら、再び60秒の確保が必要です。";
  }
  opening(g: Game, e: Unit[]) {
    this.send(g, e.slice(0, 8), this.zones[0], point(8, 27));
    this.send(g, e.slice(8, 18), this.zones[1], point(55, 25));
  }
  update(g: Game, dt: number) {
    const s = this.state,
      [west, east, watch] = this.zones;
    if (watch.owner === 1) s.lost = true;
    if (s.first < 0) {
      if (west.owner !== 0 && east.owner !== 0) return;
      s.first = west.owner === 0 ? 0 : 1;
      const valley = this.enemies(g).slice(18, 24);
      this.send(
        g,
        valley.filter((u) => u.type === 7),
        this.zones[s.first],
        point(31, 30),
      );
      this.send(g, valley.slice(0, 1), watch, point(31, 30), point(22, 36));
      this.send(g, valley.slice(1, 2), point(22, 36), point(31, 30));
      this.send(g, valley.slice(3, 5), point(31, 30));
    }
    if (west.owner === 0 && east.owner === 0) {
      if (!s.reserves) {
        s.reserves = true;
        const e = this.enemies(g);
        this.send(g, e.slice(24, 27), watch, point(31, 30), point(22, 36));
        this.send(g, e.slice(27, 29), west, point(31, 30));
        this.send(g, e.slice(29, 30), point(22, 36), point(31, 30));
        this.send(g, e.slice(30, 31), east, point(31, 30));
        this.send(g, e.slice(31), point(31, 30));
      }
      if (secure(west) && secure(east)) s.seconds += dt;
      if (s.seconds + 1e-8 >= 60) {
        s.seconds = 60;
        return "両峰を60秒間確保";
      }
    } else s.seconds = 0;
    for (const i of [0, 1]) {
      const z = this.zones[i];
      if (z.owner === 0) s.transferred[i] = false;
      if (z.owner !== 1 || !secure(this.zones[1 - i]) || s.transferred[i])
        continue;
      const squads = this.enemies(g).filter(
        (u) => u.hp && u.type === 7 && dist(u, z) <= 56,
      );
      if (squads.length > 1) {
        s.transferred[i] = true;
        this.send(g, squads.slice(1), this.zones[1 - i], point(31, 30));
      }
    }
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? "「見張り所から戦車が来ると聞いて、踏切で待ち伏せできた。駅は無事だ。列車を出すぞ」"
      : "「線路への砲撃はやんだが、敵の戦車が駅に入ってきた。駅を離れて線路の南まで下がる」";
    return (
      "第7中隊が二つの観測所を奪い、敵は山頂から味方の動きを追えなくなった。一分後、谷を抜けた部隊から無線が入った。\n「白峰高地まで来た。川の向こうに敵の司令部が見える」\n\n" +
      "西の第2旅団から第7中隊へ\n" +
      radio
    );
  }
}

export class Bridges extends NorthernBattle {
  positions = [
    at(43, 6),
    at(45, 6),
    at(47, 6),
    at(49, 6),
    at(51, 6),
    at(53, 6),
    at(48, 8),
    at(50, 8),
    at(52, 8),
    at(47, 4),
    at(49, 4),
    at(53, 4),
    at(53, 57),
    at(55, 57),
    at(57, 57),
    at(59, 57),
    at(61, 57),
    at(54, 55),
    at(56, 55),
    at(58, 55),
    at(60, 55),
    at(56, 59),
    at(58, 59),
    at(48, 31),
    at(50, 31),
    at(47, 33),
    at(49, 34),
    at(38, 24),
    at(40, 24),
    at(38, 26),
    at(40, 26),
    at(39, 22),
    at(58, 24),
    at(60, 24),
    at(57, 26),
    at(59, 26),
  ];
  base = this.zones[3];
  landing = [at(51, 62), at(53, 62)];
  names = ["北隊", "南隊", "先発隊"];
  targets: [string, Point][] = [
    ["北詰所", this.zones[0]],
    ["南詰所", this.zones[1]],
    ["司令部", this.zones[2]],
  ];
  get bonus() {
    return this.zones.slice(0, 2).every(secure);
  }
  locked(z: Zone) {
    return (
      z === this.zones[2] && !secure(this.zones[0]) && !secure(this.zones[1])
    );
  }
  get status() {
    return this.locked(this.zones[2]) ? "詰所を確保" : "司令部を制圧";
  }
  get guidance() {
    if (this.base.progress)
      return "自軍本部に侵入！　20秒以内に地上部隊を円内へ。";
    if (this.state.reserves)
      return this.locked(this.zones[2])
        ? "詰所を取り戻すまで司令部の制圧は中断します。"
        : "敵の予備隊と航空隊が出撃。詰所を守りながら司令部へ。";
    if (this.state.recalled)
      return "先発隊から連絡。南の歩兵が詰所へ引き返しています。";
    return "北か南の詰所を取ってから司令部へ。西岸の保守道で二つの橋を行き来できます。";
  }
  opening(g: Game, e: Unit[]) {
    this.send(g, e.slice(0, 9), this.base, point(26, 6), point(20, 26));
    this.send(
      g,
      e.slice(12, 21),
      this.base,
      point(48, 57),
      point(26, 57),
      point(16, 50),
    );
    this.send(g, e.slice(21, 23), this.zones[1]);
  }
  update(g: Game) {
    const s = this.state,
      [north, south, hq] = this.zones;
    if (
      !s.recalled &&
      s.forward.some((id) => g.all[id].hp && dist(g.all[id], south) <= 56)
    ) {
      s.recalled = true;
      const squads = this.enemies(g)
        .slice(12, 21)
        .filter((u) => u.type === 7 && u.hp);
      this.send(g, squads.slice(0, 2), south);
    }
    if (!s.reserves && (north.owner === 0 || south.owner === 0)) {
      s.reserves = true;
      s.first = north.owner === 0 ? 0 : 1;
      const e = this.enemies(g);
      this.send(
        g,
        e.slice(27, 32),
        this.zones[s.first],
        ...(s.first ? [point(43, 28), point(49, 32), point(45, 39)] : []),
      );
      this.send(g, e.slice(32), this.zones[s.first]);
    }
    if (hq.owner === 0 && !this.locked(hq)) return "敵司令部を制圧";
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? "「両方の橋を押さえてくれたから、敵の増援は来なかった。東の街道を抜けて白峰高地に向かう」"
      : "「北から回り込んだ敵に街道をふさがれた。東からの合流は無理だ。南へ退く」";
    return (
      "第7中隊が川を渡り、ドラヴェン北部軍の司令部を占領した。敵の無線から、反撃を指示する声が消えた。\n第7中隊長「このまま北へ進めるか？　東の部隊を呼んでくれ」\n\n" +
      "東の第6旅団から第7中隊へ\n" +
      radio
    );
  }
}
