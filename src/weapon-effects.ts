import { shotHeight, type Game, type Shot } from "./game.ts";
import { cell, clamp, weapons, type Point } from "./world.ts";

type Context = CanvasRenderingContext2D;
type Project = (p: Point, height: number) => number[];
type Profile = {
  color: string;
  count: number;
  width: number;
  tail: number;
  flash: number;
};

// The width and length are visual cues, not the projectile's collision radius.
// Multiple streaks depict one burst. Only the leading round is simulated.
export const profiles: Record<string, Profile> = {
  rifle: { color: "#ffb441", count: 2, width: 1.2, tail: 9, flash: 5 },
  lightMG: { color: "#ff922a", count: 4, width: 1.5, tail: 12, flash: 6 },
  heavyMG: { color: "#ff701f", count: 3, width: 2, tail: 14, flash: 8 },
  autocannon: { color: "#ff6229", count: 2, width: 2.6, tail: 18, flash: 10 },
  airCannon: { color: "#ffae52", count: 3, width: 1.9, tail: 14, flash: 7 },
  navalAA: { color: "#ffba57", count: 4, width: 1.7, tail: 14, flash: 7 },
  flak: { color: "#ff793e", count: 5, width: 1.9, tail: 12, flash: 9 },
  tank: { color: "#ff831b", count: 1, width: 3.5, tail: 39, flash: 18 },
  naval: { color: "#ffb839", count: 1, width: 3.1, tail: 30, flash: 15 },
  mortar: { color: "#ffb039", count: 1, width: 3.2, tail: 12, flash: 12 },
  missile: { color: "#ff641c", count: 1, width: 3.6, tail: 18, flash: 10 },
  interceptor: { color: "#91daff", count: 1, width: 3, tail: 23, flash: 9 },
};

function glow(
  c: Context,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
  core = color,
) {
  if (alpha <= 0 || radius < 0.1) return;
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, core);
  g.addColorStop(0.36, color);
  g.addColorStop(1, color + "00");
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export const burstInterval = (type: string) => (type === "rifle" ? 0.075 : 0.046);

// Local +X points along the projected velocity. A dim rim keeps the core
// visible against snow, roads and the illuminated side of a hill.
function streak(c: Context, length: number, width: number, color: string) {
  if (length < 0.5) return;
  const g = c.createLinearGradient(-length, 0, 0, 0);
  g.addColorStop(0, color + "00");
  g.addColorStop(0.6, color);
  g.addColorStop(1, "#fffce0");
  c.globalAlpha = 0.45;
  c.strokeStyle = "#51200f";
  c.lineWidth = width + 1.3;
  c.beginPath();
  c.moveTo(-length * 0.7, 0);
  c.lineTo(0, 0);
  c.stroke();
  c.globalAlpha = 1;
  c.strokeStyle = g;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(-length, 0);
  c.lineTo(0, 0);
  c.stroke();
  glow(c, 0, 0, width * 2.4, color, 0.65, "#fffad2");
}

function muzzle(c: Context, age: number, size: number, color: string) {
  const f = 1 - age / 0.105;
  if (f <= 0) return;
  c.save();
  c.scale(size * (0.6 + 0.4 * f), size * (0.6 + 0.4 * f));
  glow(c, 0.35, 0, 1.45, color, f * 0.9, "#fffde2");
  c.globalAlpha = f;
  c.fillStyle = "#fff9bd";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(-0.18, -0.65);
  c.lineTo(0.46, -0.17);
  c.lineTo(1.94, 0);
  c.lineTo(0.46, 0.17);
  c.lineTo(-0.18, 0.65);
  c.fill();
  c.restore();
}

