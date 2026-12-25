import { tr } from "./i18n.ts";
import { tilePoint, dimensions, dist, flying, type Point } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";

type Zone = Mission["zones"][number];
const indexFor = (id: number) => (x: number, z: number) =>
  z * dimensions(id).columns + x;
export const point = tilePoint;
export const timberStacks = [
  [42, 94],
  [43, 94],
  [44, 94],
  [43, 95],
  [48, 90],
  [48, 91],
  [48, 92],
  [25, 54],
  [68, 66],
  [69, 67],
  [38, 80],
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
      tr("B　反転攻勢\n") +
      (major
        ? tr(
            "西と東から味方が合流し、両側を守れるようになった。第7中隊はグレン尾根を越え、北へ進め。",
          )
        : tr(
            "東の第6旅団に代わり、西の駅から列車で着いた部隊が街道を守る。第7中隊はグレン尾根を越え、北へ進め。",
          ))
    );
  return (
    tr("A　最後の峠\n") +
    (major
      ? tr(
          "東の街道は開いたが、両旅団とも損害が大きい。北進を中止する。フェル峡谷に残った部隊を集め、ノルン峠で敵を止めろ。",
        )
      : tr(
          "敵が東の街道を抜けた。南部の平野に通じる道は一つ。フェル峡谷に残った部隊を集め、ノルン峠で敵を止めろ。",
        ))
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
        .filter((u) => this.landing!.includes(g.world.cell(u)))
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
  private at = indexFor(10);
  positions = [
    this.at(23, 56),
    this.at(25, 56),
    this.at(27, 56),
    this.at(24, 54),
    this.at(26, 54),
    this.at(28, 54),
    this.at(25, 52),
    this.at(27, 52),
    this.at(29, 52),
    this.at(71, 57),
    this.at(73, 57),
    this.at(70, 55),
    this.at(72, 55),
    this.at(74, 55),
    this.at(76, 55),
    this.at(72, 53),
    this.at(74, 53),
    this.at(76, 53),
    this.at(73, 51),
    this.at(75, 51),
    this.at(55, 34),
    this.at(57, 34),
    this.at(59, 34),
    this.at(61, 34),
    this.at(56, 36),
    this.at(58, 36),
    this.at(60, 36),
    this.at(58, 32),
    // Reinforcements grouped by route: west, eastern rear, north.
    this.at(22, 52),
    this.at(24, 51),
    this.at(72, 49),
    this.at(74, 49),
    this.at(76, 49),
    this.at(53, 31),
    this.at(55, 31),
  ];
  base = this.zones[0];
  names = [tr("西隊"), tr("東隊"), tr("歩兵")];
  targets: [string, Point][] = [
    [tr("集材所"), point(41, 80)],
    [tr("見晴らし台"), point(57, 66)],
    [tr("林務所"), this.zones[1]],
  ];
  get bonus() {
    return secure(this.zones[1]);
  }
  get status() {
    return tr("戦車 ") + this.state.kills + tr("/5両");
  }
  get guidance() {
    if (this.base.progress)
      return tr("貯木場に敵が侵入。地上部隊を円内へ戻してください。");
    if (this.bonus)
      return tr("林務所を確保。最後の戦車を倒すまで旗を守りましょう。");
    if (this.state.reserves)
      return this.state.rear
        ? tr(
            "東の後続が南の林道から貯木場へ回り込みます。最後の戦車を倒す前に林務所を確保しましょう。",
          )
        : tr("北の部隊が動きました。東の後続車両は大岩の手前で待機中です。");
    return tr(
      "東の後続は南から回り込みます。貯木場にも守りを置き、歩兵は尾根を越えて林務所へ。",
    );
  }
  private rearColumn(e: Unit[]) {
    return [...e.slice(15, 20), ...e.slice(30, 33)];
  }
  opening(g: Game, e: Unit[]) {
    const yard = this.base,
      meet = point(41, 80);
    this.send(
      g,
      [...e.slice(0, 9), ...e.slice(28, 30)],
      yard,
      point(25, 56),
      point(20, 64),
      point(33, 73),
      meet,
    );
    // Both columns depart immediately. The rear tank and its escort
    // cover the eastern bend before following the lead vehicles.
    this.send(
      g,
      e.slice(9, 15),
      yard,
      point(66, 65),
      point(72, 71),
      point(82, 76),
      point(78, 84),
      point(55, 79),
      meet,
    );
    this.send(g, this.rearColumn(e), point(72, 71), point(66, 65));
  }
  update(g: Game) {
    const s = this.state;
    s.kills =
      5 -
      g.all.reduce(
        (n, u) => n + Number(u.side === 1 && u.type === 1 && u.hp > 0),
        0,
      );
    if (s.kills === 5) return tr("敵戦車5両を撃破");
    if (!s.rear && (g.elapsed >= 95 || (s.kills >= 3 && g.elapsed >= 70))) {
      s.rear = true;
      this.send(
        g,
        this.rearColumn(this.enemies(g)),
        this.base,
        point(82, 76),
        point(78, 84),
        point(69, 92),
        point(57, 97),
      );
    }
    if (!s.reserves && (s.kills >= 2 || entered(this.zones[1]))) {
      s.reserves = true;
      const e = this.enemies(g);
      this.send(g, e.slice(20, 22), this.zones[1]);
      this.send(g, e.slice(22, 24), this.base, this.zones[1], point(49, 62));
      this.send(g, e.slice(24, 26), this.base, point(66, 65), point(82, 76));
      this.send(g, e.slice(26, 27), point(48, 65));
      this.send(g, e.slice(27, 28), point(67, 66));
      this.send(g, e.slice(33, 34), this.zones[1]);
      this.send(g, e.slice(34), this.base, point(66, 65), point(82, 76));
    }
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? tr("「林務所で敵を阻止。最後の車も峠を越えた」")
      : tr(
          "「北から別の敵部隊が来た。峠道をふさがれたので、いったん山を下りる」",
        );
    return (
      tr(
        "敵戦車五両を撃破し、貯木場を確保した。西の鉄道と東の街道では、セラ双峰からの観測をもとに敵の砲撃が続いている。\n\n",
      ) +
      tr("東の第6旅団から第7中隊へ\n") +
      radio
    );
  }
}

