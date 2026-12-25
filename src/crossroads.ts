import { tr } from "./i18n.ts";
import { center, dist, grid } from "./world.ts";
import { radius, type Mission } from "./missions.ts";
import type { Game } from "./game.ts";

const at = (x: number, z: number) => z * grid + x;
export class Crossroads {
  positions = [
    at(29, 5),
    at(27, 7),
    at(30, 4),
    at(59, 30),
    at(61, 30),
    at(59, 28),
    at(61, 28),
  ];
  stations = [at(31, 13), at(32, 13), at(55, 49), at(38, 57), at(39, 57)];
  north = false;
  east = false;
  counter?: { at: number; message: string };
  reserve?: string;
  departure = 0;
  opened?: number;
  checkpoint() {
    return {
      north: this.north,
      east: this.east,
      counter: this.counter,
      reserve: this.reserve,
      opened: this.opened,
    };
  }
  get millSafe() {
    return this.zones[1].owner === 0 && !this.zones[1].contested;
  }
  get exit() {
    return this.millSafe ? this.zones[1] : center(at(36, 54));
  }
  get epilogue() {
    const route = this.millSafe
      ? tr("風車の交差点を確保し、大通りを開通させた。")
      : tr("風車の交差点を避け、南の農道を裏道として使った。");
    return (
      route +
      tr(
        "北部病院の患者を乗せた最後の救急車が麦の倉庫に到着。臨時病院が開設され、北部軍は平野から渓谷への撤退を始めた。",
      )
    );
  }
  readonly zones: Mission["zones"];
  constructor(zones: Mission["zones"]) {
    this.zones = zones;
  }
  detachment(g: Game) {
    const team = g.team(0);
    return team.filter(
      (u) =>
        ["foot", "wheel"].includes(u.d.mode) &&
        team.find((v) => v.d.mode === u.d.mode) === u,
    );
  }
  defended(g: Game) {
    const foot = g.team(0).filter((u) => u.d.mode === "foot");
    return this.zones.filter(
      (z) => z.owner === 0 && foot.some((u) => dist(u, z) <= radius),
    ).length;
  }
  income(side: number) {
    return this.zones.reduce(
      (n, z) => n + (z.owner === side ? z.income : 0),
      0,
    );
  }
  update(g: Game) {
    if (this.zones[1].owner === 0) this.opened ??= g.elapsed;
  }
  cpu(g: Game) {
    const [tank, armor, last, scout, foot, west, escort] = g.all.filter(
      (u) => u.side,
    );
    const [a, b, c] = this.zones;
    if (!this.north) {
      this.north = true;
      g.move([tank], b);
    }
    if (
      !this.east &&
      (g.elapsed >= 45 || this.zones.some((z) => z.owner >= 0))
    ) {
      this.east = true;
      g.fast = false;
      g.move([armor], b);
      g.move([scout], c);
      g.move([foot], c);
      for (const u of [west, escort]) {
        for (const [x, z] of [
          [51, 19],
          [29, 14],
        ])
          g.move([u], center(at(x, z)), true);
        g.move([u], a, true);
      }
    }
    // Public ownership and income determine the counterattack, not hidden units.
    if (
      !this.counter &&
      g.mission.points[0] >= 220 &&
      g.mission.points[0] > g.mission.points[1]
    ) {
      if (scout.hp && c.owner === 1 && c.income === 2 && b.owner === 0) {
        this.counter = {
          at: g.elapsed,
          message: tr("東の偵察車が風車へ。Bに守りを残してください。"),
        };
        g.move([scout], b);
      } else if (armor.hp && b.owner === 1 && !b.contested && c.owner === 0) {
        this.counter = {
          at: g.elapsed,
          message: tr("風車から装甲車が東へ。倉庫Cを守ってください。"),
        };
        g.move([armor], c);
      }
      if (this.counter) g.fast = false;
    }
    if (
      !this.reserve &&
      last.hp &&
      Math.max(...g.mission.points) >= 400 - 1e-7
    ) {
      // Pick an objective from public flags and income only, never hidden units.
      const target =
        this.zones
          .filter((z) => z.owner !== 1)
          .sort(
            (l, r) => l.income - r.income || dist(l, last) - dist(r, last),
          )[0] ?? b;
      this.reserve = target.label;
      g.fast = false;
      g.move([last], target);
    }
  }
  guidance(g: Game) {
    if (this.reserve)
      return (
        tr("北で待機していた敵が") +
        this.reserve +
        tr("へ。歩兵を残して拠点を守ってください。")
      );
    if (this.counter && g.elapsed < this.counter.at + 12)
      return this.counter.message;
    if (!this.east && g.elapsed >= 10)
      return tr(
        "濃い緑の生垣は視界を遮ります。歩兵は通れますが、車両は切れ目へ。",
      );
    if (!this.east)
      return tr(
        "「全選択」で風車Bか倉庫Cへ。次に「歩兵＋偵察車」→「Aへ」で丘に部隊を送れます。",
      );
    if (this.zones.some((z) => z.contested))
      return tr(
        "敵と味方が一緒にいる拠点では得点が止まります。空いた拠点を狙いましょう。",
      );
    if (!g.team(0).some((u) => u.d.mode === "foot"))
      return tr("車両での確保には8秒。敵の拠点に入ると加点を止められます。");
    if (this.income(0) <= this.income(1))
      return tr("歩兵を別の拠点へ。歩兵が守る拠点は毎秒2点です。");
    if (this.defended(g) >= 2)
      return tr("歩兵が2拠点を守っています。交戦の合間は4倍速で進められます。");
    return tr(
      "もう1か所に歩兵を残すと毎秒の得点が増えます。交戦の合間は4倍速を使えます。",
    );
  }
}
