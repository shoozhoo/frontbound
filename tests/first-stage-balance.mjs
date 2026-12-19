// Compare the same opening and combat rolls. Stop at the first dropped record,
// since recovering it would require another order from the player.
import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { report } from "../src/operation.ts";
import assert from "node:assert/strict";

function play(seed, hold, route, delay) {
  const stage = campaign[0];
  const game = new Game(stage, stage.preset);
  const rescue = game.mission.rescue;
  game.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const run = (done) => {
    while (!done() && !game.result) {
      game.tick(1 / 60);
      game.paused = false;
    }
  };
  game.move(game.team(0), rescue.junction);
  run(() => rescue.unlocked);
  game.move(hold ? [game.team(0)[1]] : game.team(0), rescue.post);
  run(() => rescue.recovered);
  assert.equal(rescue.repaired, hold);
  const carrier = rescue.carrier;
  if (!carrier) return { won: false };
  const start = game.elapsed;
  const hp = carrier.hp;
  run(() => !carrier.hp || game.elapsed >= start + delay);
  if (carrier.hp) {
    if (route === "小道") rescue.takeTrail(game);
    else
      game.move(
        rescue.roadParty(route === "全隊で街道" ? game.team(0) : [carrier]),
        rescue.home,
        false,
        "road",
      );
    run(() => !carrier.hp);
  }
  return {
    won: game.result === "勝利",
    grade: report(game).grade,
    time: game.elapsed - start,
    unhurt: hp === carrier.hp,
  };
}

const rows = [];
for (const [hold, route, delay] of [
  [false, "街道", 0],
  [false, "全隊で街道", 0],
  [false, "小道", 0],
  [true, "街道", 0],
  [true, "小道", 0],
  [true, "街道", 10],
  [true, "小道", 10],
]) {
  const trials = Array.from({ length: 12 }, (_, i) =>
    play(i + 1, hold, route, delay),
  );
  const wins = trials.filter((t) => t.won);
  const count = (grade) => wins.filter((t) => t.grade === grade).length;
  rows.push({
    分岐: hold ? "守備" : "通過",
    帰路: route,
    待機秒: delay,
    帰投: wins.length,
    記録班無傷: wins.filter((t) => t.unhurt).length,
    平均秒: wins.length
      ? Math.round(wins.reduce((sum, t) => sum + t.time, 0) / wins.length)
      : "―",
    辛勝: count("辛勝"),
    勝利: count("勝利"),
    大勝: count("大勝"),
  });
}
console.table(rows);