// A shared soft sprite avoids building dozens of radial gradients per trail.
let smoke: HTMLCanvasElement | undefined;
function smokeTrail(
  c: Context,
  s: Shot,
  at: (age: number) => number[],
  age: number,
  now: number,
  zoom: number,
) {
  const lifetime = s.arc ? 0.38 : 0.53;
  const start = Math.max(0, now - lifetime);
  if (start >= age) return;
  if (!smoke) {
    smoke = document.createElement("canvas");
    smoke.width = smoke.height = 48;
    const ctx = smoke.getContext("2d")!;
    glow(ctx, 24, 25, 22, "#504942", 0.65);
    glow(ctx, 24, 19, 19, "#e1ded2", 0.87, "#fffbed");
  }
  const seed = s.from.id * 7 + s.weapon;
  const step = s.arc ? 0.018 : 0.009;
  const first = at(start),
    last = at(age);
  const gradient = c.createLinearGradient(first[0], first[1], last[0], last[1]);
  gradient.addColorStop(0, "#c9c6b600");
  gradient.addColorStop(1, "#fff8e6");
  c.beginPath();
  for (let i = Math.ceil(start / step); i * step < age; i++) {
    const t = i * step,
      f = (now - t) / lifetime;
    const [x, y] = at(t);
    const r =
      zoom *
      (s.arc ? 2.5 + 3 * f : 5 + 11 * f) *
      (1 + 0.22 * Math.sin(i * 3.7 + seed));
    const a = x + r * f * 0.7 * Math.sin(i * 1.7 + seed),
      b = y - f * r * (0.65 + 0.5 * Math.cos(i * 2.3));
    c.lineTo(a, b);
    c.globalAlpha = (s.arc ? 0.32 : 0.58) * (1 - f);
    c.drawImage(smoke, a - r, b - r, r * 2, r * 2);
  }
  c.lineTo(last[0], last[1]);
  c.strokeStyle = gradient;
  c.lineWidth = (s.arc ? 1.25 : 2.9) * zoom;
  c.globalAlpha = (s.arc ? 0.55 : 0.76) * (1 - (now - age) / lifetime);
  c.stroke();
}

