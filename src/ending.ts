import { tr } from "./i18n.ts";
import { frontRoute } from "./north.ts";

export const endingArt = {
  pass: tr("朝の光が差す山道に停車した戦車と、谷を望む兵士たち"),
  accord: tr("山々を望む会議室で向かい合う両国の代表団"),
  platform: tr("山あいの駅で列車を降り、家族と再会する人々"),
  border: tr("雪の国境を見下ろす監視所と、対岸の車列"),
  column: tr("街道に置き去りにされた装甲車とトラック"),
  strait: tr("島々の間を航行する二隻の警備船"),
};

type Scene = {
  image: keyof typeof endingArt;
  place: string;
  text: string;
};

export const endings = {
  A1: {
    title: tr("帰還"),
    scenes: [
      {
        image: "pass",
        place: tr("ノルン峠"),
        text: tr(
          "ノルン峠を守り切った部隊に、交代の命令は届かなかった。北部軍にはもう、代わりに峠へ送り出せる部隊がほとんど残っていなかった。",
        ),
      },
      {
        image: "accord",
        place: tr("停戦交渉"),
        text: tr(
          "エルディア政府は中立国の仲介案を受け入れた。ドラヴェン軍はエルディア全土から撤退する。今後五年間、国境地帯に戦車と重砲を置けないのはエルディア側だけだった。",
        ),
      },
      {
        image: "platform",
        place: tr("ベルナ駅"),
        text: tr(
          "国境は全域で開戦前の位置に戻った。開戦の日にベルナ駅を南へ出た避難列車が、再び駅のホームに滑り込んだ。今度は、故郷へ帰る人々を乗せていた。",
        ),
      },
      {
        image: "border",
        place: tr("翌年　北部国境"),
        text: tr(
          "国境のすぐ向こうで、ドラヴェン軍が大規模な演習を始めた。北部の駅には、今も避難列車の時刻表が掲げてある。",
        ),
      },
    ],
  },
  A2: {
    title: tr("ノルン協定"),
    scenes: [
      {
        image: "pass",
        place: tr("ノルン峠"),
        text: tr(
          "石橋を渡ってきた部隊が、峠を守り抜いた戦車隊と交代した。仲介国が示した回答期限を前に、エルディア政府は協議の続行を求めた。",
        ),
      },
      {
        image: "accord",
        place: tr("協定調印"),
        text: tr(
          "ノルン協定で、両軍は戦車と重砲を国境から同じ距離まで下げることに合意した。ドラヴェン軍は完全に撤退し、国境は全域で開戦前の位置に戻った。",
        ),
      },
      {
        image: "platform",
        place: tr("動員解除の日"),
        text: tr(
          "第三国の監視団が両軍の撤収を確認した。その日のうちに、エルディア政府は予備役の動員を解除した。北部へ向かう列車は、帰郷する人々で満席になった。",
        ),
      },
    ],
  },
  B1: {
    title: tr("国境の再開"),
    scenes: [
      {
        image: "border",
        place: tr("北部国境"),
        text: tr(
          "北部軍が国境に達した時、西と東ではまだ戦闘が続いていた。その間に、ドラヴェンは主力を本国へ戻した。",
        ),
      },
      {
        image: "accord",
        place: tr("両国の直接交渉"),
        text: tr(
          "停戦が成立し、ドラヴェン軍は完全に撤退した。国境は開戦前の位置に戻った。双方に軍備の制限はない。大規模な演習の前には、直通回線で相手国に知らせることになった。",
        ),
      },
      {
        image: "strait",
        place: tr("翌春　メリア海"),
        text: tr(
          "春、国境を越える貨物列車が運行を再開した。メリア海では引き続きドラヴェンの艦艇が警備にあたり、南洋同盟との軍事的な均衡は保たれた。",
        ),
      },
    ],
  },
  B2: {
    title: tr("二強時代の終わり"),
    scenes: [
      {
        image: "pass",
        place: tr("北部街道"),
        text: tr(
          "街道を確保したことで、増援が間に合った。三方面の反撃が重なり、ドラヴェン軍は各地に車両を残して全面撤退した。国境は全域で開戦前の位置に戻った。",
        ),
      },
      {
        image: "accord",
        place: tr("停戦合意"),
        text: tr(
          "エルディアは単独で交渉に臨んだ。今後十年間、ドラヴェンだけが戦車と重砲を国境から100km以上離す。翌年、北部の鉄道と橋の復旧費もドラヴェンが全額負担すると決まった。",
        ),
      },
      {
        image: "column",
        place: tr("戦後の調査報告"),
        text: tr(
          "ドラヴェンは即応できる精鋭部隊の大半を失っていた。放棄した車両の数は、一年分の生産台数を大きく上回った。財政難に苦しむ政府は、本国の戦力再建を優先した。",
        ),
      },
      {
        image: "strait",
        place: tr("メリア海の警備"),
        text: tr(
          "停戦から二年後、ドラヴェンはメリア海から撤退した。沿岸三か国が海峡の警備を引き継いだ。停戦から五年が経つ頃には、ドラヴェンの海外基地の半数が閉鎖された。複数の大陸で大軍を維持できるのは、南洋同盟だけになった。",
        ),
      },
    ],
  },
} satisfies Record<string, { title: string; scenes: Scene[] }>;
export type Ending = keyof typeof endings;
export type Progress = {
  campaignStars: number[];
  secondaryWins: string[];
  seenEndings: Ending[];
};
export function unlocked(i: number, stars: number[]) {
  if (!Number.isInteger(i) || i < 0 || i >= 20) return false;
  // Older saves allowed winning the common stages out of order. Keep the
  // route through the furthest victory open without awarding skipped stars.
  if (i < 10) return i === 0 || stars.slice(i - 1, 10).some(Boolean);
  const start = i < 15 ? 10 : 15;
  return (
    !!stars[9] &&
    (start === 10 || frontRoute(stars) === "B") &&
    (i === start || !!stars[i - 1])
  );
}
export function nextStage(i: number, stars: number[]) {
  if (i === 14 || i === 19) return;
  if (i === 9 && frontRoute(stars) === "B") return 15;
  return i + 1;
}
export function completed(route: string, p: Progress) {
  return [11, 12, 13, 14].filter((i) => p.secondaryWins.includes(i + route))
    .length;
}
// Only called on victory. The current final battle decides the last condition.
export function record(
  p: Progress,
  code: string,
  secondary: boolean,
): Ending | undefined {
  if (secondary && !p.secondaryWins.includes(code)) p.secondaryWins.push(code);
  if (!code.startsWith("15")) return;
  const route = code.at(-1)!;
  const id = (route +
    (secondary && completed(route, p) >= 3 ? "2" : "1")) as Ending;
  if (!p.seenEndings.includes(id)) p.seenEndings.push(id);
  return id;
}
