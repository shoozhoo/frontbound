import type { View } from "./view";
import type { Unit } from "./game";
import { clamp } from "./world";
import { prefs } from "./profile";

// Safari can recognise a page gesture even over controls with touch-action set.
// Keep pointer events for the camera and normal single-finger list scrolling.
export function preventPageZoom() {
  const options = { capture: true, passive: false };
  const cancel = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  for (const type of [
    "gesturestart",
    "gesturechange",
    "gestureend",
    "dblclick",
  ])
    document.addEventListener(type, cancel, options);

  let start: Touch | undefined;
  let lastTap: { x: number; y: number; time: number } | undefined;
  const reset = () => {
    start = lastTap = undefined;
  };
  document.addEventListener("touchcancel", reset, true);
  document.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length === 1) {
        start = event.touches[0];
      } else {
        reset();
        cancel(event);
      }
    },
    options,
  );
  // A drag can finish back at its starting point. Never activate a control
  // in that case, even when a scroll container has reached its limit.
  document.addEventListener(
    "touchmove",
    (event) => {
      const point = event.touches[0];
      if (start && point && moved(start, point)) reset();
    },
    { capture: true, passive: true },
  );
  function moved(a: Touch, b: Touch) {
    const threshold =
      a.target instanceof Element && a.target.closest(".geoMap") ? 5 : 10;
    return (
      Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) >= threshold
    );
  }
  document.addEventListener(
    "touchend",
    (event) => {
      const first = start;
      start = undefined;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("#overlay, #map, #deployGrid, .turntable")) {
        lastTap = undefined;
        cancel(event);
        return;
      }
      const end = event.changedTouches[0];
      if (
        !event.cancelable ||
        !first ||
        !end ||
        event.touches.length ||
        moved(first, end) ||
        target.closest("input, select, label")
      ) {
        lastTap = undefined;
        return;
      }
      // WebKit can zoom before a second tap reaches the same element, e.g.
      // after a stage selection replaces the map. Consume each UI tap and
      // deliver its click exactly once. Native form controls keep their own UI.
      const action = target.closest<HTMLElement>(
        "button, summary, [data-story]",
      );
      if (
        !document.body.classList.contains("battle") ||
        target.closest("dialog")
      ) {
        lastTap = undefined;
        event.preventDefault();
        action?.click();
        return;
      }
      const { clientX: x, clientY: y } = end;
      const time = event.timeStamp;
      const previous = lastTap;
      lastTap = { x, y, time };
      if (
        previous &&
        time - previous.time < 350 &&
        Math.hypot(x - previous.x, y - previous.y) < 32
      ) {
        // Cancelling the second tap also removes its native click.
        event.preventDefault();
        action?.click();
      }
    },
    options,
  );
}

