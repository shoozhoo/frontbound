import { tr } from "./i18n.ts";
import { center, dist, grid } from "./world.ts";
import type { Game, Unit } from "./game.ts";
import { radius, captureSeconds, type Mission } from "./missions.ts";

type Site = Mission["zones"][number];
const at = (x: number, z: number) => z * grid + x;
export const breachTime = 20;
export const firstWhistle = 60;
export const finalPush = 120;
export const departureDuration = 8;

export class Railway {
  positions = [at(11, 10), at(52, 10), at(50, 12), at(54, 12), at(50, 18)];
  stations = [at(9, 49), at(10, 49), at(48, 35), at(34, 21), at(51, 17)];
  points: Site;
  signal: Site;
  westSent = false;
  eastSent = false;
  lastSent = false;
  whistles = 0;
  private autoSpedUp = false;
  checkpoint() {
    return {
      westSent: this.westSent,
      eastSent: this.eastSent,
      lastSent: this.lastSent,
      whistles: this.whistles,
      autoSpedUp: this.autoSpedUp,
    };
  }
  departure = 0;
  constructor(points: Site, signal: Site) {
    this.points = points;
    this.signal = signal;
    points.owner = signal.owner = 0;
  }
  setup(g: Game) {
    // The vehicle coming over the western bridge was hit at the border.
    g.team(1)[0].hp = 105;
  }
  get saved() {
    return this.signal.owner === 0 && !this.signal.contested;
  }
  get epilogue() {
    const signal = this.saved
      ? tr("東の信号所から青信号が出た。")
      : tr("信号が使えず、駅員が手旗を振って通過を許可した。");
    return (
      signal +
      tr(
        "二度目の汽笛が響き、北部の住民を乗せた最後の避難列車がベルナ駅の分岐を通過した。線路は閉鎖され、北部病院に残る患者は救急車で運ぶことになった。",
      )
    );
  }
  cpu(g: Game) {
    // Fixed slots are retained even if a patrol was intercepted before its cue.
    const [armor, scout, escort, flank, last] = g.all.filter((u) => u.side);
    const send = (u: Unit, waypoints: number[][], goal: Site) => {
      if (!u.hp) return;
      for (const [x, z] of waypoints) g.move([u], center(at(x, z)), true);
      g.move([u], goal, true);
    };
    if (!this.westSent) {
      this.westSent = true;
      send(
        armor,
        [
          [18, 17],
          [18, 23],
          [22, 30],
        ],
        this.points,
      );
    }
    if (this.whistles && !this.eastSent) {
      this.eastSent = true;
      send(
        scout,
        [
          [50, 18],
          [48, 26],
        ],
        this.signal,
      );
      send(
        escort,
        [
          [50, 18],
          [48, 26],
        ],
        this.signal,
      );
      send(
        flank,
        [
          [50, 18],
          [34, 23],
        ],
        this.points,
      );
    }
    if (!this.lastSent && g.elapsed + 1e-8 >= finalPush) {
      this.lastSent = true;
      send(
        last,
        [
          [48, 26],
          [46, 34],
        ],
        this.points,
      );
    }
    // If the signal has fallen, the scout can leave its escort there and press west.
    if (
      this.signal.owner === 1 &&
      scout.hp &&
      !scout.path.length &&
      dist(scout, this.signal) <= radius
    )
      g.move([scout], this.points);
  }
  guidance(g: Game) {
    if (this.points.progress)
      return tr(
        "駅員「線路の分岐に敵がいる！」　円内に1隊戻すと侵入時間がゼロに戻ります。",
      );
    if (this.points.contested)
      return tr("線路の分岐で交戦中。円内に味方がいる間は守れます。");
    if (this.autoSpedUp && g.fast)
      return tr(
        "ベルナ駅「青信号を確認」　分岐を通過するまで4倍速で進みます。",
      );
    if (g.elapsed >= finalPush)
      return g.elapsed < finalPush + 12
        ? tr(
            "ベルナ駅「住民の乗車完了。発車しました」　二度目の汽笛まで分岐を守ってください。",
          )
        : tr(
            "避難列車が線路の分岐に接近中。二度目の汽笛まで持ち場を守ってください。",
          );
    if (!this.whistles && g.elapsed >= 25 && g.elapsed < 38)
      return tr(
        "線路の分岐は円内に1隊いれば守れます。戦闘が終われば「4倍速」で待ち時間を短縮できます。",
      );
    if (!this.whistles)
      return g.elapsed < 25
        ? tr(
            "ベルナ駅「住民が乗車中です。西の橋に敵装甲車！」　「全選択」→「線路の分岐へ」で迎撃してください。",
          )
        : tr(
            "残り2分で東の信号が消えます。線路の分岐に守りを残し、信号所へ1隊を。",
          );
    if (g.elapsed < firstWhistle + 14)
      return tr(
        "一度目の汽笛で東の信号が消えました。復旧は副任務です。分岐の守りを優先してください。",
      );
    if (this.signal.contested)
      return tr("信号所で交戦中。線路の分岐にも守りを残してください。");
    if (!this.saved)
      return tr(
        "信号所の円に歩兵なら4秒、車両なら8秒いれば信号が戻ります。線路の分岐の防衛を優先してください。",
      );
    return tr("信号所「青に戻った。列車が通るまで分岐を頼む」");
  }
  tick(g: Game, dt: number) {
    const friends = g.team(0),
      enemies = g.team(1);
    const fail = (reason: string) => {
      g.result = "敗北";
      g.mission.reason = reason;
    };
    if (!friends.length) return fail(tr("線路の分岐を守る部隊が全滅した"));
    if (!this.whistles && g.elapsed + 1e-8 >= firstWhistle) {
      this.whistles = 1;
      this.signal.owner = -1;
      g.fast = false;
    }
    const p = this.points,
      s = this.signal;
    const near = (site: Site) => (u: Unit) => dist(u, site) <= radius;
    const player = friends.some(near(p)),
      enemy = enemies.some(near(p));
    p.contested = player && enemy;
    p.progress = enemy && !player ? p.progress + dt : 0;
    p.claim = p.progress ? 1 : -1;
    if (p.progress + 1e-8 >= breachTime)
      return fail(tr("敵が線路の分岐を20秒間占拠した"));
    const a = friends.filter(near(s)),
      b = enemies.filter(near(s));
    s.contested = !!a.length && !!b.length;
    const side = a.length ? 0 : b.length ? 1 : -1;
    if (s.contested || side === s.owner || side === -1) {
      s.progress = 0;
      s.claim = -1;
    } else {
      if (s.claim !== side) s.progress = 0;
      s.claim = side;
      s.rate = (side ? b : a).some((u) => u.d.mode === "foot") ? 2 : 1;
      s.progress += dt * s.rate;
      if (s.progress + 1e-8 >= captureSeconds) {
        s.owner = side;
        s.claim = -1;
        s.progress = 0;
      }
    }
    const finalWave =
      g.elapsed + 1e-8 >= finalPush && g.elapsed - dt + 1e-8 < finalPush;
    if (finalWave && enemies.length) g.fast = false;
    // Only once, so the player can switch back to normal speed to watch the train.
    if (
      !this.autoSpedUp &&
      !enemies.length &&
      this.whistles === 1 &&
      this.saved &&
      g.elapsed < g.stage.time
    ) {
      this.autoSpedUp = true;
      g.fast = true;
    }
    if (g.elapsed + 1e-8 >= g.stage.time) {
      g.elapsed = g.stage.time;
      this.whistles = 2;
      g.fast = false;
      g.result = "勝利";
      g.mission.reason = tr(
        "線路の分岐を守り、住民を乗せた避難列車が南へ抜けた",
      );
    }
  }
}
