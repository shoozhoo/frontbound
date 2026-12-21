import data from "./finale.json" with { type: "json" };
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
  if (!s) throw Error("終章の作戦がありません");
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
  initial = 0;
  positions: number[] = [];
  routes: { delay: number; trigger?: string; path: Point[] }[] = [];
  state = {
    steps: [] as number[],
    delivered: [] as boolean[],
    exits: [] as { id: number; power: number }[],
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
  get needed() {
    return Math.ceil(this.initial / 2);
  }
  get withdrawing() {
    return this.code === "13A"
      ? seconds(this.state.timer) >= 180
      : this.code === "15A" && seconds(this.state.timer) >= 540;
  }
  get canFinish() {
    switch (this.code) {
      case "11A":
        return this.count >= 1 && this.state.contact.every(Boolean);
      case "12A":
        return this.count >= 3;
      case "13A":
      case "15A":
        return this.state.exits.length >= this.needed;
      default:
        return false;
    }
  }
  constructor(spec: Scenario, zones: Zone[], columns: number) {
    this.spec = spec;
    this.zones = zones;
    for (const wave of spec.waves) {
      const [x, z] = wave.route[0];
      const path = wave.route.slice(1).map(([a, b]) => tilePoint(a, b));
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
    if (this.code === "15A") this.base = zones[0];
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
    this.initial = g.team(0).filter(ground).length;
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
        convoy: this.code !== "11A" && this.code !== "15A",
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
      case "12A":
        for (let i = 0; i < 4; i++)
          add("車列" + (i + 1), tilePoint(24, 25 - i * 2));
        break;
      case "15A":
        add("避難車", tilePoint(16, 33));
        break;
      case "14A":
        add("輸送車", tilePoint(33, 61));
        break;
      case "12B":
        for (let i = 0; i < 3; i++)
          add("友軍" + (i + 1), tilePoint(46 + i * 2, 55), 0);
        break;
      case "13B":
        for (let i = 0; i < 3; i++)
          add("第12小隊", tilePoint(11, 29 + i * 2), i === 0 ? 1 : 2);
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
      case "secondGate":
        if (s.timer < 135) return;
        break;
      case "boarding":
        if (!s.loaded) return;
        break;
      case "both":
      case "broadcast":
        if (!s.started) return;
        break;
      case "convoy":
        if (s.gate < 0) return;
        if (u.type === 7) return tilePoint(s.gate === 0 ? 30 : 64, 10);
        break;
    }
    let k = s.steps[i];
    if (k < path.length - 1 && inside(u, path[k])) s.steps[i] = ++k;
    return path[k];
  }
  locked(z: Zone) {
    const [a, b, c] = this.zones;
    if (this.code === "14B" && z === c) return !held(a) || !held(b);
    if (this.code === "15B" && z === a && !this.state.loaded) return true;
    return (
      this.code === "11A" ||
      this.code === "13A" ||
      this.code === "14A" ||
      this.code === "15A" ||
      (this.code === "12A" && z === c) ||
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
    if (this.code === "14A") {
      if (!this.state.loaded && this.state.timer > 0) return [];
      return [
        "輸送車・西道",
        "輸送車・東道",
        ...(this.cars[0].path.length
          ? [this.cars[0].waiting ? "発進" : "停車"]
          : []),
      ];
    }
    if (this.code === "13B")
      return [this.state.waiting ? "第12小隊 前進" : "第12小隊 待機"];
    return this.canFinish ? ["帰還を確定"] : [];
  }
  command(g: Game, i: number) {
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
    if (this.code !== "14A") return;
    const u = this.cars[0];
    if (i === 2) {
      if (u.path.length) u.waiting = !u.waiting;
      return;
    }
    if (!s.loaded && inside(u, this.zones[0])) return;
    const via = i ? tilePoint(51, 32) : tilePoint(11, 29);
    this.send(g, u, via, this.zones[+s.loaded]);
  }
  get status() {
    const s = this.state,
      n = seconds(s.timer),
      [a, b] = this.zones;
    if (this.withdrawing)
      return (
        "帰還 " +
        s.exits.length +
        "/" +
        this.initial +
        "（必要 " +
        this.needed +
        "）"
      );
    switch (this.code) {
      case "11A":
        return (
          "接触 " + s.contact.filter(Boolean).length + "/2　帰還 " + this.count
        );
      case "12A":
        return "南岸通過 " + this.count + "/4";
      case "13A":
        return "関門" + (n < 90 ? "A " + n : "B " + (n - 90)) + "/90秒";
      case "14A":
        return (
          "HP " +
          Math.floor((100 * this.cars[0].hp) / this.cars[0].d.hp) +
          "%　" +
          (s.loaded ? "復路" : "乗車 " + n + "/30秒")
        );
      case "15A":
        return "防衛 " + n + "/540秒";
      case "11B":
        return "両拠点 " + n + "/45秒";
      case "12B":
        return "北口通過 " + this.count + "/2";
      case "13B":
        return "合流 " + n + "/30秒";
      case "14B":
        return "救護所 " + [a, b].filter(held).length + "/2";
      default:
        return s.loaded
          ? "停戦放送 " + n + "/90秒"
          : "回線復旧 " + seconds(s.repair) + "/4秒";
    }
  }
  get guidance() {
    const s = this.state;
    if (this.canFinish) return "主任務達成。残りを待つか、帰還を確定。";
    if (this.withdrawing) return "地上部隊を南口へ。脱出後は戻れません。";
    switch (this.code) {
      case "11A":
        return "地上部隊で両班に接触。集合所まで護衛。";
      case "12A":
        return "石橋を確保して車列を発進させる。";
      case "13A":
        return (
          "関門" + (seconds(s.timer) < 90 ? "A" : "B") + "に地上部隊を残す。"
        );
      case "14A":
        return s.timer >= 20 && !s.loaded
          ? "北東に追撃隊。帰り道を決めてください。"
          : s.loaded
            ? "乗車完了。帰り道を選択。"
            : s.timer
              ? "停車して乗車中"
              : "輸送車の通る道を選択。";
      case "15A":
        return "敵だけが坑口に20秒入ると敗北。";
      case "11B":
        return "観測所と峠口を維持。連絡所にも注意。";
      case "12B":
        return s.gate < 0
          ? "先に取った関所に友軍が向かう。"
          : this.zones[s.gate].label + "経由で北口へ。";
      case "13B":
        return "北で第12小隊と合流。待機指示も可能。";
      case "14B":
        return this.locked(this.zones[2])
          ? "両救護所を確保して検問所へ。"
          : "北の検問所を制圧。";
      default:
        return s.loaded
          ? "監視所と検問所を維持。帰還路を守る。"
          : "歩兵班を監視所Aへ。";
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
    if (!team.length && !this.withdrawing) return end("自軍全滅");
    const available = cars.filter((u) => u.hp).length + this.count;
    if (this.code === "11A" || this.code === "12A" || this.code === "12B") {
      const rescue = this.code === "11A",
        bridge = this.code === "12A",
        need = rescue ? 1 : bridge ? 3 : 2;
      if (available < need)
        return end(
          rescue ? "誘導員を両班とも失った" : "通過できる車両が足りない",
        );
      if (!rescue && s.gate < 0)
        s.gate = bridge ? (held(a) ? 0 : -1) : [a, b].findIndex(held);
      for (const [i, u] of cars.entries()) {
        if (!u.hp) continue;
        if (rescue && u.waiting && land.some((t) => inside(t, this.zones[i]))) {
          s.contact[i] = true;
          u.convoy = true;
          this.zones[i].owner = 0;
          this.send(g, u, c);
        }
        if (
          !rescue &&
          u.waiting &&
          s.gate >= 0 &&
          (!bridge || held(a)) &&
          g.elapsed >= s.next
        ) {
          if (this.send(g, u, this.zones[s.gate], c))
            s.next = g.elapsed + (bridge ? 20 : 8);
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
          rescue ? "誘導班が集合所に帰還" : "友軍が通過",
          true,
          rescue
            ? this.count === 2
            : bridge
              ? this.count === 4 && held(b)
              : both,
        );
    } else if (this.code === "13A" || this.code === "15A") {
      const pass = this.code === "15A",
        exit = pass ? b : c;
      if (!this.withdrawing) {
        if (pass) {
          s.timer += dt;
          const van = cars[0];
          if (s.timer >= 360 && van.hp) {
            if (van.waiting) {
              van.convoy = true;
              this.send(g, van, a);
            }
            if (inside(van, a)) {
              van.hp = 0;
              s.delivered[0] = true;
            }
          }
          if (this.withdrawing) {
            a.progress = 0;
            a.claim = -1;
          }
        } else if (present(seconds(s.timer) < 90 ? a : b)) {
          s.timer += dt;
          if (seconds(s.timer) >= 90) a.owner = -1;
          else a.owner = 0;
          if (seconds(s.timer) >= 90) b.owner = 0;
        }
      }
      if (this.withdrawing)
        for (const u of land)
          if (inside(u, exit)) {
            s.exits.push({ id: u.id, power: (u.hp * u.d.cost) / u.d.hp });
            u.hp = 0;
          }
      const left = land.filter((u) => u.hp).length,
        n = s.exits.length;
      if (n + left < this.needed) return end("帰還に必要な部隊を失った");
      if (this.canFinish && (!left || s.finish || timeout))
        return end(
          "南口への撤退完了",
          true,
          !left &&
            (pass
              ? g.all.filter((u) => !u.side && !u.support && !u.hp).length -
                  n <=
                1
              : n === this.initial),
        );
    } else if (this.code === "14A") {
      const u = cars[0];
      if (!u.hp) return end("輸送車を失った");
      if (!s.loaded && inside(u, a) && !u.path.length) {
        s.timer += dt;
        if (seconds(s.timer) >= 30) {
          s.loaded = true;
          u.waiting = true;
        }
      }
      if (s.loaded && inside(u, b))
        return end("輸送車が帰還", true, u.hp >= u.d.hp * 0.75);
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
        return end("尾根の両端を確保", true, !s.failed);
    } else if (this.code === "13B") {
      if (!available) return end("第12小隊が全滅した");
      if (!s.started && !s.waiting) {
        for (const u of cars) this.send(g, u, tilePoint(16, 19), a);
        s.started = true;
      }
      if (present(a) && cars.some((u) => u.hp && inside(u, a))) s.timer += dt;
      if (seconds(s.timer) >= 30) return end("第12小隊と合流", true, held(b));
    } else if (this.code === "14B") {
      if (both) s.started = true;
      for (const [i, z] of [a, b].entries()) {
        if (z.owner === 0) s.contact[i] = true;
        if (z.owner === 1 && s.contact[i]) s.failed = true;
      }
      if (both && held(c)) return end("両岸と検問所を奪還", true, !s.failed);
    } else if (this.code === "15B") {
      const foot = land.filter((u) => u.type === 7);
      if (!s.loaded && !foot.length) return end("回線を復旧できる歩兵を失った");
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
      if (seconds(s.timer) >= 90) return end("停戦放送を完了", true, !s.failed);
    }
    if (
      !team.length ||
      (!land.length && !this.canFinish && this.code === "13B")
    )
      return end(team.length ? "合流できる地上部隊を失った" : "自軍全滅");
    if ((this.code === "11B" || this.code === "14B") && !g.team(1).length)
      return end("敵軍全滅", true, s.started && !s.failed);
    if (timeout) return end("制限時間終了");
  }
}
