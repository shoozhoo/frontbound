import { frontRoute } from "./north.ts";
export const endings = {
  A1: {
    title: "帰還",
    text: "峠を守り切った北部軍には、交代できる部隊がほとんど残っていなかった。政府は中立国の仲介案を受け入れた。エルディアだけが五年間、国境地帯に戦車と重砲を置けない。\nドラヴェン軍は全土から撤退し、国境は開戦前の位置に戻った。北部の住民を乗せた列車が故郷の駅に着いた。\nその翌年も、ドラヴェンは国境のすぐ向こうで大規模な演習を行った。北部の駅には、今も避難列車の時刻表が掲げてある。",
  },
  A2: {
    title: "ノルン協定",
    text: "峠を越えて戻った部隊に、撤退中に救い出した人員と車両が合流した。南部の守りを交代で引き受けられる。政府は仲介国に、協議の続行を求めた。\nノルン協定で、両軍は戦車と重砲を国境から同じ距離まで下げることに合意した。ドラヴェン軍は完全に撤退し、国境は全域で開戦前の位置に戻った。\n第三国の監視団が両軍の撤収を確認した日、エルディア政府は予備役の動員を解除した。",
  },
  B1: {
    title: "国境の再開",
    text: "北部軍が国境に達した時、西と東ではまだ戦闘が続いていた。その間に、ドラヴェンは主力を本国へ戻した。\n両国は直接交渉で停戦に合意した。ドラヴェン軍は完全に撤退し、国境は開戦前の位置に戻った。双方に軍備の制限はない。大規模演習は直通回線で互いに事前通告する。\n翌春、国境を越える貨物列車が運行を再開した。メリア海ではドラヴェンが警備を続け、南洋同盟との均衡は保たれた。",
  },
  B2: {
    title: "二強時代の終わり",
    text: "確保した街道を通って増援が間に合い、三方面の反撃が重なった。ドラヴェン軍は車両を各地に残して全面撤退した。国境は全域で開戦前の位置に戻った。\nエルディアは単独で停戦交渉に臨み、ドラヴェンだけが十年間、戦車と重砲を国境から100km以上離すことで合意した。翌年、北部の鉄道と橋の復旧費もドラヴェンが全額負担すると決まった。\n戦後の報告書によれば、ドラヴェンは即応できる精鋭部隊の大半を失った。放棄した車両は一年分の生産台数を大きく上回る。財政難のなか、本国の戦力再建が優先された。\n二年後、ドラヴェンはメリア海から撤退し、沿岸三か国が海峡の警備を引き継いだ。五年後には海外基地の半数が閉鎖された。複数の大陸で大軍を維持できるのは、南洋同盟だけになった。",
  },
};
export type Ending = keyof typeof endings;
export type Progress = {
  campaignStars: number[];
  secondaryWins: string[];
  seenEndings: Ending[];
};
export function unlocked(i: number, stars: number[]) {
  if (!Number.isInteger(i) || i < 0 || i >= 20) return false;
  if (i < 10) return true;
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
