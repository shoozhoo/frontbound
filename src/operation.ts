import { center, grid, dist, type Point, type World } from "./world.ts";
import { type Game, rating, score } from "./game.ts";

// The camera points at the actual battlefield, measured in world metres.
export type Shot = {
  subject?: "truck";
  speaker: string;
  place: string;
  lines: string[];
  camera: [
    x: number,
    z: number,
    height: number,
    distance: number,
    yaw: number,
    pitch: number,
  ];
};
function shot(
  speaker: string,
  place: string,
  first: string,
  second: string,
  camera: Shot["camera"],
  subject?: Shot["subject"],
): Shot {
  return { speaker, place, lines: [first, second], camera, subject };
}

export const operations = [
  {
    day: "開戦初日　05:40",
    location: "榛ノ木国境",
    title: "第7監視所",
    situation:
      "国境を見張る第7監視所から連絡が途絶えた。様子を見に行った第12小隊も、分かれ道で撃たれて動けない。",
    order:
      "分かれ道の敵を倒し、歩兵を監視所へ送れ。通信記録を持ち帰り、国境で何が起きたか調べる。",
    story: [
      shot(
        "第7中隊　通信兵",
        "第7監視所",
        "第7監視所、こちら第7中隊。",
        "定時連絡の時間だ。聞こえるか？",
        [448, 445, 10, 112, -0.55, 0.52],
      ),
      shot(
        "第12小隊　乗員",
        "街道の分かれ道",
        "こちら第12小隊。分かれ道で撃たれた！",
        "車が動かない。敵は曲がり角の先だ。",
        [392, 696, 2, 32, -0.52, 0.34],
      ),
      shot(
        "第7中隊長",
        "監視所への登り口",
        "分かれ道の敵を倒せ。歩兵は監視所へ。",
        "何があったのか、通信記録を持ち帰れ。",
        [509, 600, 2, 158, 0.4, 0.55],
      ),
    ],
    intel:
      "谷底から第7監視所まで標高差120m。車両は西の街道から岩壁を回り込む。歩兵は東の森にある木の階段を上り下りできる。西の採石場と北の検問所にも敵がいる。",
    arrows: [
      [
        [16, 43],
        [18, 43],
      ],
      [
        [7, 21],
        [4, 34],
        [7, 44],
        [15, 47],
        [24, 44],
      ],
      [
        [8, 19],
        [4, 34],
        [7, 44],
        [15, 47],
        [19, 45],
      ],
      [
        [33, 9],
        [34, 17],
        [32, 23],
        [32, 31],
      ],
    ],
  },
  {
    day: "開戦初日　09:20",
    location: "楡川",
    title: "駅の東の線路",
    situation:
      "敵が楡川駅に迫っている。住民が列車に乗り終えても、線路の分岐を奪われたら列車を出せない。",
    order:
      "駅の東で線路が二手に分かれる。そこの円内に部隊を送り、二度目の汽笛が鳴るまで守れ。",
    story: [
      shot(
        "楡川駅長",
        "楡川駅",
        "監視所の録音を聞きました。",
        "空の列車を一本、呼び戻してあります。",
        [174, 769, 3, 84, 0.9, 0.35],
      ),
      shot(
        "車掌",
        "乗車ホーム",
        "最後の車両に、もう少し詰めてもらいます。",
        "発車まで、あと三分ください。",
        [102, 773, 2, 39, -0.76, 0.4],
      ),
      shot(
        "楡川駅長",
        "駅の東・線路の分岐",
        "線路の分岐を取られたら、列車は出せません。",
        "二度目の汽笛が鳴るまで、お願いします。",
        [520, 600, 3, 90, -0.6, 0.52],
      ),
    ],
    intel:
      "西の橋に、すでに攻撃を受けた敵の装甲車が1台。東の農道に偵察車1台と歩兵3班。部隊編成で装甲車を加え、西の敵を倒したら東に向かわせるとよい。",
    arrows: [
      [
        [11, 10],
        [18, 17],
        [18, 23],
        [22, 30],
        [32, 37],
      ],
      [
        [52, 10],
        [50, 18],
        [48, 26],
        [49, 37],
      ],
      [
        [50, 18],
        [34, 23],
        [32, 37],
      ],
    ],
  },
  {
    day: "開戦2日目　13:10",
    location: "リンド平野",
    title: "西の麦畑",
    situation:
      "北部病院の患者を乗せた救急車が、麦の倉庫へ向かう。途中の交差点には北から敵の戦車が近づいている。",
    order:
      "救急車の通り道を守れ。丘A・風車B・倉庫Cのうち、敵の少ない拠点を取り、制圧点を稼げ。",
    story: [
      shot(
        "北部病院　救急隊",
        "リンド平野",
        "楡川からの列車が着きました。",
        "こちらも最後の患者さんを乗せたところです。",
        [610, 906, 2, 45, 0.7, 0.4],
      ),
      shot(
        "救急車の運転手",
        "風車の交差点 B",
        "地図に鉛筆で丸がついてる。",
        "この風車で曲がれば、倉庫に着くんだな？",
        [552, 496, 10, 71, 0.43, 0.38],
      ),
      shot(
        "第7中隊長",
        "東の倉庫 C",
        "北から戦車が来る。救急車を通すぞ。",
        "丘、風車、倉庫。手薄な所から押さえろ。",
        [784, 456, 5, 92, -0.45, 0.46],
      ),
    ],
    intel:
      "北の倉庫から戦車1両と装甲車2台、東の街道から偵察車2台と歩兵2班。西の丘Aと中央の風車Bは農道でつながる。東の倉庫Cへは歩兵が生垣を抜けて行ける。",
    arrows: [
      [
        [29, 5],
        [29, 14],
        [32, 32],
      ],
      [
        [60, 30],
        [51, 30],
      ],
      [
        [51, 30],
        [51, 19],
        [29, 14],
        [14, 18],
      ],
    ],
  },
  {
    day: "開戦3日目　16:30",
    location: "翠嶺渓谷・旧街道",
    title: "二つの救護所",
    situation:
      "谷からの撤退が始まった。川の両岸で、けが人を乗せた救護車が1台ずつ護衛を待っている。",
    order:
      "西のAと東のBに地上部隊を送れ。到着すると救護車が自動で出発する。南口までの道を守れ。",
    story: [
      shot(
        "西救護所　運転手",
        "川の西・救護所 A",
        "麦の倉庫まで行った車です。戻りました。",
        "こっちはあと六人。北の道から戦車の音がします。",
        [144, 232, 5, 66, -0.38, 0.42],
      ),
      shot(
        "東救護所　看護師",
        "川の東・救護所 B",
        "すみません、もう少し待って。",
        "この子、お母さんと別の車に乗るのは嫌だって。",
        [816, 264, 5, 61, 0.36, 0.44],
      ),
      shot(
        "第7中隊長",
        "旧街道・中央橋",
        "二人ともそっちへ。うちの衛生兵は西の車に乗せる。",
        "両岸に迎えを出す。最後の車が出たら、谷を明け渡す。",
        [536, 472, 8, 142, -0.8, 0.48],
      ),
    ],
    intel:
      "北の谷の入口に戦車2両と歩兵2班。東の林に装甲車2台と、森越しに撃てる自走迫撃砲1台。最初の救護車が出ると敵が中央橋へ動く。救護車Bは南橋を渡って川の西側で合流する。",
    arrows: [
      [
        [18, 7],
        [18, 10],
        [9, 16],
      ],
      [
        [18, 3],
        [18, 20],
        [22, 29],
        [33, 29],
      ],
      [
        [57, 29],
        [45, 29],
        [33, 29],
      ],
      [
        [45, 29],
        [47, 37],
        [45, 49],
      ],
    ],
  },
  {
    day: "開戦4日目　19:40",
    location: "レム台地・送信所",
    title: "最後の広域放送",
    situation:
      "渓谷を出た救護車の後ろで、三つの部隊が立ち往生している。停電で避難路の変更が伝わっていない。",
    order:
      "南の送信所に守備隊を残し、西のAか東のBを確保せよ。回線がつながれば避難放送が始まる。",
    story: [
      shot(
        "レム送信所　放送係",
        "山の南・送信所",
        "発電機、回りました。……あれ？",
        "こっちの声、西にも東にも届いてません。",
        [544, 840, 15, 74, -0.52, 0.44],
      ),
      shot(
        "第7中隊　通信兵",
        "採石場・西中継所 A",
        "さっきから三つの部隊が、同じことを聞いてきます。",
        "救護車の後を追っていいのかって。もうあの橋は渡れませんよ。",
        [304, 296, 63, 96, 0.45, 0.42],
      ),
      shot(
        "第7中隊長",
        "県道・東中継所 B",
        "放送係さん、原稿は何分かかる？",
        "二分か。どっちか一本、必ずつなぐ。マイクの前で待っててくれ。",
        [656, 296, 67, 105, -0.72, 0.42],
      ),
    ],
    intel:
      "西の採石場に歩兵2班と偵察ドローン。東の県道に戦車1両、装甲車2台と自走迫撃砲。放送60秒で敵は送信所を狙う。西のAも同時に採石場から狙われる。岩壁の南を横切れるのは歩兵とドローンだけ。",
    arrows: [
      [
        [6, 15],
        [11, 16],
        [18, 20],
      ],
      [
        [55, 14],
        [48, 27],
        [41, 20],
      ],
      [
        [57, 12],
        [48, 27],
        [46, 40],
        [38, 46],
        [31, 51],
      ],
    ],
  },
  {
    day: "開戦5日目　07:15",
    location: "潮見河口",
    title: "東の桟橋",
    situation:
      "昨夜の放送を聞いた住民が西岸に集まった。満潮で道が沈むまであと14分。迎えの車は対岸にいる。",
    order:
      "護衛を先に出し、橋に向かう敵を迎え撃て。安全を確かめてから、ミナの輸送車を西岸の集合所へ送れ。",
    story: [
      shot(
        "第3輸送隊　ミナ",
        "東の桟橋",
        "いま、ライトを二度つけました。見えますか？",
        "この車です。合図をもらうまで、ここで待ちます。",
        [616, 840, 1.4, 24, 2.35, 0.28],
        "truck",
      ),
      shot(
        "第7中隊　偵察班",
        "橋を見下ろす高台",
        "橋の北に装甲車。川にも二隻、こっちに来ます。",
        "ここからなら曲がり角まで見えます。真下の道は頼みますよ。",
        [580, 520, 6, 172, 0.62, 0.47],
      ),
      shot(
        "ミナ",
        "西岸の集合所",
        "向こう岸で毛布を振ってる人、わかります？",
        "昨日、私が迎えに来るって約束したんです。",
        [192, 200, 4, 58, 0.38, 0.38],
      ),
    ],
    intel:
      "北東から戦車1両、装甲車2台、歩兵2班。橋に直行すると、東の街道から戦車に側面を狙われる。高台の北側で待ち伏せしよう。崖の真下は死角になる。西岸の林に車両の目撃情報あり。川には水上艇が2隻いる。",
    arrows: [
      [
        [46, 17],
        [42, 21],
        [38, 32],
      ],
      [
        [57, 14],
        [55, 21],
        [54, 32],
        [38, 32],
      ],
      [
        [32, 8],
        [31, 27],
        [30, 32],
        [30, 37],
      ],
    ],
  },
  {
    day: "開戦6日目　15:00",
    location: "北湖湿原・水門群",
    title: "北部合同反撃",
    situation:
      "第3戦車中隊と第5歩兵中隊が合流した。北へ続く堤防は敵の手にある。西では第2旅団が鉄橋に迫る。",
    order: "合同部隊を率い、西水門・揚水場・管理所を奪い返せ。",
    story: [
      shot(
        "第5歩兵中隊　班長",
        "南の堤防",
        "第7中隊ですか？　戦車もそろってます。",
        "で、今度はどっちに下がるんです？",
        [520, 808, 3, 85, 0.75, 0.38],
      ),
      shot(
        "第7中隊　隊長",
        "西水門",
        "今日は向こうだ。昨日、白い矢印を描いた水門が見えるか。",
        "あそこを取り返す。戦車を半分、こっちに回してくれ。",
        [224, 524, 6, 122, 0.32, 0.42],
      ),
      shot(
        "第5歩兵中隊　班長",
        "揚水場の南",
        "揚水場まで板が渡してありますよ。",
        "車は先のカーブまで回ってください。向こうで落ち合いましょう。",
        [744, 664, 4, 102, 0.75, 0.5],
      ),
    ],
    intel:
      "西の堤に6隊、東に8隊、湖に水上艇2隻。北の管理所には守備3隊と戦車を含む5隊がいる。西水門の南には土手があり、東の木道は歩兵だけが渡れる。",
    arrows: [
      [
        [12, 15],
        [12, 25],
        [12, 34],
      ],
      [
        [53, 15],
        [51, 28],
        [51, 36],
      ],
      [
        [26, 22],
        [19, 29],
      ],
      [
        [34, 24],
        [33, 29],
      ],
    ],
  },
];
// All points are public briefing estimates, independent of enemy spawns.
// Route on the same navigation grid as the vehicles, including bridge crossings.
export function forecast(
  world: World,
  operation: Pick<(typeof operations)[number], "arrows">,
) {
  return operation.arrows
    .map((knots) => {
      const points: Point[] = [];
      const [sx, sz] = knots[0];
      const mode = world.boatFits(center(sz * grid + sx)) ? "boat" : "wheel";
      for (const [x, z] of knots) {
        const p = center(z * grid + x),
          tail = points.at(-1);
        if (!tail) {
          points.push(p);
          continue;
        }
        const path = world.path(tail, p, mode, 3);
        if (!path) return [];
        for (const next of path)
          if (dist(next, points.at(-1)!) > 0) points.push(next);
      }
      return points;
    })
    .filter((path) => path.length > 1);
}
export const grades = ["敗北", "辛勝", "勝利", "大勝"];
export const victoryPercent = 50;
export const majorVictoryPercent = 55;
export function report(g: Game) {
  const sides = [0, 1].map((side) => {
    const all = g.all.filter((u) => u.side === side && !u.support);
    const alive = g.team(side);
    const total = all.reduce((sum, u) => sum + u.d.cost, 0);
    const power = score(alive);
    const ratio = total ? power / total : 0;
    return {
      count: all.length,
      remaining: alive.length,
      lost: all.length - alive.length,
      power,
      total,
      ratio,
      // Use the same whole percentage for grading and display, including exact boundaries.
      percent: Math.floor(ratio * 100 + 1e-9),
    };
  });
  const won = g.result === "勝利";
  const secondary = g.mission.bonus(g);
  // The secondary objective already earns ★2. Only the third star needs 55%.
  const requiredPercent = secondary ? majorVictoryPercent : victoryPercent;
  const retained = sides[0].percent >= requiredPercent;
  const stars = won
    ? g.mission.secondary
      ? 1 + Number(secondary) + Number(retained)
      : rating(sides[0].ratio)
    : 0;
  return {
    sides,
    stars,
    won,
    secondary,
    retained,
    requiredPercent,
    grade: grades[stars],
  };
}
