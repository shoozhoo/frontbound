import { center, dist, grid, step } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";

const at = (x: number, z: number) => z * grid + x;
export const polderLimit = 300;
export const holdSeconds = 30;

export class Polder {
  // Same order as the fixed roster. Losses never change a unit's assignment.
  positions = [
    at(12, 15),
    at(14, 14),
    at(12, 12),
    at(10, 12),
    at(14, 10),
    at(11, 9),
    at(53, 15),
    at(51, 14),
    at(54, 13),
    at(52, 12),
    at(54, 10),
    at(50, 10),
    at(52, 8),
    at(55, 8),
    at(30, 7),
    at(33, 8),
    at(34, 6),
    at(39, 8),
    at(41, 9),
    at(43, 8),
    at(45, 10),
    at(41, 6),
    at(26, 22),
    at(34, 24),
  ];
  flank = -1;
  held = 0;
  dispatchedAt = 0;
  readonly zones: Mission["zones"];
  constructor(zones: Mission["zones"]) {
    this.zones = zones;
  }
  get achieved() {
    return this.held >= holdSeconds;
  }
  income(side: number) {
    const count = this.zones.filter(
      (z) => z.owner === side && !z.contested && z.claim === -1,
    ).length;
    return count === 3 ? 4 : count === 2 ? 1 : 0;
  }
  update(g: Game, dt: number) {
    if (this.flank < 0) {
      this.flank = this.zones.findIndex((z, i) => i < 2 && z.owner === 0);
      if (this.flank >= 0) this.dispatchedAt = g.elapsed;
    }
    const ours = this.income(0);
    if (!this.achieved) {
      this.held = ours === 4 ? this.held + dt : 0;
      if (this.held + 1e-8 >= holdSeconds) this.held = holdSeconds;
    }
    g.mission.points[0] += ours * dt;
    g.mission.points[1] += this.income(1) * dt;
  }
  guidance(g: Game) {
    if (this.achieved)
      return "3拠点の確保に成功。2か所以上を守り、300点を目指しましょう。";
    if (this.held)
      return "3拠点で毎秒4点。敵が円内に入ると連続確保が途切れます。";
    if (this.flank >= 0 && g.elapsed - this.dispatchedAt < 15)
      return (
        "偵察班「北から5隊、" +
        this.zones[this.flank].label +
        "に向かってます！」"
      );
    if (this.income(0))
      return g.mission.points[0] > polderLimit - holdSeconds * 4
        ? "あと少しで勝利。2拠点を守りましょう。"
        : "2拠点で毎秒1点。大勝を狙うなら180点までに残る拠点も確保しましょう。";
    if (this.flank >= 0)
      return "2か所を確保して得点を再開しましょう。奪い合っている拠点は数えません。";
    return "2拠点で毎秒1点、3拠点で毎秒4点。揚水場への木道は歩兵専用です。";
  }
  epilogue(major: boolean) {
    const radio = major
      ? "「敵の戦車が鉄橋を離れて、そっちの水門へ引き返した。その隙に先頭の車が橋を渡ったぞ！」"
      : "「鉄橋の向こうで敵の戦車が待ち構えていた。橋を渡れず、いったん引き返した」";
    return (
      "堤防を取り返すと、第5歩兵中隊の班長が道端の白い矢印を描き直した。撤退のとき、南を指すように自分で描いた印だ。\n「今度は北だ。カラ松林の貯木場で第12小隊が待ってるぞ」\n\n" +
      "西の第2旅団から第7中隊へ\n" +
      radio
    );
  }
  detachment(g: Game, east: boolean) {
    return g
      .team(0)
      .filter(
        (u) => u.d.mode !== "boat" && g.initialArea[u.id] === Number(east),
      );
  }
  cpu(g: Game) {
    const enemy = g.all.filter((u) => u.side);
    const advance = (u: Unit, side: number, slot: number) => {
      const z = this.zones[side];
      const goal = {
        x: z.x + ((slot % 3) - 1) * step,
        z: z.z + (1 - Math.floor(slot / 3)) * step,
      };
      if (u.hp && dist(u.goal, goal) > 1) g.move([u], goal);
    };
    // The head of each column moves first. The three at the office stay there.
    for (let i = 0; i < 14; i++) {
      const side = i < 6 ? 0 : 1,
        k = side ? i - 6 : i;
      if (g.elapsed >= 12 + Math.floor(k / 2) * 11) advance(enemy[i], side, k);
    }
    if (this.flank >= 0)
      for (let i = 17; i < 22; i++) advance(enemy[i], this.flank, i - 17);
    for (const [i, goal] of [at(19, 29), at(33, 29)].entries()) {
      const boat = enemy[22 + i];
      if (boat.hp && dist(boat.goal, center(goal)) > 1)
        g.move([boat], center(goal));
    }
  }
}