// Sample fixed instants along the flight, so smoke stays behind the rocket
// as the camera pans, and pause freezes both drift and dispersion.
function flight(
  c: Context,
  s: Shot,
  zoom: number,
  project: Project,
  after?: number,
) {
  if (s.contact || (s.from.side && !s.from.seen)) return;
  const type = weapons[s.weapon].effect;
  const p = profiles[type];
  const age = s.duration - s.left;
  const now = age + (after ?? 0);
  const at = (t: number) =>
    project(
      {
        x: s.x - (age - t) * s.dx,
        z: s.z - (age - t) * s.dz,
      },
      shotHeight(s, t),
    );
  const [ox, oy] = at(0);
  const [x, y] = at(age);
  const angle = (t: number) => {
    const a = at(t - 0.005),
      b = at(t + 0.005);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const heavy = type === "tank" || type === "naval";
  const gap = burstInterval(type);
  const size = p.flash * zoom;
  const w = p.width * Math.sqrt(zoom);
  if (now < 0.11 + gap * (p.count - 1) || (heavy && now < 0.42)) {
    c.save();
    c.translate(ox, oy);
    c.rotate(angle(0));
    const barrel = Math.min(
      s.duration * 0.35,
      (heavy ? 5 : 1.6) / Math.max(1, Math.hypot(s.dx, s.dz)),
    );
    const [mx, my] = at(barrel);
    c.translate(Math.hypot(mx - ox, my - oy), 0);
    if (heavy) {
      for (let i = -1; i <= 1; i++)
        glow(
          c,
          size * now,
          i * size * now * 2,
          size * (0.48 + now * 1.6),
          "#b3a18a",
          Math.max(0, 0.42 - now),
        );
    }
    muzzle(
      c,
      now - Math.min(Math.floor(now / gap), p.count - 1) * gap,
      size,
      p.color,
    );
    c.restore();
  }
  if (s.missile || s.arc) {
    smokeTrail(c, s, at, age, now, zoom);
    if (after !== undefined) return;
    c.save();
    c.translate(x, y);
    c.rotate(angle(age));
    const len = w * (s.arc ? 2.5 : 4.6);
    c.translate(-len * 0.5, 0);
    streak(c, p.tail * zoom, w, p.color);
    c.globalAlpha = 1;
    c.fillStyle = "#25262a";
    c.beginPath();
    c.moveTo(0, -w);
    c.lineTo(len * 0.26, -w * 0.6);
    c.lineTo(len * 0.8, -w * 0.6);
    c.lineTo(len, 0);
    c.lineTo(len * 0.8, w * 0.6);
    c.lineTo(len * 0.26, w * 0.6);
    c.lineTo(0, w);
    c.fill();
    c.fillStyle = s.arc ? "#b19b63" : "#ece9de";
    c.fillRect(w * 0.24, -w * 0.34, len * 0.68, w * 0.65);
    c.fillStyle = s.arc ? "#ffb030" : "#ec5127";
    c.fillRect(len * 0.72, -w * 0.38, w * 0.45, w * 0.76);
    c.restore();
    return;
  }
  const length = Math.hypot(x - ox, y - oy);
  if (age <= 0 || !length) return;
  c.save();
  c.translate(ox, oy);
  c.rotate(Math.atan2(y - oy, x - ox));
  for (let i = after === undefined ? 0 : 1; i < p.count; i++) {
    const t = now - i * gap;
    if (t <= 0 || (t >= age && i > 0)) continue;
    const d = (length * t) / age;
    c.save();
    c.translate(d, i ? Math.sin(i * 4 + s.from.id) * zoom * 1.2 : 0);
    streak(c, Math.min(d, p.tail * zoom), w, p.color);
    c.restore();
  }
  c.restore();
}

function impact(
  c: Context,
  e: Game["effects"][number],
  zoom: number,
  water: boolean,
) {
  const p = profiles[weapons[e.shot.weapon].effect];
  const t = 1 - e.life / e.duration,
    fade = 1 - t;
  const size = p.flash * zoom * (e.shot.arc || e.shot.missile ? 1.8 : 1);
  const r = size * (1 - Math.exp(-6 * t));
  const age = e.duration - e.life;
  // Each trailing tracer gives a short spark at the same impact point.
  for (let i = 1; i < p.count; i++) {
    const lag = age - i * burstInterval(weapons[e.shot.weapon].effect);
    if (lag >= 0 && lag < 0.06)
      glow(
        c,
        Math.sin(i * 5) * zoom * 2,
        -i * 0.5,
        size,
        water ? "#dbfdff" : p.color,
        1 - lag / 0.06,
        "#fffdee",
      );
  }
  const dust = water ? "#b9e4ef" : e.hit ? "#54493f" : "#ba9565";
  if (!e.hit || size > 10) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4;
      glow(
        c,
        r * Math.cos(a) * 0.72,
        r * (Math.sin(a) * 0.35 - t),
        size * (0.28 + 0.52 * t),
        dust,
        0.55 * fade,
      );
    }
  }
  glow(
    c,
    0,
    0,
    size * (0.8 + t),
    water ? "#b6e2fb" : p.color,
    Math.max(0, 1 - 3 * t),
    "#fffce6",
  );
  c.globalAlpha = fade;
  c.lineWidth = zoom * 1.15;
  for (let i = 0; i < (size > 10 ? 13 : 7); i++) {
    const a = i * 2.4 + e.x;
    const speed = 0.65 + 0.42 * Math.sin(i * 17);
    const dx = Math.cos(a) * speed,
      dy = (water ? -Math.abs(Math.sin(a)) * 2 : Math.sin(a) - 0.35) * speed;
    c.strokeStyle = water
      ? "#eeffff"
      : !e.hit
        ? "#cba77c"
        : i % 2
          ? "#ff983a"
          : "#fff9bc";
    c.beginPath();
    c.moveTo(dx * r, dy * r + size * t * t);
    c.lineTo(dx * r * 1.48, dy * r * 1.48 + size * t * t);
    c.stroke();
  }
}

export function drawWeaponEffects(
  c: Context,
  game: Game,
  scale: number,
  project: Project,
) {
  const zoom = clamp(Math.sqrt(scale / 2.6), 0.76, 1.95);
  c.save();
  c.lineCap = "round";
  for (const s of game.shots) flight(c, s, zoom, project);
  for (const e of game.effects) {
    flight(c, e.shot, zoom, project, e.duration - e.life);
    if (e.blastSize) continue;
    const [x, y] = project(e, e.y);
    const tile = game.world.tiles[cell(e)];
    c.save();
    c.translate(x, y);
    impact(c, e, zoom, !e.hit && !!tile?.water && !tile.bridge);
    c.restore();
  }
  c.restore();
}
