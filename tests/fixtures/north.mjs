// Reproducible full sorties, using ordinary movement orders and combat rolls.

import { campaign } from "../../src/world.ts";
import { Game } from "../../src/game.ts";

import { point } from "../../src/north.ts";

export function sortie(id, seconds, seed = 1) {
  const extra = { 8: [1, 7], 9: [1, 2], 10: [6, 6] }[id];
  const stage = campaign[id - 1];
  const game = new Game(stage, [...stage.preset, ...extra]);
  const mission = game.mission.north,
    zones = mission.zones;
  game.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const team = (i) => mission.detachment(game, i);
  if (id === 8) {
    game.move(team(0), mission.targets[0][1]);
    game.move(team(1), zones[0]);
    // Each infantry group takes its own approach to the ridge.
    for (const i of [0, 1])
      game.move(
        team(i).filter((u) => u.type === 7),
        zones[1],
      );
  } else if (id === 9) {
    // Reinforce the eastern ascent with a tank from the western column.
    const fixed = stage.preset.length,
      tank = team(0).find((u) => u.type === 1);
    game.move(
      team(0).filter((u) => u.id < fixed && u !== tank),
      zones[0],
    );
    game.move([...team(1).filter((u) => u.id < fixed), tank], zones[1]);
    game.move(game.team(0).slice(fixed), zones[2]);
  } else {
    game.move(team(0), point(60, 42));
    game.move(team(1), point(69, 92));
  }
  for (let f = 0; f < (seconds ?? stage.time) * 60 && !game.result; f++) {
    if (id === 10) {
      if (f === 60 * 100) for (const i of [0, 1]) game.move(team(i), zones[i]);
      if (f === 60 * 236)
        for (const i of [0, 1])
          game.move(
            team(i).filter((u) => u.type !== 7),
            zones[2],
          );
    }
    game.tick(1 / 60);
  }
  return game;
}