export class Peaks extends NorthernBattle {
  private at = indexFor(11);
  positions = [
    this.at(30, 31),
    this.at(32, 31),
    this.at(29, 29),
    this.at(31, 29),
    this.at(33, 29),
    this.at(30, 27),
    this.at(32, 27),
    this.at(31, 25),
    this.at(95, 32),
    this.at(97, 32),
    this.at(94, 30),
    this.at(96, 30),
    this.at(98, 30),
    this.at(93, 28),
    this.at(95, 28),
    this.at(97, 28),
    this.at(94, 26),
    this.at(96, 26),
    this.at(62, 32),
    this.at(64, 32),
    this.at(61, 30),
    this.at(63, 30),
    this.at(62, 28),
    this.at(64, 28),
    this.at(61, 17),
    this.at(63, 17),
    this.at(61, 15),
    this.at(63, 15),
    this.at(61, 13),
    this.at(63, 13),
    this.at(61, 11),
    this.at(63, 11),
    // Two per summit and four more in the valley.
    this.at(33, 25),
    this.at(29, 25),
    this.at(97, 24),
    this.at(95, 24),
    this.at(62, 24),
    this.at(64, 24),
    this.at(62, 22),
    this.at(64, 22),
  ];
  names = [tr("西隊"), tr("東隊"), tr("歩兵")];
  targets: [string, Point][] = [
    [tr("西峰"), this.zones[0]],
    [tr("橋の分岐"), point(63, 48)],
    [tr("東峰"), this.zones[1]],
  ];
  get bonus() {
    return !this.state.lost;
  }
  get status() {
    return tr("両峰 ") + Math.floor(this.state.seconds + 1e-8) + tr("/60秒");
  }
  get guidance() {
    if (this.zones[2].claim === 1)
      return tr("見張り所が攻撃されています。谷を下った敵が円内にいます。");
    if (this.zones[0].owner === 0 && this.zones[1].owner === 0)
      return this.zones.slice(0, 2).every(secure)
        ? tr(
            "両峰を確保。北の部隊が谷を下ります。南の見張り所にも守りを残しましょう。",
          )
        : tr("山頂に敵が侵入。計時停止中です。奪われる前に撃退しましょう。");
    return this.state.first < 0
      ? tr("両峰を同時に60秒確保。歩兵は東の階段や峰を結ぶ歩道橋を使えます。")
      : tr(
          "谷の敵が動きました。山頂を奪い返されたら、再び60秒の確保が必要です。",
        );
  }
  opening(g: Game, e: Unit[]) {
    this.send(
      g,
      [...e.slice(0, 8), ...e.slice(32, 34)],
      this.zones[0],
      point(25, 45),
    );
    this.send(
      g,
      [...e.slice(8, 18), ...e.slice(34, 36)],
      this.zones[1],
      point(94, 38),
    );
  }
  update(g: Game, dt: number) {
    const s = this.state,
      [west, east, watch] = this.zones;
    if (watch.owner === 1) s.lost = true;
    if (s.first < 0) {
      if (west.owner !== 0 && east.owner !== 0) return;
      s.first = west.owner === 0 ? 0 : 1;
      // Stage the northern reserves at the fork during the first assault.
      // From their original camp they could not reach the watch post in 60s.
      const enemy = this.enemies(g);
      this.send(g, enemy.slice(24, 32), point(63, 47));
      this.send(g, enemy.slice(36), watch, point(63, 48), point(52, 55));
      const valley = enemy.slice(18, 24);
      this.send(
        g,
        valley.filter((u) => u.type === 7),
        this.zones[s.first],
        point(63, 48),
      );
      this.send(g, valley.slice(0, 1), watch, point(63, 48), point(52, 55));
      this.send(g, valley.slice(1, 2), point(52, 55), point(63, 48));
      this.send(g, valley.slice(3, 5), point(63, 48));
    }
    if (west.owner === 0 && east.owner === 0) {
      if (!s.reserves) {
        s.reserves = true;
        const e = this.enemies(g);
        this.send(g, e.slice(24, 27), watch, point(52, 55));
        this.send(g, e.slice(27, 29), west, point(63, 48));
        this.send(g, e.slice(29, 30), point(52, 55), point(63, 48));
        this.send(g, e.slice(30, 31), east, point(63, 48));
        this.send(g, e.slice(31, 32), point(63, 48));
      }
      if (secure(west) && secure(east)) s.seconds += dt;
      if (s.seconds + 1e-8 >= 60) {
        s.seconds = 60;
        return tr("両峰を60秒間確保");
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
        this.send(g, squads.slice(1), this.zones[1 - i], point(63, 48));
      }
    }
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? tr(
          "「南の見張り所からの報告で、踏切で敵戦車を阻止。駅は無事だ。列車の運行を再開する」",
        )
      : tr(
          "「線路への砲撃はやんだが、敵の戦車が駅に入ってきた。駅を離れて線路の南まで下がる」",
        );
    return (
      tr(
        "両峰の観測所を押さえた一分間に、中央の部隊が谷を抜けた。ノルン高地で川を挟み、敵の北部軍司令部と向き合う。\n\n",
      ) +
      tr("西の第2旅団から第7中隊へ\n") +
      radio
    );
  }
}

