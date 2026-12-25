import { tr } from "./i18n.ts";
import { Deployment, areaCenter, type Placement } from "./deployment";
import { Game, type Unit } from "./game";
import { identity, insignia } from "./identity";
import type { View } from "./view";
import { step, type Point } from "./world";

const pad = (n: number) => String(n).padStart(2, "0");
const at = (x: number, y: number) => `left:${x}px;top:${y}px`;
const el = (id: string) => document.getElementById(id)!;
type Target = { i: number; area: number; x: number; y: number };

export class DeploymentPanel extends Deployment {
  private targets: Target[] = [];
  private drag?: {
    id: number;
    x: number;
    y: number;
    pin?: Unit;
    moved: boolean;
  };
  private preview?: Target;
  private proposal?: Placement;
  private message = "";
  private suggest = false;
  private name(i: number) {
    return this.game.stage.deployment ? this.game.areaNames[i] : tr("自軍");
  }
  private label(i: number) {
    const [x, , z] = this.game.deploymentAreas[this.game.areaOf(i)];
    return (
      String.fromCharCode(65 + (i % this.game.world.grid) - x) +
      (Math.floor(i / this.game.world.grid) - z + 1)
    );
  }
  private position(u: Unit) {
    const area = this.game.initialArea[u.id];
    if (area < 0) return tr("東岸");
    return (
      (this.game.stage.deployment ? this.name(area) + " " : "") +
      this.label(this.game.world.cell(u))
    );
  }

  private list() {
    const g = this.game,
      team = g.team(0),
      selected = [...this.selected];
    const pressed = (units: Unit[]) =>
      !!units.length && units.every((u) => this.selected.has(u));
    const landing = g.mission.north?.landing;
    const forward = team.filter((u) => g.initialArea[u.id] < 0);
    const fixedFoot = selected.every(
      (u) => u.type === 7 && u.id < g.stage.preset.length,
    );
    const returning =
      !!selected.length && selected.every((u) => forward.includes(u));
    const canCross =
      selected.length &&
      fixedFoot &&
      (returning ||
        (selected.every((u) => !forward.includes(u)) &&
          selected.length + forward.length <= 2));
    const tabs = g.deploymentAreas.map((_, i) => {
      const wing = this.wing(i);
      return `<button data-do="wingSelect" data-i="${i}" aria-pressed="${pressed(wing)}" ${wing.length ? "" : "disabled"}>${this.name(i)}　${wing.length}</button>`;
    });
    const all = team.filter((u) => g.initialArea[u.id] >= 0);
    if (g.stage.deployment || team.some((u) => u.d.mode === "boat"))
      tabs.push(
        `<button data-do="allDeploy" aria-pressed="${pressed(all)}">${tr("全選択")}</button>`,
      );
    el("deploymentAreas").innerHTML =
      `<div class="areaTabs">${tabs.join("")}</div>
      <div class="areaHint"><b>${selected.length}${tr("隊選択中")}</b>
      <button data-do="multiDeploy" aria-pressed="${this.multiple}">${tr("複数選択")}${this.multiple ? tr("中") : ""}</button>
      <button data-do="undoDeploy" ${this.canUndo ? "" : "disabled"}>${tr("元に戻す")}</button></div>
      ${landing ? `<div class="landing"><span>${tr("東岸の先発隊")}　${forward.length}${tr("/2班")}</span><button data-do="ferry" ${canCross ? "" : "disabled"}>${returning ? tr("西岸に戻す") : tr("東岸に先行")}</button></div>` : ""}`;
    const panel = el("placements"),
      old = panel.scrollTop;
    const types = [...new Set(team.map((u) => u.type))];
    const chips = types.map((type) => {
      const units = team.filter((u) => u.type === type);
      const d = units[0].d;
      return `<button data-do="typeDeploy" data-i="${type}" aria-label="${d.name}${tr("をまとめて選択")}" aria-pressed="${pressed(units)}">${insignia(d.mode)}${identity[d.mode].label} ${units.length}</button>`;
    });
    const note = selected.some((u) => u.d.mode === "boat")
      ? tr("水上艇は水面のある区域に配置できます。")
      : landing
        ? tr("東岸に先行できるのは固定の歩兵のみです。")
        : "";
    panel.innerHTML = `<div class="deployTypes">${chips.join("")}</div>
      <p>${tr("機種で一括選択、番号で個別調整。")}${note}</p>
      <div class="deployRoster">${team.map((u, i) => `<button data-do="piece" data-i="${i}" aria-pressed="${this.selected.has(u)}"><b>${pad(i + 1)}</b> ${insignia(u.d.mode)} ${u.d.name}<em>${u.type < 0 ? tr("護衛対象") : i < g.stage.preset.length ? tr("固定") : tr("追加")}　${this.position(u)}</em></button>`).join("")}</div>`;
    panel.scrollTop = old;
  }

