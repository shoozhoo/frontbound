import { tr, savedMessage } from "./i18n.ts";
import { center, grid } from "./world.ts";
import type { Game } from "./game.ts";
import type { Mission } from "./missions.ts";

type Site = Mission["zones"][number];
const at = (x: number, z: number) => z * grid + x;
const point = (x: number, z: number) => center(at(x, z));
export const airtime = 120;

export class Broadcast {
  landmarks = [16, 18].map((x) => ({ label: tr("採石場"), cell: at(x, 9) }));
  positions = [
    at(6, 15),
    at(4, 17),
    at(8, 13),
    at(57, 12),
    at(55, 14),
    at(59, 10),
    at(57, 9),
  ];
  west: Site;
  east: Site;
  transmitter: Site;
  seconds = 0;
  interrupted = false;
  deployed = false;
  counter = false;
  raid = false;
  bulletin = "";
  until = 0;
  constructor(sites: Site[]) {
    [this.west, this.east, this.transmitter] = sites;
    this.transmitter.owner = 0;
  }
  squad(g: Game, guard: boolean) {
    return g.team(0).filter((u) => {
      const forward =
        (u.id < g.stage.preset.length && [7, 0, 2].includes(u.type)) ||
        u.type === 3;
      return guard !== forward;
    });
  }
  checkpoint() {
    const { seconds, interrupted, deployed, counter, raid, bulletin, until } =
      this;
    return { seconds, interrupted, deployed, counter, raid, bulletin, until };
  }
  connected(site: Site) {
    return site.owner === 0 && !site.contested && site.claim !== 1;
  }
  get live() {
    return (
      this.connected(this.transmitter) &&
      (this.connected(this.west) || this.connected(this.east))
    );
  }
  get epilogue() {
    return tr(
      "二分間の放送が谷に届き、三部隊はノルン峠の旧道へ移った。オルド川河口では、西岸に避難した住民を運ぶ車が足りない。",
    );
  }
  private announce(g: Game, line: string) {
    this.bulletin = line;
    this.until = g.elapsed + 8;
    g.fast = false;
  }
  guidance(g: Game) {
    if (this.transmitter.progress)
      return tr("送信所に敵が侵入。地上部隊を円内に戻してください。");
    if (this.transmitter.contested)
      return tr("送信所で交戦中。円内の敵を排除すると放送できます。");
    if (!this.live && this.seconds)
      return tr("回線が切れました。AかBを取り戻すと続きから放送します。");
    if (g.elapsed < this.until) return savedMessage(this.bulletin);
    if (!this.live)
      return tr("先発隊を西のAか東のBへ。守備隊は南の送信所に残してください。");
    if (this.seconds >= 100)
      return tr("「峠を越えたら、青い屋根の校舎へ。繰り返します……」");
    if (this.seconds >= 60)
      return tr("「ノルン峠の旧道が通れます」南の送信所にも守りを。");
    if (this.seconds >= 42 && this.connected(this.west))
      return tr("中隊長「採石場からの反撃に備えろ。Aを空けるな」");
    if (this.seconds >= 42)
      return tr("「川沿いの道には戻らないでください。南の橋は通れません」");
    if (this.connected(this.west) && this.connected(this.east))
      return tr(
        "AとBの両方から放送中。どちらか一方に敵が入っても放送は続きます。",
      );
    return tr(
      "「避難先をお知らせします」両方の中継所を取ると、片方が使えなくても放送できます。",
    );
  }
  // React to public relay ownership, never to the locations of unseen defenders.
  cpu(g: Game) {
    if (this.raid) return;
    const [scout, reserve, drone, tank, lead, flank, mortar] = g.all.filter(
      (u) => u.side,
    );
    if (!this.deployed) {
      this.deployed = true;
      g.move([scout], this.west);
      g.move([reserve], point(7, 15));
      g.move([drone], point(19, 25));
      g.move([lead], this.east);
      g.move([tank], point(50, 21));
      g.move([mortar], point(48, 26));
      g.move([flank], point(46, 37));
    }
    if (!this.counter && this.seconds > 0) {
      this.counter = true;
      const west = this.connected(this.west);
      g.move([drone], west ? this.west : this.east);
      // Keep the quarry reserve for a simultaneous attack on A and the transmitter.
      if (!west) g.move([reserve], point(20, 39));
      g.move([tank], west ? point(46, 36) : this.east);
      g.move([mortar], west ? point(45, 38) : point(46, 27));
    }
    if (this.seconds >= airtime / 2) {
      this.raid = true;
      const west = this.connected(this.west);
      const retake = west && reserve.hp > 0;
      if (retake) g.move([reserve], this.west);
      const raiders = [flank, west ? tank : reserve].filter((u) => u.hp);
      for (const u of raiders) g.move([u], this.transmitter);
      g.move([drone], point(34, 48));
      if (retake)
        this.announce(
          g,
          raiders.length
            ? "監視班「採石場からAへ歩兵が来る！　県道の車両は送信所へ向かってる！」"
            : "監視班「採石場から歩兵が来る。Aを守れ！」",
        );
      else if (raiders.length)
        this.announce(g, "監視班「山を下りてくるぞ。狙いは送信所だ！」");
    }
  }
  tick(g: Game, dt: number, wasLive: boolean) {
    if (this.live) {
      if (!wasLive)
        this.announce(
          g,
          this.seconds
            ? "「……失礼しました。途切れたところから、もう一度お伝えします」"
            : "「北部の皆さん、こちらはレム送信所です」放送開始。",
        );
      this.seconds = Math.min(airtime, this.seconds + dt);
    } else if (wasLive && this.seconds > 0) {
      this.interrupted = true;
      g.fast = false;
    }
    if (this.seconds + 1e-8 >= airtime) {
      this.seconds = airtime;
      g.result = "勝利";
      g.mission.reason = tr("避難放送を{airtime}秒間送信した", { airtime });
    } else if (g.elapsed + 1e-8 >= g.stage.time) {
      g.result = "敗北";
      g.mission.reason =
        tr("時間切れ　放送 ") +
        Math.floor(this.seconds + 1e-8) +
        "/" +
        airtime +
        tr("秒");
    }
  }
}