export class Bridges extends NorthernBattle {
  private at = indexFor(12);
  positions = [
    this.at(91, 29),
    this.at(93, 29),
    this.at(95, 29),
    this.at(97, 29),
    this.at(99, 29),
    this.at(101, 29),
    this.at(119, 22),
    this.at(121, 22),
    this.at(123, 22),
    this.at(95, 27),
    this.at(97, 27),
    this.at(103, 27),
    this.at(97, 99),
    this.at(99, 99),
    this.at(101, 99),
    this.at(103, 99),
    this.at(105, 99),
    this.at(98, 97),
    this.at(119, 105),
    this.at(121, 105),
    this.at(123, 105),
    this.at(100, 101),
    this.at(102, 101),
    this.at(108, 61),
    this.at(110, 61),
    this.at(107, 63),
    this.at(109, 64),
    this.at(93, 56),
    this.at(95, 56),
    this.at(93, 58),
    this.at(95, 58),
    this.at(94, 54),
    this.at(122, 55),
    this.at(124, 55),
    this.at(121, 57),
    this.at(123, 57),
    // Three each on the north road, south road and at HQ.
    this.at(117, 22),
    this.at(119, 24),
    this.at(121, 24),
    this.at(117, 105),
    this.at(119, 103),
    this.at(121, 103),
    this.at(110, 65),
    this.at(112, 65),
    this.at(113, 62),
  ];
  base = this.zones[3];
  landing = [this.at(101, 109), this.at(103, 109)];
  names = [tr("北隊"), tr("南隊"), tr("先発隊")];
  targets: [string, Point][] = [
    [tr("北詰所"), this.zones[0]],
    [tr("南詰所"), this.zones[1]],
    [tr("司令部"), this.zones[2]],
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
    return this.locked(this.zones[2]) ? tr("詰所を確保") : tr("司令部を制圧");
  }
  get guidance() {
    if (this.base.progress)
      return tr("自軍本部に侵入！　20秒以内に地上部隊を円内へ。");
    if (this.state.reserves)
      return this.locked(this.zones[2])
        ? tr("詰所を取り戻すまで司令部の制圧は中断します。")
        : tr("両橋に敵の増援が接近。詰所の守りを残して司令部へ。");
    if (this.state.recalled)
      return tr("先発隊から連絡。南の歩兵が詰所へ引き返しています。");
    return tr(
      "北か南の詰所を取ってから司令部へ。西岸の保守道で二つの橋を行き来できます。",
    );
  }
  opening(g: Game, e: Unit[]) {
    this.send(g, e.slice(0, 9), this.base, point(72, 29), point(60, 49));
    this.send(
      g,
      e.slice(12, 21),
      this.base,
      point(98, 99),
      point(72, 99),
      point(54, 82),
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
        ...(s.first ? [point(101, 59), point(109, 62), point(99, 73)] : []),
      );
      this.send(g, e.slice(32, 36), this.zones[s.first]);
      // The two detachments on the eastern road try to take back both crossings.
      this.send(g, e.slice(36, 39), north);
      this.send(g, e.slice(39, 42), south);
      this.send(g, e.slice(42), this.zones[1 - s.first]);
    }
    if (hq.owner === 0 && !this.locked(hq)) return tr("敵司令部を制圧");
    return undefined;
  }
  epilogue(major: boolean) {
    const radio = major
      ? tr(
          "「両方の橋を押さえてくれたから、敵の増援は来なかった。東の街道を抜けてノルン高地に向かう」",
        )
      : tr(
          "「北から回り込んだ敵に街道をふさがれた。東からの合流は無理だ。南へ退く」",
        );
    return (
      tr(
        "合同部隊が東岸の司令部を占領した。ドラヴェン軍の反撃命令が途絶え、各地の戦況が北部軍司令部に届き始めた。\n\n",
      ) +
      tr("東の第6旅団から第7中隊へ\n") +
      radio
    );
  }
}
