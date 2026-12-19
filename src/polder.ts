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
      ? "「管理所の旗が替わったぞ！　こっちへ来るはずの戦車が湖に戻った。先頭がいま橋を渡った」"
      : "「湖のほう、片付いたか。……こっちは橋を渡れなかった。先に行ってくれ」";
    return (
      "西水門の壁に白い矢印が残っていた。昨日、自分たちが南へ曲がるために描いたものだ。\n第5中隊の兵が、矢印の反対側にも先を描き足した。\n\n西の第2旅団からの無線\n" +
      radio
    );
  }
  // Split by type, preserving assignments when units are lost or repositioned.
  detachment(g: Game, east: boolean) {
    const counts = new Map<number, number>();
    return g.all.filter((u) => {
      if (u.side || u.d.mode === "boat") return false;
      const index = counts.get(u.type) ?? 0;
      counts.set(u.type, index + 1);
      const toEast =
        u.type === 1 || u.type === 3 ? index % 2 === 0 : index % 2 === 1;
      return u.hp && toEast === east;
    });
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