  action(action: string, i: number, extend = false) {
    this.message = "";
    this.suggest = [
      "wingSelect",
      "typeDeploy",
      "allDeploy",
      "area",
      "piece",
    ].includes(action);
    const g = this.game,
      team = g.team(0);
    const choose = (units: Unit[]) =>
      this.select(units, extend || this.multiple);
    switch (action) {
      case "area":
        this.focus = i;
        break;
      case "wingSelect":
        el("placements").scrollTop = 0;
        choose(this.wing(i));
        if (!this.multiple && !extend) this.focus = -1;
        break;
      case "allDeploy":
        this.select(
          team.filter((u) => g.initialArea[u.id] >= 0),
          false,
        );
        this.focus = -1;
        break;
      case "typeDeploy":
        choose(team.filter((u) => u.type === i));
        if (!this.multiple && !extend) this.focus = -1;
        break;
      case "piece":
        choose([team[i]]);
        if (!this.multiple && !extend) this.focus = g.initialArea[team[i].id];
        break;
      case "multiDeploy":
        this.multiple = !this.multiple;
        if (this.multiple && this.selected.size > 1) this.select([], false);
        break;
      case "undoDeploy":
        this.undo();
        this.focus = -1;
        break;
      case "ferry": {
        const landing = g.mission.north!.landing!;
        if (
          [...this.selected].every((u) =>
            landing.includes(this.game.world.cell(u)),
          )
        ) {
          const area = this.focus < 0 ? 1 : this.focus;
          const plan = this.planner.plan(
            area,
            areaCenter(g.deploymentAreas[area]),
          );
          if (!plan || !this.apply(plan))
            this.message = tr("空きがありません。別の区域を選んでください。");
        } else {
          const slots = landing.filter(
            (k) => !team.some((u) => this.game.world.cell(u) === k),
          );
          this.apply(new Map([...this.selected].map((u, j) => [u, slots[j]])));
        }
        this.focus = -1;
        break;
      }
      case "autoPlace": {
        const list = team.map((u) => u.type).filter((t) => t >= 0);
        const reset = new Game(
          g.stage,
          list,
          [],
          g.team(1).map((u) => u.type),
        );
        this.apply(
          new Map(team.map((u, j) => [u, this.game.world.cell(reset.all[j])])),
        );
        this.focus = -1;
        break;
      }
    }
  }

  private hint() {
    if (this.message) return this.message;
    if (!this.selected.size) return tr("配置する部隊を選択してください");
    return this.focus < 0
      ? tr("青緑の枠をタップ、またはドラッグで配置")
      : tr("青緑の点をタップ、またはドラッグで配置");
  }

