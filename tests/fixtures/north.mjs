// Deterministic player orders only. Both plans buy the same reinforcements.
import { campaign } from "../../src/world.ts";
import { Game } from "../../src/game.ts";

export function sortie(id, seconds, seed = 1, tactical = true) {
  const extra = { 7: [1], 8: [1, 7], 9: [1, 2], 10: [6, 6] }[id];
  const stage = campaign[id - 1];
  const game = new Game(stage, [...stage.preset, ...extra]);
  const mission = game.mission.north ?? game.mission.polder;
  const zones = mission.zones;
  game.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const team = (i) => mission.detachment(game, i);
  const wings = [0, 1];

  if (id === 8) {
    // Defend against both approaches and send drone cover over the ridge,
    // or concentrate both columns at the junction with infantry going alone.
    if (tactical) {
      const ridge = game.team(0).filter((u) => u.type === 7 || u.type === 3);
      for (const i of wings)
        game.move(
          team(i).filter((u) => !ridge.includes(u)),
          zones[0],
        );
      game.move(ridge, zones[1]);
    } else {
      for (const i of wings) game.move(team(i), mission.targets[0][1]);
      for (const i of wings)
        game.move(
          team(i).filter((u) => u.type === 7),
          zones[1],
        );
    }
  } else if (id === 9 && tactical) {
    // Keep the added vehicles and one western tank at the watch post.
    const guard = game.team(0).slice(stage.preset.length);
    guard.push(team(0).find((u) => u.type === 1));
    for (const i of wings)
      game.move(
        team(i).filter((u) => !guard.includes(u)),
        zones[i],
      );
    game.move(guard, zones[2]);
  } else {
    for (const i of wings) game.move(team(i), zones[i]);
  }

  let advanced = false;
  const both = () => zones[0].owner === 0 && zones[1].owner === 0;
  for (let f = 0; f < (seconds ?? stage.time) * 60 && !game.result; f++) {
    if (id === 7) {
      if (!advanced && both()) {
        game.move(team(1), zones[2]);
        advanced = true;
      }
      // Turn the eastern infantry and APC back to cover the pumping station.
      if (tactical && f === 60 * 100)
        game.move(
          team(1).filter((u) => u.type === 7 || u.type === 2),
          zones[1],
        );
    }
    if (id === 10 && !advanced && (tactical ? f === 60 * 145 : both())) {
      // Either wait for the counterattack or leave immediately after capture.
      for (const i of wings)
        game.move(
          team(i).filter((u) => u.type !== 7),
          zones[2],
        );
      advanced = true;
    }
    game.tick(1 / 60);
  }
  return game;
}
