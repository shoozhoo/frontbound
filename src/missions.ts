import { tr } from "./i18n.ts";
import {
  dimensions,
  tilePoint,
  center,
  dist,
  flying,
  grid,
  type Point,
  type Stage,
} from "./world.ts";
import { Finale, scenario } from "./finale.ts";
import { Timber, Peaks, Bridges, type NorthernBattle } from "./north.ts";
import { Polder, polderLimit, holdSeconds } from "./polder.ts";
import { Estuary } from "./estuary.ts";
import { Evacuation } from "./evacuation.ts";
import { Crossroads } from "./crossroads.ts";
import { Broadcast, airtime } from "./broadcast.ts";
import { Railway, breachTime } from "./railway.ts";
import { Rescue } from "./rescue.ts";
import type { Game, Unit } from "./game.ts";

export const radius = 56,
  captureSeconds = 8,
  targetScore = 500;
// Control centres stay clear. Each relay occupies two grid cells,
// starting at the mast and extending in the specified direction to its cabin.
function station(x: number, z: number, dx: number, dz: number, stride = grid) {
  const start = z * stride + x;
  return [start, start + dx + dz * stride];
}
const bridgePost = station(30, 30, 1, 0);
const sites = [
  [
    [9, 31, station(10, 30, 0, -1)],
    [19, 33, station(18, 33, 0, 1)],
    [35, 30, station(34, 30, 0, -1)],
  ],
  [
    [16, 32, station(17, 30, 1, 0)],
    [30, 32, bridgePost],
    [47, 32, station(47, 34, 1, 0)],
  ],
  [
    [15, 30, station(16, 30, 1, 0)],
    [32, 31, station(31, 31, 0, 1)],
    [48, 32, station(47, 31, -1, 0)],
  ],
] as const;
const controlRules = {
  victory: tr(
    "制圧点を{targetScore}点先取するか、敵を全滅させる。時間切れは得点で決着。",
    { targetScore },
  ),
  defeat: tr("自軍が全滅するか、敵に得点で負ける。同点は引き分け。"),
  rules: tr(
    "歩兵なら4秒、車両なら8秒で拠点を確保。1拠点につき毎秒1点、歩兵を残すと毎秒2点。両軍がいる拠点では占領も加点も止まる。",
  ),
};
type Briefing = {
  title: string;
  victory: string;
  defeat: string;
  rules: string;
  secondary: string;
};
const briefings: Record<Exclude<Stage["mission"], "finale">, Briefing> = {
  broadcast: {
    title: tr("避難放送"),
    victory: tr("南の送信所と、中継所AかBを守り、合計{airtime}秒放送する。", {
      airtime,
    }),
    defeat: tr(
      "送信所の円内に敵しかいない状態が20秒続くか、自軍が全滅するか、時間切れになる。",
    ),
    rules: tr(
      "中継所は放送を遠くへ届ける施設。歩兵なら4秒、車両なら8秒で確保できる。敵が送信所に入るか、AとBの両方が使えなくなると放送が止まる。復旧すると続きから放送する。敵を全滅させても放送は必要。",
    ),
    secondary: tr("放送開始から終了まで一度も中断しない"),
  },
  evacuation: {
    title: tr("救護車の護衛"),
    victory: tr("救護車2台を時間内に南口から脱出させる。"),
    defeat: tr("救護車を1台でも失う、護衛部隊が全滅する、または時間切れ。"),
    rules: tr(
      "地上部隊が救護所の円に入ると、その救護車が出発する。出発後は停止・発進を指示できる。敵を全滅させても2台の脱出が必要。",
    ),
    secondary: tr("中央橋を確保し、奪われずに最後の救護車を送り出す"),
  },
  timber: {
    title: tr("敵戦車隊の撃破"),
    victory: tr("貯木場を守り、敵戦車5両をすべて撃破する。"),
    defeat: tr("敵だけが貯木場に連続20秒入るか、自軍全滅か時間切れ。"),
    rules: tr(
      "西の林道は短く、東の車道は大岩を回る。尾根の歩道は林務所と見晴らし台へ続く。林務所は歩兵4秒、車両8秒で確保できる。",
    ),
    secondary: tr("最後の戦車を倒した時点で林務所を確保している"),
  },
  peaks: {
    title: tr("双峰の同時制圧"),
    victory: tr("西峰と東峰を同時に60秒間守る。"),
    defeat: tr("自軍全滅か、両峰を守り切る前に時間切れ。"),
    rules: tr(
      "歩兵4秒、車両8秒で確保。敵が山頂の円内にいる間は計時が止まる。山頂を奪われるとゼロからやり直し。東峰の階段と峰を結ぶ歩道橋は歩兵専用。",
    ),
    secondary: tr("南の見張り所を一度も奪われない"),
  },
  bridges: {
    title: tr("敵司令部の奪取"),
    victory: tr(
      "北か南の詰所を少なくとも1か所確保したまま、敵司令部を制圧する。",
    ),
    defeat: tr("敵だけが自軍本部に連続20秒入るか、自軍全滅か時間切れ。"),
    rules: tr(
      "詰所と司令部は歩兵4秒、車両8秒で確保。使える詰所がなくなると司令部の制圧が止まる。水上艇と航空機は確保に参加できない。",
    ),
    secondary: tr("司令部を制圧した時点で両方の詰所を確保している"),
  },
  polder: {
    title: tr("三拠点争奪"),
    victory: tr(
      "2拠点で毎秒1点、3拠点で毎秒4点。{polderLimit}点先取か敵全滅で勝利。時間切れは得点で決着。",
      { polderLimit },
    ),
    defeat: controlRules.defeat,
    rules: tr(
      "歩兵は4秒、車両は8秒で確保。味方が離れても旗は残る。敵が入った拠点は数えない。水上艇とドローンは確保できない。",
    ),
    secondary: tr("3拠点すべてを同時に{holdSeconds}秒間守り続ける", {
      holdSeconds,
    }),
  },
  crossroads: {
    title: tr("拠点の取り合い"),
    ...controlRules,
    secondary: tr("戦闘終了時に、自軍の拠点2か所以上に歩兵を残す"),
  },
  rail: {
    title: tr("住民を乗せた避難列車を守れ"),
    victory: tr("二度目の汽笛が鳴るまで3分間、線路の分岐を守る。"),
    defeat: tr(
      "線路の分岐の円内に敵しかいない状態が20秒続くか、自軍が全滅する。",
    ),
    rules: tr(
      "列車は残り1分で自動発車し、二度目の汽笛で分岐を通過する。「列車」は視点を移すボタン。分岐の円内に味方が戻れば侵入時間はゼロに戻る。敵を全滅させても通過まで防衛は続く。信号が消えたままでも駅員の手旗で通過できる。",
    ),
    secondary: tr(
      "一度目の汽笛で消えた東の信号を復旧し、二度目の汽笛の時に信号所を確保しておく",
    ),
  },
  rescue: {
    title: tr("通信記録の回収"),
    victory: tr(
      "分かれ道の敵を倒し、歩兵が監視所の円内で4秒かけて記録を回収。南の基地へ持ち帰る。",
    ),
    defeat: tr("歩兵が全滅するか、記録を持ち帰る前に時間切れになる。"),
    rules: tr(
      "分かれ道の敵を倒すと監視所の鍵が開く。記録を運ぶ歩兵が倒れたら、別の歩兵を「記録」の印へ送ると拾える。",
    ),
    secondary: tr(
      "記録を取る前に故障車のそばで歩兵を8秒止めて修理し、最後まで車を守る",
    ),
  },
  classic: {
    title: tr("殲滅戦"),
    victory: tr("敵を全滅させるか、時間切れ時に残存戦力で上回る。"),
    defeat: tr("自軍全滅または時間切れで残存戦力が敵を下回る。"),
    rules: tr("同点は引き分け。"),
    secondary: "",
  },
  escort: {
    title: tr("輸送車の護衛"),
    victory: tr(
      "時間内に輸送車を西岸の集合所へ届ける。住民を乗せた後の帰路は任務に含まれない。",
    ),
    defeat: tr("輸送車を失うか、到着前に時間切れ。"),
    rules: tr(
      "「車・川沿い」は黄色の破線、「車・丘回り」は水色の実線を通る。敵が全滅しても輸送車の到着が必要。橋の検問所は歩兵4秒、戦闘車両8秒で確保できる。",
    ),
    secondary: tr("輸送車の到着時に橋の検問所を確保し、円内に敵を入れない"),
  },
  defend: {
    title: tr("司令部防衛"),
    victory: tr("司令部を5分間守り切るか、敵を全滅させる。"),
    defeat: tr(
      "敵の地上部隊だけが司令部の円内に連続20秒いるか、自軍が全滅する。",
    ),
    rules: tr(
      "味方の地上部隊が円内に戻ると侵入時間はゼロに戻る。航空機は占領・防衛に数えない。",
    ),
    secondary: tr("敵の自走迫撃砲を全て撃破する"),
  },
  control: {
    title: tr("拠点制圧"),
    ...controlRules,
    secondary: tr("味方の損失を2機以内に抑える"),
  },
};
export function briefing(kind: Stage["mission"], map?: number) {
  if (kind === "finale") return scenario(map!).brief;
  return briefings[kind];
}
function zone(
  label: string,
  x: number,
  z: number,
  post?: number[],
  headquarters = false,
) {
  return {
    ...tilePoint(x, z),
    label,
    post,
    headquarters,
    owner: -1,
    claim: -1,
    progress: 0,
    rate: 1,
    income: 0,
    contested: false,
  };
}
export class Mission {
  kind: Stage["mission"];
  zones: ReturnType<typeof zone>[] = [];
  points = [0, 0];
  reason = "";
  bridgeHeld = false;
  transport?: Unit;
  rescue?: Rescue;
  railway?: Railway;
  north?: NorthernBattle;
  finale?: Finale;
  polder?: Polder;
  get limit() {
    return this.polder ? polderLimit : targetScore;
  }
  crossroads?: Crossroads;
  evacuation?: Evacuation;
  broadcast?: Broadcast;
  estuary?: Estuary;
  readonly brief: ReturnType<typeof briefing>;
  get title() {
    return this.brief.title;
  }
  get secondary() {
    return this.brief.secondary;
  }
  constructor({ mission, map }: Stage) {
    const { columns } = dimensions(map);
    const post = (x: number, z: number) => station(x, z, 1, 0, columns);
    this.kind = mission;
    this.brief = briefing(mission, map);
    if (mission === "finale") {
      const spec = scenario(map);
      this.zones = spec.sites.map(({ label, x, z, post: [px, pz] }) =>
        zone(label, x, z, px === undefined ? undefined : post(px, pz)),
      );
      this.finale = new Finale(spec, this.zones, columns);
      return;
    }
    if (this.kind === "rail") {
      const points = zone(tr("線路の分岐"), 32, 37),
        signal = zone(tr("信号所"), 49, 37);
      this.zones = [points, signal];
      this.railway = new Railway(points, signal);
    }
    if (this.kind === "rescue") {
      const junction = zone(tr("故障車"), 24, 44),
        post = zone(tr("監視所"), 29, 29, station(27, 27, 1, 0)),
        home = zone(tr("南の基地"), 23, 55, station(25, 56, 0, 1));
      post.rate = 2;
      home.owner = 0;
      this.zones = [junction, post, home];
      this.rescue = new Rescue(junction, post, home);
    }
    if (mission === "broadcast") {
      this.zones = [
        zone("A", 18, 20, station(18, 18, 1, 0)),
        zone("B", 41, 20, station(40, 18, 1, 0)),
        zone(tr("送信所"), 31, 51, station(33, 52, 1, 0)),
      ];
      this.broadcast = new Broadcast(this.zones);
    }
    if (mission === "evacuation") {
      this.zones = [
        zone("A", 9, 16, station(7, 14, 1, 0)),
        zone("B", 50, 18, station(51, 16, 1, 0)),
        zone(tr("中央橋"), 33, 29),
        zone(tr("南口"), 28, 56, station(28, 54, 1, 0)),
      ];
      this.zones[3].owner = 0;
      this.evacuation = new Evacuation(this.zones);
    }
    if (mission === "timber") {
      const yard = zone(tr("貯木場"), 46, 92, post(43, 90)),
        office = zone(tr("林務所"), 45, 51, post(47, 49));
      yard.owner = 0;
      office.owner = 1;
      this.zones = [yard, office];
      this.north = new Timber(this.zones);
    }
    if (mission === "peaks") {
      this.zones = [
        zone(tr("西峰"), 40, 42, post(39, 40)),
        zone(tr("東峰"), 87, 42, post(86, 40)),
        zone(tr("見張り所"), 61, 69, post(58, 71)),
      ];
      this.zones.forEach((z, i) => (z.owner = i === 2 ? 0 : 1));
      this.north = new Peaks(this.zones);
    }
    if (mission === "bridges") {
      const compound = (x: number, z: number) =>
        [z, z + 1].flatMap((row) =>
          [x, x + 1, x + 2].map((col) => row * columns + col),
        );
      this.zones = [
        zone(tr("北詰所"), 99, 29, post(100, 27)),
        zone(tr("南詰所"), 98, 99, post(99, 95)),
        zone(tr("敵司令部"), 109, 62, compound(110, 63), true),
        zone(tr("自軍本部"), 49, 66, compound(45, 67), true),
      ];
      this.zones.forEach((z, i) => (z.owner = i === 3 ? 0 : 1));
      this.north = new Bridges(this.zones);
    }
    if (mission === "polder") {
      this.kind = "control";
      this.zones = [
        zone(tr("西水門"), 19, 47, post(20, 45)),
        zone(tr("揚水場"), 77, 49, post(76, 51)),
        zone(tr("管理所"), 48, 15, post(47, 17)),
      ];
      this.polder = new Polder(this.zones);
    } else if (mission === "crossroads") {
      this.kind = "control";
      this.zones = [
        zone("A", 14, 18, station(12, 17, 0, -1)),
        zone("B", 32, 32, station(34, 30, 1, 0)),
        zone("C", 51, 30, station(49, 28, -1, 0)),
      ];
      this.crossroads = new Crossroads(this.zones);
    } else if (this.kind === "control")
      this.zones = sites[map].map(([x, z, post], i) =>
        zone("ABC"[i], x, z, post),
      );
    if (mission === "escort" && map === 8) {
      this.zones = [
        zone(tr("検問所"), 38, 32, station(36, 30, 1, 0)),
        zone(tr("集合所"), 12, 14, station(13, 12, 1, 0)),
      ];
      this.zones[1].owner = 0;
      this.estuary = new Estuary(this.zones);
    } else if (this.kind === "escort")
      this.zones = [
        zone(tr("橋"), 30, 32, bridgePost),
        zone(tr("目的地"), 14, 16),
      ];
    if (this.kind === "defend") {
      // Two rows of three cells on the terrace, facing the open road.
      const compound = [43, 44].flatMap((z) =>
        [15, 16, 17].map((x) => z * grid + x),
      );
      this.zones = [zone(tr("司令部"), 16, 45, compound, true)];
      this.zones[0].owner = 0;
    }
  }
  bonus(g: Game) {
    if (this.finale) return this.finale.bonus;
    if (this.north) return this.north.bonus;
    if (this.polder) return this.polder.achieved;
    if (this.estuary) return this.estuary.held;
    if (this.broadcast)
      return this.broadcast.seconds > 0 && !this.broadcast.interrupted;
    if (this.evacuation) return this.evacuation.held;
    if (this.crossroads) return this.crossroads.defended(g) >= 2;
    if (this.railway) return this.railway.whistles > 0 && this.railway.saved;
    if (this.rescue) return this.rescue.saved;
    if (!this.secondary) return false;
    if (this.kind === "escort") return this.bridgeHeld;
    if (this.kind === "defend")
      return !g.team(1).some((u) => u.d.mode === "deploy");
    return g.all.filter((u) => !u.side && !u.hp).length <= 2;
  }
  // CPU decisions use public objectives, never an unseen unit's location.
  objective(g: Game, u: Unit): Point | undefined {
    if (this.finale) return this.finale.objective(g, u);
    if (this.kind === "classic") return;
    const rank = u.id - g.all.findIndex((t) => t.side);
    if (this.kind === "defend") {
      // All attackers are present from the start. The eastern group
      // crosses the upper bridge before its final push from the east.
      if (rank % 3 === 1 && g.elapsed < 65) return center(29 * grid + 15);
      if (rank % 3 === 2 && g.elapsed < 145) return center(39 * grid + 37);
      return this.zones[0];
    }
    if (this.kind === "escort")
      return [
        this.zones[0],
        center(32 * grid + 42),
        this.zones[1],
        center(32 * grid + 18),
      ][rank % 4];
    const own = this.zones[(rank + 1) % 3];
    if (own.owner === 1 && !own.contested && own.claim !== 0) {
      // Leave the first squad to defend its point. Other units can move on.
      if (
        u.d.mode === "foot" &&
        g.team(1).find((t) => t.d.mode === "foot" && dist(t, own) <= radius) ===
          u
      )
        return own;
      const next = this.zones
        .filter((z) => z.owner !== 1 || z.claim === 0 || z.contested)
        .sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (next) return next;
    }
    return own;
  }
  tick(g: Game, dt: number) {
    if (this.evacuation) return this.evacuation.tick(g, dt);
    if (this.railway) return this.railway.tick(g, dt);
    if (this.rescue) return this.rescue.tick(g, dt);
    const win = (result: string, reason: string) => {
      g.result = result;
      this.reason = reason;
    };
    const timeout = g.elapsed + 1e-8 >= g.stage.time;
    const team = g.team(0),
      enemy = g.team(1);
    if (this.kind === "escort") {
      if (!this.transport?.hp) return win("敗北", tr("輸送車が撃破された"));
      if (timeout && dist(this.transport, this.zones[1]) > radius)
        return win("敗北", tr("輸送車が時間内に到着できなかった"));
    }
    if (this.broadcast && !team.length) return win("敗北", tr("自軍全滅"));
    if (!team.length && !this.finale)
      return win(enemy.length ? "敗北" : "引き分け", tr("自軍全滅"));
    if (this.kind === "control" && !enemy.length)
      return win("勝利", tr("敵軍全滅"));
    const wasLive = this.broadcast?.live ?? false;
    for (const z of this.zones) {
      if (this.kind === "escort" && z === this.zones[1]) continue;
      const occupies = (u: Unit) =>
        !flying(u.d.mode) &&
        (!(this.polder || this.north || this.finale) || u.d.mode !== "boat") &&
        (!this.estuary || (u !== this.transport && u.d.mode !== "boat")) &&
        dist(u, z) <= radius;
      const a = team.some(occupies),
        b = enemy.some(occupies);
      z.contested = a && b;
      if (this.north?.base === z || this.finale?.base === z) {
        z.progress = b && !a ? z.progress + dt : 0;
        z.claim = z.progress ? 1 : -1;
        if (z.progress + 1e-8 >= breachTime)
          return win("敗北", z.label + tr("を奪われた"));
        continue;
      }
      if (this.finale?.locked(z)) continue;
      if (this.north?.locked(z)) {
        if (!a) {
          z.progress = 0;
          z.claim = -1;
        }
        continue;
      }
      if (this.kind === "defend" || z === this.broadcast?.transmitter) {
        z.progress = b && !a ? z.progress + dt : 0;
        z.claim = z.progress ? 1 : -1;
        if (z.progress + 1e-8 >= breachTime)
          return win("敗北", z.label + tr("を奪われた"));
        if (this.broadcast) continue;
        if (!enemy.length || timeout) return win("勝利", tr("司令部を防衛"));
        return;
      }
      z.income = 0;
      if (z.contested) continue;
      const side = a ? 0 : b ? 1 : -1;
      const squad =
        side >= 0 &&
        (side === 0 ? team : enemy).some(
          (u) => u.d.mode === "foot" && occupies(u),
        );
      if (!this.polder && z.owner >= 0 && this.kind === "control") {
        z.income = squad && side === z.owner ? 2 : 1;
        this.points[z.owner] += dt * z.income;
      }
      if (side !== z.claim || side === z.owner) {
        z.progress = 0;
        z.claim = side === z.owner ? -1 : side;
      }
      if (z.claim !== -1) {
        z.rate = squad ? 2 : 1;
        z.progress += dt * z.rate;
        if (z.progress + 1e-8 >= captureSeconds) {
          z.owner = side;
          if (!this.polder && this.kind === "control") z.income = z.rate;
          z.progress = 0;
          z.claim = -1;
          if (this.kind === "escort" && side === 0) this.bridgeHeld = true;
        }
      }
    }
    if (this.finale) return this.finale.update(g, dt);
    // The checkpoint must still be safe on the frame the truck arrives.
    if (this.transport && dist(this.transport, this.zones[1]) <= radius)
      return win(
        "勝利",
        this.estuary
          ? tr("輸送車が西岸の集合所に到着した")
          : tr("輸送車が目的地に到着"),
      );
    if (this.north) {
      const reason = this.north.update(g, dt);
      if (reason) return win("勝利", reason);
      if (timeout) return win("敗北", tr("制限時間終了"));
      return;
    }
    if (this.broadcast) return this.broadcast.tick(g, dt, wasLive);
    if (this.kind === "control") {
      this.crossroads?.update(g);
      this.polder?.update(g, dt);
      const [a, b] = this.points.map((p) => Math.floor(p + 1e-7));
      if (timeout || Math.max(a, b) >= this.limit) {
        win(
          a === b ? "引き分け" : a > b ? "勝利" : "敗北",
          timeout ? tr("制限時間終了") : tr("目標得点に到達"),
        );
      }
    }
  }
}
