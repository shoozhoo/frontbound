import { Game, type Shot, type Unit } from "./game.ts";
import { campaign, dimensions, cost, weapons } from "./world.ts";
import type { Waypoint } from "./formation.ts";

export const battleKey = "ridgeline.battle";
const version = 1;

export type BattleView = {
  x: number;
  z: number;
  angle: number;
  span: number;
  range: "attack" | "sight" | "off";
  elevation: boolean;
  mapHidden: boolean;
  selected: number[];
  groups: number[][];
};

// Route endpoints can also be objectives. Only the coordinates and formation
// spacing belong in a route. References between combatants use stable unit IDs.
const waypoint = ({ x, z, marchScale }: Waypoint) => ({ x, z, marchScale });
const projectile = ({ from, contact, ...shot }: Shot) => ({
  ...shot,
  from: from.id,
  contact: contact?.id,
});
function snapshot(g: Game, planned: number[], view: BattleView) {
  const { zones, bridgeHeld, points, rescue, railway, crossroads } = g.mission;
  return {
    version,
    stage: g.stage.name,
    field: [g.world.grid, g.world.rows],
    splitDeployment: !!g.stage.deployment,
    planned,
    view,
    elapsed: g.elapsed,
    nextCPU: g.nextCPU,
    nextScan: g.nextScan,
    marchId: g.marchId,
    fast: g.fast,
    units: g.all.map(({ d, target, goal, path, ...u }) => ({
      ...u,
      goal: waypoint(goal),
      path: path.map(waypoint),
      target: target?.id,
    })),
    shots: g.shots.map(projectile),
    effects: g.effects.map(({ shot, ...effect }) => ({
      ...effect,
      shot: projectile(shot),
    })),
    zones: zones.map(
      ({ label, owner, claim, progress, rate, contested, income }) => ({
        label,
        owner,
        claim,
        progress,
        rate,
        contested,
        income,
      }),
    ),
    points,
    bridgeHeld,
    rescue: rescue?.checkpoint(),
    railway: railway?.checkpoint(),
    crossroads: crossroads?.checkpoint(),
    evacuation: g.mission.evacuation?.checkpoint(),
    north: g.mission.north?.state,
    finale: g.mission.finale?.state,
    polder: g.mission.polder && {
      flank: g.mission.polder.flank,
      held: g.mission.polder.held,
      dispatchedAt: g.mission.polder.dispatchedAt,
    },
    crossing: g.mission.estuary?.crossing,
    broadcast: g.mission.broadcast?.checkpoint(),
  };
}

export function encodeBattle(g: Game, planned: number[], view: BattleView) {
  return JSON.stringify(snapshot(g, planned, view));
}

function check(ok: unknown): asserts ok {
  if (!ok)
    throw Error("中断データが破損しているか、現在のステージと一致しません。");
}

export class MapChangedError extends Error {}

