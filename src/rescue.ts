import { tr, savedMessage } from "./i18n.ts";
import { center, dist, grid, type Point } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import { radius, captureSeconds, type Mission } from "./missions.ts";

type Site = Mission["zones"][number];
const at = (x: number, z: number) => z * grid + x;
const near = (u: Point, p: Point) => dist(u, p) <= radius;
export const pickupRadius = 22;

export class Rescue {
  junction: Site;
  post: Site;
  home: Site;
  landmarks = [
    { label: tr("検問所"), cell: at(35, 9) },
    { label: tr("採石場"), cell: at(9, 21) },
    { label: tr("小道入口"), cell: at(34, 31) },
  ];
  positions = [at(16, 43), at(7, 21), at(33, 9), at(8, 19)];
  guard!: Unit;
  west!: Unit;
  north!: Unit;
  flank!: Unit;
  car!: Unit;
  contacted = false;
  unlocked = false;
  repairedAt?: number;
  recovered = false;
  carrier?: Unit;
  dropped?: Point;
  private westSent = false;
  private westMovesAt = Infinity;
  private northSent = false;
  private broadcastUntil = 0;
  private message = "";
  checkpoint() {
    return {
      contacted: this.contacted,
      unlocked: this.unlocked,
      repairedAt: this.repairedAt,
      recovered: this.recovered,
      carrier: this.carrier?.id,
      dropped: this.dropped,
      westSent: this.westSent,
      // JSON turns Infinity into null, which would launch the patrol early.
      westMovesAt: this.unlocked ? this.westMovesAt : undefined,
      northSent: this.northSent,
      broadcastUntil: this.broadcastUntil,
      message: this.message,
    };
  }
  constructor(junction: Site, post: Site, home: Site) {
    this.junction = junction;
    this.post = post;
    this.home = home;
  }
  get repaired() {
    return this.repairedAt !== undefined;
  }
  get saved() {
    return this.repaired && this.car.hp > 0;
  }
  updateCarLabel() {
    this.junction.label = this.repaired
      ? this.saved
        ? tr("修理済み")
        : tr("車両破壊")
      : this.recovered
        ? tr("避難済み")
        : tr("故障車");
  }
  setup(g: Game) {
    [this.guard, this.west, this.north, this.flank] = g.team(1);
    // The stranded patrol is scenery until fixed. It never costs a deployment slot.
    const p = center(at(24, 43));
    this.car = {
      ...this.west,
      ...p,
      d: { ...this.west.d, name: tr("第12小隊"), cost: 0 },
      goal: p,
      side: 0,
      id: g.all.length,
      support: true,
      yaw: -2.3,
      path: [],
      cool: [0],
    };
    this.car.y = g.alt(this.car);
    g.all.push(this.car);
  }
  firstContact(g: Game) {
    if (this.contacted || !g.team(1).some((u) => u.seen)) return false;
    this.contacted = true;
    return true;
  }
  cpu(g: Game) {
    // The sentry closes to the bend after taking fire, never retreats up the road.
    if (
      this.guard.hp &&
      this.guard.hp < this.guard.d.hp &&
      !this.guard.path.length &&
      dist(this.guard, this.junction) > 131
    ) {
      g.move([this.guard], center(at(18, 43)));
    }
    if (g.elapsed >= this.westMovesAt && !this.westSent) {
      this.westSent = true;
      if (this.flank.hp) {
        for (const [x, z] of [
          [4, 34],
          [7, 44],
          [15, 47],
          [19, 45],
        ])
          g.move([this.flank], center(at(x, z)), true);
      }
      if (this.west.hp) {
        for (const [x, z] of [
          [4, 34],
          [7, 44],
          [15, 47],
          [24, 44],
        ])
          g.move([this.west], center(at(x, z)), true);
      }
    }
    if (this.recovered && !this.northSent) {
      this.northSent = true;
      if (this.west.hp && this.westSent)
        g.move([this.west], center(at(18, 43)));
      if (this.north.hp) g.move([this.north], center(at(32, 31)));
    }
    // Press down into the junction before stopping to engage.
    if (this.westSent && this.west.hp) {
      if (
        dist(this.west, this.junction) < 105 &&
        g.acquire(this.west, this.west.d.guns[0])
      ) {
        this.west.path = [];
      } else if (!this.west.path.length) {
        const target = this.recovered ? center(at(18, 43)) : this.junction;
        if (dist(this.west, target) > 12) g.move([this.west], target);
      }
    }
  }
  private radio(g: Game, text: string) {
    this.message = text;
    this.broadcastUntil = g.elapsed + 7;
  }
  get status() {
    if (!this.unlocked) return tr("見張りを倒す");
    if (!this.recovered) return tr("記録を回収");
    return this.dropped ? tr("記録を拾う") : tr("基地へ戻る");
  }
  guidance(g: Game) {
    if (!this.unlocked) {
      if (!this.contacted)
        return tr(
          "第12小隊「車が動かない。角を曲がった先に敵がいる！」　偵察車を選び「故障車へ」を押してください。",
        );
      if (g.paused)
        return tr(
          "敵を発見。「歩兵を選択」→「故障車へ」で助けに向かわせ、左下の「再開」を押します。",
        );
      return tr(
        "射程に入ると自動で撃ちます。見張りは故障車の西、街道の曲がり角です。",
      );
    }
    if (this.dropped)
      return tr(
        "記録を運んでいた歩兵が倒れました。別の歩兵を「記録」の印まで向かわせてください。",
      );
    if (g.elapsed < this.broadcastUntil) return savedMessage(this.message);
    if (!this.recovered)
      return this.repaired
        ? tr(
            "歩兵だけなら森の小道が近道です。車両と一緒なら西の街道へ。監視所の円内に4秒いると記録を回収できます。",
          )
        : tr(
            "歩兵だけなら森の小道を登れます。故障車のそばに歩兵を1班、8秒止めると修理できます。",
          );
    if (this.choosing)
      return tr(
        "仲間と戻るなら西の街道へ。記録を持つ班だけなら、森の小道で分かれ道を避けられます。",
      );
    return tr("記録を持つ班を南の基地へ。途中でも移動先を変更できます。");
  }
  get choosing() {
    return !!this.carrier && dist(this.carrier, this.post) < 85;
  }
  roadParty(selected: Unit[]) {
    const u = this.carrier;
    if (!u?.hp) return [];
    return selected.includes(u)
      ? selected.filter((v) => v.hp && !v.side && !v.support)
      : [u];
  }
  // Follow every bend of the marked trail. An ordinary move can override this order.
  takeTrail(g: Game) {
    const u = this.carrier;
    if (!u?.hp) return;
    const line = g.world.footpaths.flat();
    const nearest = line.reduce((a, b) => (dist(u, a) < dist(u, b) ? a : b));
    const start =
      u.z >= line.at(-1)!.z
        ? line.length
        : dist(u, nearest) < 45
          ? line.indexOf(nearest)
          : 0;
    const route: Point[] = [];
    for (const p of [...line.slice(start), this.home]) {
      if (route.length && dist(route.at(-1)!, p) < 1) continue;
      const path = g.world.path(route.at(-1) ?? u, p, "foot", u.d.size);
      if (!path) return;
      route.push(...path);
    }
    u.path = route;
    u.goal = route.at(-1)!;
    u.target = undefined;
    u.march = undefined;
    u.pace = undefined;
  }
  tick(g: Game, dt: number) {
    const finish = (won: boolean, reason: string) => {
      g.result = won ? "勝利" : "敗北";
      g.mission.reason = reason;
    };
    const squads = g.team(0).filter((u) => u.d.mode === "foot");
    if (!squads.length)
      return finish(false, tr("記録を運べる歩兵がいなくなった"));
    if (!this.guard.hp && !this.unlocked) {
      this.unlocked = true;
      this.westMovesAt = g.elapsed + 15;
      this.radio(
        g,
        "第12小隊「監視所の暗証番号は四一〇七。西から車と歩兵が来る。修理に一班、8秒だけ頼めるか？」",
      );
    }
    if (this.unlocked && !this.recovered) {
      const j = this.junction,
        z = this.post;
      const fixing = squads.some((u) => near(u, j) && !u.path.length);
      if (!this.repaired) {
        j.claim = fixing ? 0 : -1;
        j.progress = fixing ? j.progress + dt : 0;
        if (j.progress + 1e-8 >= captureSeconds) {
          this.repairedAt = g.elapsed;
          j.progress = 0;
          j.owner = 0;
          this.updateCarLabel();
          this.radio(g, "第12小隊「エンジン、かかったぞ。西は任せろ」");
        }
      }
      const reader = squads.find((u) => near(u, z));
      z.contested = !!reader && g.team(1).some((u) => near(u, z));
      z.claim = reader ? 0 : -1;
      if (!reader) z.progress = 0;
      else if (!z.contested) z.progress += dt * z.rate;
      if (reader && z.progress + 1e-8 >= captureSeconds) {
        g.fast = false;
        this.recovered = true;
        this.carrier = reader;
        z.owner = 0;
        z.progress = 0;
        j.progress = 0;
        this.updateCarLabel();
        this.radio(
          g,
          this.saved
            ? "第12小隊「分かれ道で援護する。小道に回るなら、北の連中が入口に来る前に行け」"
            : "記録班「西の街道を回るか？　森を下りれば、すぐ基地だ」",
        );
      }
    }
    if (this.repaired && !this.car.hp && this.junction.owner === 0) {
      this.radio(g, "「第12小隊、応答せよ。……分かれ道からの援護が途切れた」");
      this.updateCarLabel();
      this.junction.owner = -1;
    }
    if (this.carrier && !this.carrier.hp) {
      const { x, z } = this.carrier;
      this.dropped = { x, z };
      this.carrier = undefined;
    }
    if (this.dropped) {
      const pickup = squads.find((u) => dist(u, this.dropped!) <= pickupRadius);
      if (pickup) {
        this.carrier = pickup;
        this.dropped = undefined;
        this.radio(g, "「記録はこちらで拾った。これから南へ向かう」");
      }
    }
    if (this.carrier && near(this.carrier, this.home))
      return finish(true, tr("第7監視所の通信記録を持ち帰った"));
    if (g.elapsed + 1e-8 >= g.stage.time)
      finish(false, tr("制限時間内に通信記録を持ち帰れなかった"));
  }
  get epilogue() {
    const patrol = this.saved
      ? tr("修理した第12小隊の偵察車は引き続き街道を警戒。")
      : !this.repaired
        ? tr("第12小隊は偵察車を残して退避。")
        : tr("援護に復帰した第12小隊の偵察車は戦闘中に撃破された。");
    return (
      patrol +
      tr(
        "第7監視所の記録には、ドラヴェン軍が遮断機を破って越境する様子が残っていた。敵の先頭はベルナ駅へ向かっている。駅では、北部の住民を南へ逃がす最後の避難列車の準備が始まった。",
      )
    );
  }
}
