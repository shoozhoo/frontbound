// node tests/route-a-balance.mjs [stage 11-15] [seeds]
// The same fixed orders run at the game's normal simulation step, without UI.
import assert from "node:assert/strict";
import { Game } from "../src/game.ts";
import { campaign, cost, tilePoint } from "../src/world.ts";
import { report } from "../src/operation.ts";

const additions = { 11: [2, 0], 12: [1], 13: [1, 7], 14: [1, 3], 15: [1, 2] };
const alternate = {
  11: [7, 7, 7],
  12: [2, 0],
  13: [2, 2],
  14: [2, 2],
  15: [6, 2],
};
function battle(id, seed, plan) {
  const stage = campaign[id - 1],
    extra = plan.endsWith("別") ? alternate[id] : additions[id];
  assert.ok(extra.every((k) => stage.available.includes(k)));
  const roster = [...stage.preset, ...extra];
  assert.ok(cost(roster) <= stage.budget && !stage.random.length);
  const game = new Game(stage, roster);
  // Spread adjacent seeds before the first hit roll.
  seed = Math.imul(seed, 0x9e3779b1) >>> 1;
  game.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const f = game.mission.finale,
    [a, b, c] = f.zones,
    team = game.team(0);
  const go = (list, to) => {
    const live = list.filter((u) => u.hp > 0);
    if (live.length) game.move(live, to);
  };
  const west = team.filter((u) => game.initialArea[u.id] === 0),
    east = team.filter((u) => game.initialArea[u.id] === 1);
  const guns = (xs) => xs.filter((u) => u.type === 5);
  const line = (xs) => xs.filter((u) => u.type !== 5);
  const split = (i) => team.filter((_, j) => j % 2 === i);
  const direct = plan.startsWith("直進");
  let headedNorth = false;
  for (let t = 0; t <= stage.time && !game.result; t++) {
    if (id === 11) {
      if (direct) {
        if (!t) go(team, b);
        if (f.state.contact[1] && !headedNorth) {
          go(team, a);
          headedNorth = true;
        }
      } else if (!t) {
        go(split(0), a);
        go(split(1), b);
      }
      if (t === 150 && !f.state.contact.every(Boolean))
        go(team, f.state.contact[0] ? b : a);
    } else if (id === 12) {
      if (direct) {
        if (!t) go(team, a);
      } else {
        if (!t) go(guns(team), tilePoint(42, 36));
        if (t === 4) go(line(team), b);
        if (t === 70) go(line(team).slice(1), a);
      }
    } else if (id === 13) {
      if (plan === "守備別") {
        // Keep one squad and the spotter at the fork. Use only revealed targets.
        if (!t) {
          const guard = [team[0], team[6]];
          go(guard, a);
          const assault = team.filter((u) => !guard.includes(u));
          go(
            assault.filter((_, i) => i % 2 === 0),
            b,
          );
          go(
            assault.filter((_, i) => i % 2 === 1),
            c,
          );
        }
        if (t % 3 === 0) {
          const battery = game
            .team(1)
            .find((u) => u.seen && u.d.mode === "deploy");
          if (battery) game.order(game.team(0), battery);
        }
      } else if (direct) {
        if (!t) {
          go(split(0), b);
          go(split(1), c);
        }
      } else {
        if (!t) go([team[0], team[2], team[4], team[7]], b);
        if (t === 82)
          go(
            team.filter((u) => ![0, 1, 2].includes(u.id)),
            c,
          );
      }
    } else if (id === 14) {
      if (direct) {
        if (!t) {
          go(split(0), a);
          go(split(1), b);
        }
        if (t === 110) go(team.slice(2), c);
      } else {
        if (t === 20) go(team, b);
        if (t === 115) go(guns(team), tilePoint(43, 16));
        if (t === 140) go(line(team).slice(1), c);
        if (t === 190) go(line(team).slice(1), a);
        if (t === 265) go(line(team), c);
      }
    } else {
      if (direct) {
        if (!t) {
          go(west, b);
          go(east, c);
        }
      } else {
        if (!t) {
          go(west, tilePoint(32, 46));
          go(east, tilePoint(62, 46));
        }
        if (t === 95) {
          go(guns(west), tilePoint(28, 38));
          go(guns(east), tilePoint(67, 40));
        }
        if (t === 132) {
          go(line(west), b);
          go(line(east), c);
        }
        if (t === 220) {
          go(west, b);
          go(east, c);
        }
      }
      if (t === 270) {
        if (b.owner === 0 && c.owner === 1) go(team, c);
        if (c.owner === 0 && b.owner === 1) go(team, b);
      }
    }
    for (let k = 0; k < 60 && !game.result; k++) game.tick(1 / 60);
  }
  assert.ok(game.result);
  const r = report(game);
  return [
    r.grade,
    Number(r.secondary),
    r.sides[0].percent,
    Math.round(game.elapsed),
    game.mission.reason,
  ];
}
const trials = Number(process.argv[3] ?? 20);
for (const id of process.argv[2]
  ? [Number(process.argv[2])]
  : [11, 12, 13, 14, 15]) {
  const plans = ["直進", "分担", "直進別", "分担別"];
  if (id === 13) plans.push("守備別");
  for (const plan of plans) {
    const counts = { 敗北: 0, 辛勝: 0, 勝利: 0, 大勝: 0 };
    let bonus = 0,
      remaining = 0;
    for (let seed = 1; seed <= trials; seed++) {
      const result = battle(id, seed, plan);
      console.log(id, plan, seed, ...result);
      counts[result[0]]++;
      bonus += result[1];
      remaining += result[2];
    }
    console.log(
      "集計",
      id,
      plan,
      counts,
      "副任務",
      bonus,
      "平均残存率",
      Math.round(remaining / trials),
    );
  }
}