export function restoreBattle(raw: string) {
  const s: ReturnType<typeof snapshot> = JSON.parse(raw);
  const index = campaign.findIndex((stage) => stage.name === s?.stage);
  check(index >= 0 && s.version === version);
  const stage = campaign[index];
  const { columns, rows } = dimensions(stage.map);
  if ((s.field?.[0] ?? 64) !== columns || (s.field?.[1] ?? 64) !== rows)
    throw new MapChangedError(
      "地形が変更されたため、この戦闘は再開できません。ステージ選択から出撃してください。",
    );
  const { view, planned } = s;
  check(
    [
      s.elapsed,
      s.nextScan,
      s.nextCPU,
      s.marchId,
      view.x,
      view.z,
      view.span,
      view.angle,
    ].every(Number.isFinite),
  );
  check(s.elapsed >= 0 && s.elapsed <= stage.time && view.span > 0);
  check(
    ["attack", "sight", "off"].includes(view.range) && view.groups.length === 3,
  );
  const list = s.units
    .filter((u) => !u.side && !u.support && u.type !== -1)
    .map((u) => u.type);
  const enemies = s.units.filter((u) => u.side).map((u) => u.type);
  // Chapter III added reinforcements at the end of each fixed roster.
  // Resume an existing battle with its original units, targets and orders.
  const previousCount: Partial<Record<typeof stage.mission, number>> = {
    polder: 24,
    timber: 28,
    peaks: 32,
    bridges: 36,
  };
  const oldSize = previousCount[stage.mission];
  const expected =
    enemies.length === oldSize ? stage.fixed.slice(0, oldSize) : stage.fixed;
  check(expected.every((t, i) => enemies[i] === t));
  check(
    enemies.slice(stage.fixed.length).every((t) => stage.random.includes(t)) &&
      cost(enemies) <= stage.cpu,
  );
  check(
    planned.length === list.length + Number(stage.mission === "escort") &&
      planned.every(Number.isInteger),
  );

  // Recreate the map, definitions and scenario objects as at deployment.
  // Mutate the existing instances so that the transport, patrol and objective
  // pointers held by the scenario and game all refer to the same objects.
  // Old saves used one start. Validate that plan, preserve ferry assignments
  // and rebuild only the retry positions. Live coordinates are restored below.
  const migrate = stage.deployment && !s.splitDeployment;
  let starts: (number | undefined)[] = planned;
  if (migrate) {
    const legacy = new Game(
      { ...stage, deployment: undefined },
      list,
      planned,
      enemies,
    );
    const landing = legacy.mission.north?.landing;
    starts = planned.map((i) => (landing?.includes(i) ? i : undefined));
  }
  const game = new Game(stage, list, starts, enemies);
  if (migrate)
    planned.splice(0, planned.length, ...game.team(0).map(game.world.cell));
  const m = game.mission;
  check(
    game.all.length === s.units.length && m.zones.length === s.zones.length,
  );
  const unit = (id: number): Unit => {
    check(Number.isInteger(id) && game.all[id]);
    return game.all[id];
  };
  for (const [i, { target, ...u }] of s.units.entries()) {
    const live = unit(i);
    check(
      u.id === i &&
        live.type === u.type &&
        live.side === u.side &&
        live.support === u.support,
    );
    check([u.x, u.y, u.z, u.hp, u.goal.x, u.goal.z].every(Number.isFinite));
    check(u.hp >= 0 && u.hp <= live.d.hp && u.cool.length === live.cool.length);
    check(u.path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z)));
    Object.assign(live, u, {
      d: live.d,
      target: target === undefined ? undefined : unit(target),
    });
  }
  const shot = ({
    from,
    contact,
    ...data
  }: ReturnType<typeof projectile>): Shot => {
    check(weapons[data.weapon]);
    return {
      ...data,
      from: unit(from),
      contact: contact === undefined ? undefined : unit(contact),
    };
  };
  game.shots = s.shots.map(shot);
  game.effects = s.effects.map((e) => ({ ...e, shot: shot(e.shot) }));
  game.elapsed = s.elapsed;
  game.nextScan = s.nextScan;
  game.nextCPU = s.nextCPU;
  game.marchId = s.marchId;
  game.paused = true;
  check(s.points.length === 2 && s.points.every(Number.isFinite));
  m.points = s.points;
  m.bridgeHeld = s.bridgeHeld;
  // Use current map names even when reading a save from an older translation.
  s.zones.forEach((z, i) =>
    Object.assign(m.zones[i], z, { label: m.zones[i].label }),
  );
  if (m.rescue) {
    check(s.rescue);
    const { carrier, ...state } = s.rescue;
    Object.assign(m.rescue, state);
    m.rescue.carrier = carrier === undefined ? undefined : unit(carrier);
    m.rescue.updateCarLabel();
  }
  if (m.railway) {
    check(s.railway);
    Object.assign(m.railway, s.railway);
  }
  if (m.finale) {
    check(
      s.finale &&
        Array.isArray(s.finale.exits) &&
        new Set(s.finale.exits.map((e) => e.id)).size ===
          s.finale.exits.length &&
        s.finale.exits.every((e) => {
          const u = unit(e.id);
          return (
            !u.side &&
            !u.support &&
            !u.hp &&
            Number.isFinite(e.power) &&
            e.power > 0 &&
            e.power <= u.d.cost
          );
        }) &&
        [s.finale.timer, s.finale.repair, s.finale.next].every(
          (n) => Number.isFinite(n) && n >= 0,
        ) &&
        [-1, 0, 1].includes(s.finale.gate) &&
        Array.isArray(s.finale.steps) &&
        s.finale.steps.length === game.stage.fixed.length &&
        s.finale.steps.every(
          (n, i) =>
            Number.isInteger(n) &&
            n >= 0 &&
            n < m.finale!.routes[i].path.length,
        ) &&
        Array.isArray(s.finale.contact) &&
        s.finale.contact.length === 2 &&
        Array.isArray(s.finale.delivered) &&
        s.finale.delivered.length === m.finale.cars.length &&
        [
          ...s.finale.contact,
          ...s.finale.delivered,
          s.finale.started,
          s.finale.loaded,
          s.finale.finish,
          s.finale.waiting,
          s.finale.failed,
          s.finale.bonus,
        ].every((v) => typeof v === "boolean"),
    );
    Object.assign(m.finale.state, s.finale);
  }
  if (m.north) {
    const state = s.north;
    check(
      state &&
        Number.isInteger(state.kills) &&
        state.kills >= 0 &&
        state.kills <= 5 &&
        [-1, 0, 1].includes(state.first) &&
        Number.isFinite(state.seconds) &&
        state.seconds >= 0 &&
        state.seconds <= 60 &&
        state.forward.length === m.north.state.forward.length &&
        state.forward.every((id, i) => id === m.north!.state.forward[i]) &&
        state.transferred.length === 2 &&
        [
          state.started,
          state.reserves,
          state.recalled,
          state.rear,
          state.lost,
          ...state.transferred,
        ].every((v) => typeof v === "boolean"),
    );
    Object.assign(m.north.state, state);
  }
  if (m.polder) {
    check(
      s.polder &&
        [-1, 0, 1].includes(s.polder.flank) &&
        Number.isFinite(s.polder.held) &&
        Number.isFinite(s.polder.dispatchedAt),
    );
    m.polder.flank = s.polder.flank;
    m.polder.held = s.polder.held;
    m.polder.dispatchedAt = s.polder.dispatchedAt;
  }
  if (m.estuary) {
    check(typeof s.crossing === "boolean");
    m.estuary.crossing = s.crossing;
  }
  if (m.broadcast) {
    check(s.broadcast);
    Object.assign(m.broadcast, s.broadcast);
  }
  if (m.evacuation) {
    check(s.evacuation);
    Object.assign(m.evacuation, s.evacuation);
  }
  if (m.crossroads) {
    check(s.crossroads);
    Object.assign(m.crossroads, s.crossroads);
  }
  game.fast = s.fast && game.canAccelerate;
  const friendly = (id: number) => {
    const u = unit(id);
    check(!u.side && !u.support);
    return u;
  };
  const selected = new Set(view.selected.map(friendly).filter((u) => u.hp));
  const groups = view.groups.map((group) => group.map(friendly));
  return { game, index, list, planned, view, selected, groups };
}

export type RestoredBattle = ReturnType<typeof restoreBattle>;