  draw(view: View, left: number, top: number, w: number, height: number) {
    const g = this.game,
      map = el("deployGrid"),
      dock = el("deployDock");
    const detail = this.focus >= 0;
    this.list();
    dock.style.cssText = `${at(left, top + height - 46)};width:${w}px`;
    dock.innerHTML =
      [-1, ...g.deploymentAreas.keys()]
        .map(
          (i) =>
            `<button data-do="area" data-i="${i}" aria-pressed="${this.focus === i}">${i < 0 ? tr("全景") : this.name(i) + tr("拡大")}</button>`,
        )
        .join("") +
      `<button data-do="autoPlace">${tr("自動配置に戻す")}</button>`;
    const h = height - 46,
      banner = h < 200 ? 22 : 30;
    map.style.cssText = `${at(left, top)};width:${w}px;height:${h}px`;
    const bounds = g.deploymentAreas[Math.max(0, this.focus)];
    const [x1, x2, z1, z2] = bounds;
    const mid = detail
      ? areaCenter(bounds)
      : { x: g.world.width / 2, z: g.world.depth / 2 };
    const scale = Math.min(
      w /
        (detail ? Math.max(160, (x2 - x1 + 3.5) * step) : g.world.width * 1.06),
      (h - banner) /
        (detail
          ? Math.max(115, (z2 - z1 + 2.8) * step)
          : g.world.depth * 0.825),
    );
    view.span = view.hud.width / scale;
    view.angle = 0;
    const anchor = view.ground(
      left + w / 2,
      top + (h + banner) / 2,
      detail ? g.world.surface(mid) : 15,
    );
    view.x += mid.x - anchor.x;
    view.z += mid.z - anchor.z;
    view.update();
    view.draw();
    const project = (p: Point) => {
      const [x, y] = view.project(p, g.world.surface(p));
      return { x: x - left, y: y - top };
    };
    this.targets = [];
    let html = "";
    const size = Math.min(45, step * scale * 0.88);
    map.style.setProperty("--sz", size + "px");
    map.classList.toggle("deployOverview", !detail);
    for (const [area, [a, b, c, d]] of g.deploymentAreas.entries()) {
      if (detail && this.focus !== area) continue;
      const points: Target[] = [];
      for (let z = c; z <= d; z++)
        for (let x = a; x <= b; x++) {
          const i = x + z * this.game.world.grid;
          points.push({ i, area, ...project(this.game.world.center(i)) });
        }
      this.targets.push(...points);
      const xs = points.map((p) => p.x),
        ys = points.map((p) => p.y);
      const x = (Math.max(...xs) + Math.min(...xs)) / 2,
        y = (Math.max(...ys) + Math.min(...ys)) / 2;
      if (!detail) {
        const width = (b - a + 1) * step * scale,
          boxHeight = Math.max(
            24,
            Math.max(...ys) - Math.min(...ys) + step * scale * 0.8,
          );
        html += `<button class="zoneTarget" data-zone="${area}" style="${at(x, y)};width:${width}px;height:${boxHeight}px" aria-label="${this.name(area)}${tr("に配置")}"><b>${this.name(area)}</b></button>`;
      } else {
        const topY = Math.max(
          banner + 9,
          Math.min(...ys) - step * scale * 0.81,
        );
        for (const p of points.filter(
          (t) => t.i < this.game.world.grid * (c + 1),
        ))
          html += `<span style="${at(p.x, topY)}">${this.label(p.i)[0]}</span>`;
        for (const p of points.filter(
          (t) => t.i % this.game.world.grid === Math.floor((a + b) / 2),
        ))
          html += `<span style="${at(g.mission.north?.landing && area === 0 ? Math.max(...xs) + step * scale : Math.min(...xs) - step * scale, p.y)}">${Math.floor(p.i / this.game.world.grid) - c + 1}</span>`;
      }
    }
    const team = g.team(0);
    if (detail) {
      const occupied = new Set(team.map(this.game.world.cell));
      const valid = new Set(this.planner.cells);
      for (const { i, x, y } of this.targets)
        if (!occupied.has(i) && valid.has(i))
          html += `<button class="vacant" data-do="locate" data-i="${i}" style="${at(x, y)}" aria-label="${this.label(i)}${tr("に配置")}"></button>`;
    }
    for (const [j, u] of team.entries()) {
      if (detail && g.initialArea[u.id] !== this.focus) continue;
      const { x, y } = project(u);
      const style = at(x, y),
        cls = this.selected.has(u) ? "chosenPin" : "occupied";
      html += detail
        ? `<button class="${cls}" data-do="piece" data-i="${j}" style="${style}" aria-label="${pad(j + 1)} ${u.d.name}${tr("を選択")}">${pad(j + 1)}</button>`
        : `<i class="${cls}" style="${style}"></i>`;
    }
    this.drag = this.preview = this.proposal = undefined;
    map.classList.remove("previewing");
    map.innerHTML =
      html +
      `<div id="deployGhost"></div><output id="deployHint">${this.hint()}</output>`;
    if (this.suggest && this.selected.size > 1) {
      // A selection previews a formation, never a silent change of wing.
      const areas = new Set([...this.selected].map((u) => g.initialArea[u.id]));
      const area = detail ? this.focus : areas.size === 1 ? [...areas][0] : -1;
      if (area >= 0) {
        const target = this.game.world.cell(
          areaCenter(g.deploymentAreas[area]),
        );
        this.show(this.targets.find((t) => t.i === target));
      }
    }
    this.suggest = false;
    this.bindMap(map, () => this.draw(view, left, top, w, height));
  }
  private show(target?: Target) {
    if (this.preview === target) return;
    this.preview = target;
    this.proposal =
      target &&
      this.planner.plan(target.area, this.game.world.center(target.i));
    const ghost = el("deployGhost"),
      hint = el("deployHint");
    ghost.replaceChildren();
    hint.textContent = this.hint();
    el("deployGrid").classList.toggle("previewing", !!this.proposal);
    if (!target || !this.selected.size) return;
    if (!this.proposal) {
      hint.textContent = [...this.selected].some((u) => u.d.mode === "boat")
        ? tr("水面を含む空きが足りません")
        : tr("全員を置けません。選択数を減らしてください");
      return;
    }
    hint.textContent = tr("{area}　{count}隊の配置予定　{action}", {
      area: this.name(target.area),
      count: this.proposal.size,
      action: this.drag ? tr("離して確定") : tr("タップで配置"),
    });
    ghost.innerHTML = [...this.proposal]
      .map(([u, i]) => {
        const t = this.targets.find((p) => p.i === i)!;
        return `<i style="${at(t.x, t.y)}">${this.focus < 0 ? "" : pad(u.id + 1)}</i>`;
      })
      .join("");
  }