const edgeBand = 40;
function edgeStrength(position: number, extent: number) {
  if (position < 0 || position >= extent) return 0;
  return (
    Math.max(0, 1 - position / edgeBand) -
    Math.max(0, 1 - (extent - 1 - position) / edgeBand)
  );
}
export class Controls {
  box = false;
  groups: Unit[][] = [[], [], []];
  private keys = new Set<string>();
  private points = new Map<number, number[]>();
  private edgeX = 0;
  private edgeY = 0;
  private edgeTime = 0;
  private mapPointer?: number;
  private stopEdge = () => {
    this.edgeX = this.edgeY = this.edgeTime = 0;
  };
  stop = () => {
    this.keys.clear();
    this.points.clear();
    this.mapPointer = undefined;
    this.stopEdge();
  };
  reset() {
    this.box = false;
    this.groups = [[], [], []];
    this.stop();
  }
  constructor(
    v: View,
    active: () => boolean,
    change: () => void,
    briefing: () => boolean,
  ) {
    const cameraActive = () => active() || briefing();
    const el = v.hud,
      points = this.points;
    let sx = 0,
      sy = 0,
      drag = false,
      rotate = false,
      pinch = false,
      twist = 0,
      twisting = false,
      last = 0,
      previous: Unit | undefined;
    const pair = () => {
      const [[x, y], [a, b]] = [...points.values()];
      return [
        (x + a) / 2,
        (y + b) / 2,
        Math.hypot(x - a, y - b),
        Math.atan2(y - b, x - a),
      ];
    };
    el.addEventListener("pointerleave", this.stopEdge);
    window.addEventListener("resize", this.stopEdge);
    window.addEventListener("pointerdown", this.stopEdge, true);
    el.oncontextmenu = (e) => e.preventDefault();
    el.onwheel = (e) => {
      if (cameraActive()) {
        e.preventDefault();
        v.transform(e.offsetX, e.offsetY, Math.exp(e.deltaY * 0.001));
      }
    };
    el.onpointerdown = (e) => {
      if (!cameraActive()) return;
      if (e.button === 1) e.preventDefault();
      el.setPointerCapture(e.pointerId);
      points.set(e.pointerId, [(sx = e.offsetX), (sy = e.offsetY)]);
      rotate = (e.button === 1 && e.altKey) || (briefing() && e.button === 2);
      drag = e.button === 1;
      pinch = points.size > 1;
      twist = 0;
      twisting = false;
      v.area = undefined;
    };
    el.onpointermove = (e) => {
      if (
        active() &&
        prefs.edgeScroll &&
        e.pointerType === "mouse" &&
        !e.buttons &&
        !points.size &&
        this.mapPointer === undefined
      ) {
        this.edgeX = edgeStrength(e.offsetX, v.hud.width);
        this.edgeY = edgeStrength(e.offsetY, v.hud.height);
        if (!this.edgeX && !this.edgeY) this.stopEdge();
      } else this.stopEdge();
      const p = points.get(e.pointerId);
      if (!cameraActive() || !p) return;
      const x = e.offsetX,
        y = e.offsetY,
        touch = e.pointerType !== "mouse";
      const old = points.size === 2 ? pair() : null;
      points.set(e.pointerId, [x, y]);
      if (old) {
        const [a, b, d, r] = pair();
        if (d && old[2]) {
          // Ignore tiny changes of angle between alternating finger events.
          // Once rotation is intentional, track it continuously.
          const delta = r - old[3];
          twist += Math.atan2(Math.sin(delta), Math.cos(delta));
          if (Math.abs(twist) > Math.PI / 90) twisting = true;
          v.transform(
            a,
            b,
            old[2] / d,
            twisting ? twist : 0,
            a - old[0],
            b - old[1],
          );
          if (twisting) twist = 0;
        }
        return;
      }
      if (pinch) return;
      if (Math.hypot(x - sx, y - sy) > 6) drag = true;
      if (!drag) return;
      if (briefing()) {
        const frame = v.briefFrame!;
        if (rotate) v.transform(frame.cx, frame.cy, 1, (x - p[0]) * 0.009);
        else v.transform(x, y, 1, 0, x - p[0], y - p[1]);
      } else if ((touch && !this.box) || (e.buttons === 4 && !rotate))
        v.transform(x, y, 1, 0, x - p[0], y - p[1]);
      else if (e.buttons === 4)
        v.transform(v.hud.width / 2, v.hud.height / 2, 1, (x - p[0]) * 0.009);
      else if (e.buttons === 1) v.area = [sx, sy, x - sx, y - sy];
    };
    el.onpointercancel = () => {
      this.stop();
      v.area = undefined;
    };
    el.onpointerup = (e) => {
      if (!points.delete(e.pointerId) || !active() || pinch) return;
      const x = e.offsetX,
        y = e.offsetY,
        u = v.hit(x, y);
      if (v.area) {
        v.selected = new Set(
          v.game.team(0).filter((t) => {
            const [a, b] = v.project(t, v.unitHeight(t));
            return (a - x) * (a - sx) <= 0 && (b - y) * (b - sy) <= 0;
          }),
        );
        v.area = undefined;
        this.box = false;
      } else if (!drag && e.button !== 1) {
        if (e.button === 2 || (e.pointerType !== "mouse" && (!u || u.side))) {
          const group = [...v.selected];
          if (u?.side) v.game.order(group, u);
          else {
            const p = v.terrainPoint(x, y);
            if (p) v.game.move(group, p, e.shiftKey);
          }
        } else if (u && !u.side) {
          if (previous === u && performance.now() - last < 350)
            v.selected = new Set(
              v.game.team(0).filter((t) => {
                if (t.type !== u.type) return false;
                const [a, b] = v.project(t, v.unitHeight(t));
                return a >= 0 && a < v.hud.width && b >= 0 && b < v.hud.height;
              }),
            );
          else if (e.shiftKey) v.selected.add(u);
          else v.selected = new Set([u]);
          last = performance.now();
          previous = u;
        } else v.selected.clear();
      }
      change();
    };
    window.addEventListener("keydown", (e) => {
      if (!active()) return;
      if (e.code.startsWith("Arrow") || /^Key[WASD]$/.test(e.code)) {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        this.keys.add(e.code);
        return;
      }
      if (
        e.code === "KeyH" &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.isComposing
      ) {
        if (e.repeat) return;
        v.game.stop(v.selected);
      }
      if (e.code === "Home" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        v.angle = 0;
        v.focus({ x: v.game.world.width / 2, z: v.game.world.depth / 2 });
        v.fit();
      }
      if (e.code === "Escape") v.selected.clear();
      if (/^[123]$/.test(e.key)) {
        e.preventDefault();
        const i = +e.key - 1;
        if (e.ctrlKey) this.groups[i] = [...v.selected];
        else v.selected = new Set(this.groups[i].filter((t) => t.hp));
      }
      change();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.stop();
      v.area = undefined;
    });
  }
  bindMinimap(map: HTMLCanvasElement, v: View, active: () => boolean) {
    const focus = (e: PointerEvent) => {
      if (!active() || this.mapPointer !== e.pointerId) return;
      const r = map.getBoundingClientRect();
      v.focus({
        x: clamp(
          ((e.clientX - r.left - map.clientLeft) * v.game.world.width) /
            map.clientWidth,
          0,
          v.game.world.width - 1,
        ),
        z: clamp(
          ((e.clientY - r.top - map.clientTop) * v.game.world.depth) /
            map.clientHeight,
          0,
          v.game.world.depth - 1,
        ),
      });
    };
    map.onpointerdown = (e) => {
      if (
        !active() ||
        e.button !== 0 ||
        this.mapPointer !== undefined ||
        this.points.size
      )
        return;
      this.mapPointer = e.pointerId;
      map.setPointerCapture(e.pointerId);
      focus(e);
    };
    map.onpointermove = focus;
    map.onpointerup =
      map.onpointercancel =
      map.onlostpointercapture =
        (e) => {
          if (this.mapPointer === e.pointerId) this.mapPointer = undefined;
        };
  }
  pan(v: View, dt: number) {
    if (this.points.size || this.mapPointer !== undefined) return;
    const held = (letter: string, arrow: string) =>
      Number(this.keys.has("Key" + letter) || this.keys.has("Arrow" + arrow));
    let dx = held("A", "Left") - held("D", "Right");
    let dy = held("W", "Up") - held("S", "Down");
    const delta = Math.min(0.08, dt);
    if (!this.keys.size && prefs.edgeScroll && (this.edgeX || this.edgeY)) {
      this.edgeTime += delta;
      const ramp = Math.min(1, this.edgeTime / 0.12);
      dx = this.edgeX * ramp;
      dy = this.edgeY * ramp;
    }
    if (!dx && !dy) return;
    const pixels =
      (delta * v.hud.width * 0.55 * prefs.scrollSpeed) /
      100 /
      Math.max(1, Math.hypot(dx, dy));
    v.transform(0, 0, 1, 0, dx * pixels, dy * pixels);
  }
}
