import { tr } from "./i18n.ts";
import { dimensions, dist, step } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";

const at = (x: number, z: number) => z * dimensions(9).columns + x;
export const polderLimit = 300;
export const holdSeconds = 30;
const flankDelay = 90;

export class Polder {
  // Same order as the fixed roster. Losses never change a unit's assignment.
  positions = [
    at(19, 27),
    at(21, 26),
    at(19, 24),
    at(17, 24),
    at(21, 22),
    at(18, 21),
    at(78, 27),
    at(76, 26),
    at(79, 25),
    at(77, 24),
    at(79, 22),
    at(75, 22),
    at(77, 20),
    at(80, 20),
    at(46, 15),
    at(49, 16),
    at(50, 14),
    at(55, 15),
    at(57, 16),
    at(59, 15),
    at(61, 17),
    at(57, 13),
    at(38, 35),
    at(51, 37),
    // West and east flank patrols, followed by two office guards.
    at(4, 46),
    at(6, 46),
    at(94, 51),
    at(93, 52),
    at(49, 11),
    at(48, 12),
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
      return tr("3拠点の確保に成功。2か所以上を守り、300点を目指しましょう。");
    if (this.held)
      return tr("3拠点で毎秒4点。敵が円内に入ると連続確保が途切れます。");
    if (this.flank >= 0 && g.elapsed - this.dispatchedAt < 15)
      return (
        tr("偵察班「北から5隊、") +
        this.zones[this.flank].label +
        tr("に向かってます！」")
      );
    if (
      this.flank >= 0 &&
      g.elapsed - this.dispatchedAt >= flankDelay &&
      g.elapsed - this.dispatchedAt < flankDelay + 15 &&
      g.all
        .filter((u) => u.side)
        .slice(24, 28)
        .some((u) => u.hp)
    )
      return tr("両岸の外側から敵が接近。水門と揚水場に守りを残してください。");
    if (this.income(0))
      return g.mission.points[0] > polderLimit - holdSeconds * 4
        ? tr("あと少しで勝利。2拠点を守りましょう。")
        : tr(
            "2拠点で毎秒1点。大勝を狙うなら180点までに残る拠点も確保しましょう。",
          );
    if (this.flank >= 0)
      return tr(
        "2か所を確保して得点を再開しましょう。奪い合っている拠点は数えません。",
      );
    return tr("2拠点で毎秒1点、3拠点で毎秒4点。揚水場への木道は歩兵専用です。");
  }
  epilogue(major: boolean) {
    const radio = major
      ? tr("「敵戦車が鉄橋を離れ、水門へ引き返した。先頭の車が橋を渡った」")
      : tr(
          "「鉄橋の向こうで敵の戦車が待ち構えていた。橋を渡れず、いったん引き返した」",
        );
    return (
      tr(
        "ラウ湖湿原の堤防を奪還。北へ進む道が開き、合同部隊はダルムの森の貯木場へ向かった。\n\n",
      ) +
      tr("西の第2旅団から第7中隊へ\n") +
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
    if (this.flank >= 0) {
      for (let i = 17; i < 22; i++) advance(enemy[i], this.flank, i - 17);
      // Trigger off the first capture, even if the player has since lost it.
      if (g.elapsed >= this.dispatchedAt + flankDelay) {
        for (const [k, u] of enemy.slice(24, 28).entries())
          advance(u, k < 2 ? 0 : 1, 6 + (k % 2));
      }
      for (const [i, u] of enemy.slice(28).entries()) advance(u, 2, i);
    }
    for (const [i, goal] of [at(27, 41), at(51, 43)].entries()) {
      const boat = enemy[22 + i];
      if (boat.hp && dist(boat.goal, g.world.center(goal)) > 1)
        g.move([boat], g.world.center(goal));
    }
  }
}