  private bindMap(map: HTMLElement, redraw: () => void) {
    const nearest = (e: PointerEvent) => {
      const rect = map.getBoundingClientRect();
      const x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      if (x < 0 || x > rect.width || y < 0 || y > rect.height) return;
      const under = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-zone]");
      const zone = under ? Number(under.dataset.zone) : undefined;
      if (this.focus < 0 && zone === undefined) return;
      let best: Target | undefined,
        distance =
          zone === undefined
            ? parseFloat(map.style.getPropertyValue("--sz")) * 1.25
            : Infinity;
      for (const t of this.targets) {
        if (zone !== undefined && t.area !== zone) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < distance) {
          best = t;
          distance = d;
        }
      }
      return best;
    };
    const commit = () => {
      if (this.proposal && this.apply(this.proposal)) {
        this.message = tr("{area}に{count}隊を配置しました", {
          area: this.name(this.preview!.area),
          count: this.proposal.size,
        });
      } else if (this.preview) this.message = el("deployHint").textContent!;
      else this.message = "";
      redraw();
    };
    map.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || this.drag) return;
      const pin = (e.target as Element).closest<HTMLElement>("[data-do=piece]");
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        pin: pin ? this.game.team(0)[Number(pin.dataset.i)] : undefined,
      };
      map.setPointerCapture(e.pointerId);
      this.show();
      if (!pin) this.show(nearest(e));
    };
    map.onpointermove = (e) => {
      if (!e.isPrimary) return;
      if (this.drag && !this.drag.moved) {
        if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) < 5)
          return;
        this.drag.moved = true;
        const pin = this.drag.pin;
        if (pin && !this.selected.has(pin)) {
          this.select([pin], false);
          this.show();
        }
      }
      if (!this.drag && (e.target as Element).closest("[data-do=piece]"))
        this.show();
      else if (this.drag || e.pointerType === "mouse") this.show(nearest(e));
    };
    map.onpointerleave = () => {
      if (!this.drag) this.show();
    };
    map.onlostpointercapture = map.onpointercancel = (e) => {
      if (this.drag?.id === e.pointerId) {
        this.drag = undefined;
        redraw();
      }
    };
    map.onpointerup = (e) => {
      const drag = this.drag;
      if (!drag || e.pointerId !== drag.id) return;
      this.drag = undefined;
      if (drag.pin && !drag.moved) {
        this.select(
          [drag.pin],
          this.multiple || e.shiftKey || e.ctrlKey || e.metaKey,
        );
        this.message = "";
        this.suggest = true;
        redraw();
      } else {
        this.show(nearest(e));
        commit();
      }
    };
    // Pointer releases have already been handled, including touch drags.
    map.onclick = (e) => {
      e.stopPropagation();
      if (e.detail) return;
      const b = (e.target as Element).closest("button");
      if (!b) return;
      const i = Number(b.dataset.i);
      if (b.dataset.do === "piece") {
        this.action("piece", i);
        redraw();
      } else {
        const area = Number(b.dataset.zone);
        const target =
          b.dataset.zone === undefined
            ? i
            : this.game.world.cell(areaCenter(this.game.deploymentAreas[area]));
        this.show(this.targets.find((t) => t.i === target));
        commit();
      }
    };
  }
}
