import { tr } from "./i18n.ts";
import data from "./scenarios.ts";
import {
  dist,
  flying,
  tilePoint,
  transport,
  units,
  type Point,
} from "./world.ts";
import type { Game, Unit } from "./game.ts";
import type { Mission } from "./missions.ts";
type Zone = Mission["zones"][number];
type Scenario = (typeof data)[number];
export function scenario(map: number) {
  const s = data.find((d) => d.map === map);
  if (!s) throw Error(tr("終章の作戦がありません"));
  return s;
}
const ground = (u: Unit) => !flying(u.d.mode) && u.d.mode !== "boat";
const inside = (u: Unit, z: Point) => dist(u, z) <= 56;
const held = (z: Zone) => z.owner === 0 && !z.contested && z.claim !== 1;
const seconds = (n: number) => Math.floor(n + 1e-7);

export class Finale {
  spec: Scenario;
  zones: Zone[];
  base?: Zone;
  cars: Unit[] = [];
  private mortars: Unit[] = [];
  positions: number[] = [];
  routes: { delay: number; trigger?: string; path: Point[] }[] = [];
  state = {
    steps: [] as number[],
    delivered: [] as boolean[],
    timer: 0,
    repair: 0,
    failed: false,
    started: false,
    contact: [false, false],
    gate: -1,
    next: 0,
    waiting: false,
    finish: false,
    loaded: false,
    bonus: false,
  };
  get code() {
    return this.spec.code;
  }
  get bonus() {
    return this.state.bonus;
  }
  get count() {
    return this.state.delivered.filter(Boolean).length;
  }
  get canFinish() {
    return (
      this.code === "11A" &&
      this.count >= 1 &&
      this.state.contact.every(Boolean)
    );
  }
  constructor(spec: Scenario, zones: Zone[], columns: number) {
    this.spec = spec;
    this.zones = zones;
    for (const wave of spec.waves) {
      const [x, z] = wave.route[0];
      const path = wave.route
        .slice(wave.route.length > 1 ? 1 : 0)
        .map(([a, b]) => tilePoint(a, b));
      for (let i = 0; i < wave.count; i++) {
        const [dx, dz] = [
          [0, 0],
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
          [2, 2],
          [-2, 2],
        ][i];
        this.positions.push((z + dz) * columns + x + dx);
        this.routes.push({ delay: wave.delay, trigger: wave.trigger, path });
        this.state.steps.push(0);
      }
    }
    if (this.code === "11B") this.base = zones[2];
    if (this.code === "13A" || this.code === "15A") this.base = zones[0];
    if (["12A", "13A", "14A", "15A"].includes(this.code))
      for (const z of zones) z.owner = 1;
    if (this.code.endsWith("B") && this.code !== "13B")
      for (const z of zones.slice(0, 2)) z.owner = 1;
    if (this.base) this.base.owner = 0;
    if (this.code === "15B" || this.code === "11A") zones[2].owner = 0;
    if (this.code === "14B") zones[2].owner = 1;
  }
  // Move a blocked starting cell only within its own detachment.
  spawn(g: Game, k: number, mode: string) {
    const w = g.world,
      origin = w.center(this.positions[k]);
    return w.tiles
      .flatMap((t, i) => {
        if (t.water !== (mode === "boat")) return [];
        const point = w.center(i),
          r = dist(point, origin);
        return r <= 96 ? [{ i, point, r }] : [];
      })
      .sort((a, b) => a.r - b.r);
  }
  setup(g: Game) {
    if (this.code === "13A")
      this.mortars = g.team(1).filter((u) => u.d.mode === "deploy");
    const add = (name: string, p: Point, type = -1) => {
      const d = { ...(type < 0 ? transport : units[type]), name };
      if (this.code === "11A") d.guns = [];
      if (this.code === "12B") d.speed = 8;
      const u: Unit = {
        x: p.x,
        z: p.z,
        y: 0,
        id: g.all.length,
        side: 0,
        type,
        d,
        support: true,
        convoy: this.code !== "11A",
        waiting: true,
        hp: d.hp,
        yaw: Math.PI,
        v: 0,
        moving: false,
        path: [],
        goal: { x: p.x, z: p.z },
        seen: false,
        cool: d.guns.map(() => 0),
        deploy: 0,
      };
      u.y = g.alt(u);
      this.cars.push(u);
      g.all.push(u);
      this.state.delivered.push(false);
    };
    switch (this.code) {
      case "11A":
        for (const z of this.zones.slice(0, 2)) add(z.label, z, 0);
        break;
      case "12B":
        for (let i = 0; i < 3; i++)
          add(tr("友軍") + (i + 1), tilePoint(46 + i * 2, 55), 0);
        break;
      case "13B":
        for (let i = 0; i < 3; i++)
          add(tr("第12小隊"), tilePoint(11, 29 + i * 2), i === 0 ? 1 : 2);
        break;
    }
  }
  // The reserve battery at the northern checkpoint joins the counterattack
  // when both aid stations fall. Until then it is still travelling packed up.
  inReserve(u: Unit) {
    return this.code === "14B" && !this.state.started && u.d.mode === "deploy";
  }
  objective(g: Game, u: Unit) {
    const i = u.id - g.all.findIndex((t) => t.side),
      { delay, path, trigger } = this.routes[i],
      s = this.state;
    if (g.elapsed < delay) return;
    switch (trigger) {
      case "bridge":
        if (!s.contact[1]) return;
        break;
      case "relay":
        if (s.gate < 0) return;
        return this.zones[s.gate];
      case "north":
      case "west":
      case "east":
      case "air":
      case "both":
      case "broadcast":
        if (!s.started) return;
        break;
      case "convoy":
        if (s.gate < 0) return;
        if (u.type === 7) return tilePoint(s.gate === 0 ? 30 : 64, 10);
        break;
    }
    // A mortar at a fixed site fires using shared sight, without moving.
    if (this.code === "13A" && u.d.mode === "deploy") return;
    let k = s.steps[i];
    if (k < path.length - 1 && inside(u, path[k])) s.steps[i] = ++k;
    return path[k];
  }
  locked(z: Zone) {
    const [a, b, c] = this.zones;
    if (this.code === "14B" && z === c) return !held(a) || !held(b);
    if (this.code === "15B" && z === a && !this.state.loaded) return true;
    if (this.code === "14A" && z === c) return !held(a) && !held(b);
    return (
      this.code === "11A" ||
      this.code === "13A" ||
      (this.code === "12B" && z === c)
    );
  }
  private send(g: Game, u: Unit, ...points: Point[]) {
    const path: Point[] = [];
    for (const p of points) {
      const segment = g.world.path(path.at(-1) ?? u, p, u.d.mode, u.d.size);
      if (!segment) return false;
      path.push(...segment);
    }
    u.path = path;
    u.goal = points.at(-1)!;
    u.waiting = false;
    return true;
  }
  get actions() {
    if (this.code === "13B")
      return [this.state.waiting ? tr("第12小隊 前進") : tr("第12小隊 待機")];
    return this.canFinish ? [tr("帰還を確定")] : [];
  }
  command() {
    const s = this.state;
    if (this.canFinish) {
      s.finish = true;
      return;
    }
    if (this.code === "13B") {
      s.waiting = !s.waiting;
      for (const u of this.cars) u.waiting = s.waiting;
      return;
    }
  }
  get status() {
    const s = this.state,
      n = seconds(s.timer),
      [a, b] = this.zones;
    switch (this.code) {
      case "11A":
        return (
          tr("接触 ") +
          s.contact.filter(Boolean).length +
          tr("/2　帰還 ") +
          this.count
        );
      case "12A":
        return tr("北詰 ") + n + tr("/60秒");
      case "13A":
        return (
          tr("迫撃砲撃破 ") + s.contact.filter(Boolean).length + tr("/2両")
        );
      case "14A":
        return tr("中継所 ") + [a, b].filter(held).length + "/2";
      case "15A":
        return tr("両谷 ") + n + tr("/30秒");
      case "11B":
        return tr("両拠点 ") + n + tr("/45秒");
      case "12B":
        return tr("北口通過 ") + this.count + "/2";
      case "13B":
        return tr("合流 ") + n + tr("/30秒");
      case "14B":
        return tr("救護所 ") + [a, b].filter(held).length + "/2";
      default:
        return s.loaded
          ? tr("停戦放送 ") + n + tr("/90秒")
          : tr("回線復旧 ") + seconds(s.repair) + tr("/4秒");
    }
  }
  get guidance() {
    const s = this.state;
    if (this.canFinish) return tr("主任務達成。残りを待つか、帰還を確定。");
    switch (this.code) {
      case "11A":
        return tr("地上部隊をAとBへ。誘導車が動き出したら集合所まで護衛せよ。");
      case "12A":
        if (s.started)
          return held(this.zones[0])
            ? tr("北東から反撃。北詰を守れ。")
            : tr("北詰の時計が停止。敵を円の外へ。");
        return s.contact[1]
          ? tr("北西の敵が動いた。石橋を押さえ、北詰へ。")
          : tr("石橋から北詰へ。西の歩道橋は歩兵だけが渡れる。");
      case "13A":
        return this.base!.progress
          ? tr("分岐点に敵が侵入。地上部隊を戻せ。")
          : s.contact.some(Boolean)
            ? (s.contact[0] ? tr("東") : tr("西")) +
              tr("の砲が残っている。分岐点の守りを忘れるな。")
            : tr("分岐点を守り、両砲座の自走迫撃砲を撃破。占領は不要。");
      case "14A":
        return s.gate < 0 || this.locked(this.zones[2])
          ? tr("片岸の中継所を奪い、北の司令部へ。")
          : this.zones[s.gate].label +
              tr("に敵の予備隊。中継所を一つは確保し続けろ。");
      case "15A":
        if (this.base!.progress) return tr("坑口に敵が侵入。地上部隊を戻せ。");
        if (!s.started)
          return tr(
            "坑口を守り、西谷と東谷を奪え。片方を取ると敵のヘリが動く。",
          );
        if (held(this.zones[1]) && held(this.zones[2]))
          return tr("両谷を確保。反撃を食い止めろ。");
        return tr("東からヘリが接近。両谷の予備隊が奪い返しに来る。");
      case "11B":
        return tr("観測所と峠口を維持。連絡所にも注意。");
      case "12B":
        return s.gate < 0
          ? tr("先に取った関所へ偵察車3台が出発する。2台を北口まで守れ。")
          : this.zones[s.gate].label + tr("経由で北口へ。");
      case "13B":
        return tr("北の合流点に自軍と第12小隊を集め、敵を円から追い出せ。");
      case "14B":
        return this.locked(this.zones[2])
          ? tr("旧救護所A・Bを両方確保すると、北の検問所を制圧できます。")
          : tr("両岸を守りながら、北の検問所を制圧せよ。");
      default:
        return s.loaded
          ? tr("監視所と検問所を確保して放送。南の帰還路の防衛は副任務。")
          : tr("歩兵班を監視所Aへ。");
    }
  }
  update(g: Game, dt: number) {
    const [a, b, c] = this.zones,
      s = this.state,
      team = g.team(0),
      land = team.filter(ground),
      cars = this.cars;
    const present = (z: Zone) =>
      land.some((u) => inside(u, z)) &&
      !g.team(1).some((u) => ground(u) && inside(u, z));
    const end = (reason: string, won = false, bonus = false) => {
      g.result = won ? "勝利" : "敗北";
      g.mission.reason = reason;
      s.bonus = won && bonus;
    };
    const both = held(a) && held(b),
      timeout = g.elapsed + 1e-7 >= g.stage.time;
    if (!team.length) return end(tr("自軍全滅"));
    const available = cars.filter((u) => u.hp).length + this.count;
    if (this.code === "11A" || this.code === "12B") {
      const rescue = this.code === "11A",
        need = rescue ? 1 : 2;
      if (available < need)
        return end(
          rescue
            ? tr("誘導員を両班とも失った")
            : tr("通過できる車両が足りない"),
        );
      if (!rescue && s.gate < 0) s.gate = [a, b].findIndex(held);
      for (const [i, u] of cars.entries()) {
        if (!u.hp) continue;
        if (rescue && u.waiting && land.some((t) => inside(t, this.zones[i]))) {
          s.contact[i] = true;
          u.convoy = true;
          this.zones[i].owner = 0;
          this.send(g, u, c);
        }
        if (!rescue && u.waiting && s.gate >= 0 && g.elapsed >= s.next) {
          if (this.send(g, u, this.zones[s.gate], c)) s.next = g.elapsed + 8;
        }
        if (!u.waiting && inside(u, c)) {
          s.delivered[i] = true;
          u.hp = 0;
        }
      }
      if (
        this.count >= need &&
        (!rescue || s.contact.every(Boolean)) &&
        (this.count === available || this.code === "12B" || s.finish || timeout)
      )
        return end(
          rescue ? tr("誘導班が集合所に帰還") : tr("友軍が通過"),
          true,
          rescue ? this.count === 2 : both,
        );
    } else if (this.code === "12A") {
      if (b.claim === 0 || b.contested || held(b) || held(a))
        s.contact[1] = true;
      if (held(a)) {
        s.started = true;
        s.timer += dt;
      } else if (a.owner !== 0) s.timer = 0;
      if (s.started && !held(b)) s.failed = true;
      if (seconds(s.timer) >= 60 || !g.team(1).length)
        return end(
          seconds(s.timer) >= 60 ? tr("北詰を守り切った") : tr("敵軍全滅"),
          true,
          s.started && !s.failed,
        );
    } else if (this.code === "13A") {
      for (const [i, u] of this.mortars.entries()) {
        if (u.hp > 0) continue;
        s.contact[i] = true;
        this.zones[i + 1].owner = 0;
      }
      if (s.contact.every(Boolean))
        return end(tr("東西の砲撃が止まった"), true, g.elapsed <= 180 + 1e-7);
    } else if (this.code === "14A") {
      if (s.gate < 0) s.gate = [a, b].findIndex(held);
      if (!held(a) && !held(b)) {
        c.claim = -1;
        c.progress = 0;
      } else if (held(c)) return end(tr("北岸の司令部を制圧"), true, both);
      if (!g.team(1).length) return end(tr("敵軍全滅"), true, both);
    } else if (this.code === "15A") {
      if (held(b) || held(c)) s.started = true;
      if (held(b) && held(c)) s.timer += dt;
      else if (b.owner !== 0 || c.owner !== 0) s.timer = 0;
      if (seconds(s.timer) >= 30 || !g.team(1).length)
        return end(
          seconds(s.timer) >= 30 ? tr("両谷の攻撃を阻止") : tr("敵軍全滅"),
          true,
          team.filter((u) => u.type === 1).length >= 3,
        );
    } else if (this.code === "11B") {
      if (
        s.started &&
        (a.contested || b.contested || a.owner !== 0 || b.owner !== 0)
      )
        s.failed = true;
      if (both) {
        s.started = true;
        s.timer += dt;
      } else if (a.owner !== 0 || b.owner !== 0) s.timer = 0;
      if (seconds(s.timer) >= 45)
        return end(tr("尾根の両端を確保"), true, !s.failed);
    } else if (this.code === "13B") {
      if (!available) return end(tr("第12小隊が全滅した"));
      if (!s.started && !s.waiting) {
        for (const u of cars) this.send(g, u, tilePoint(16, 19), a);
        s.started = true;
      }
      if (present(a) && cars.some((u) => u.hp && inside(u, a))) s.timer += dt;
      if (seconds(s.timer) >= 30)
        return end(tr("第12小隊と合流"), true, held(b));
    } else if (this.code === "14B") {
      if (both) s.started = true;
      for (const [i, z] of [a, b].entries()) {
        if (z.owner === 0) s.contact[i] = true;
        if (z.owner === 1 && s.contact[i]) s.failed = true;
      }
      if (both && held(c))
        return end(tr("両岸と検問所を奪還"), true, !s.failed);
    } else if (this.code === "15B") {
      const foot = land.filter((u) => u.type === 7);
      if (!s.loaded && !foot.length)
        return end(tr("回線を復旧できる歩兵を失った"));
      if (!s.loaded) {
        s.repair =
          present(a) && foot.some((u) => inside(u, a)) ? s.repair + dt : 0;
        if (seconds(s.repair) >= 4) {
          s.loaded = true;
          a.owner = 0;
        }
      }
      if (s.loaded && both) {
        s.started = true;
        s.timer += dt;
      }
      if (s.started && c.owner === 1) s.failed = true;
      if (seconds(s.timer) >= 90)
        return end(tr("停戦放送を完了"), true, !s.failed);
    }
    if (!land.length && this.code === "13B")
      return end(tr("合流できる地上部隊を失った"));
    if ((this.code === "11B" || this.code === "14B") && !g.team(1).length)
      return end(tr("敵軍全滅"), true, s.started && !s.failed);
    if (timeout) return end(tr("制限時間終了"));
  }
}
