import { tr } from "./i18n.ts";
import { drawWeaponEffects } from "./weapon-effects";
import { point as gridPoint } from "./north";
import { showForecast } from "./forecast";
import type { Shot } from "./operation";
import { ambulances, medicalVan } from "./farmland";
import { rollingStock } from "./rail-yard";
import { breachTime, finalPush } from "./railway.ts";
import { footpathCurve } from "./roadbed";
import { sizeModel } from "./scale";
import { radius, captureSeconds } from "./missions.ts";
import { identity } from "./identity";
import { GroundVisibility, resolution, rangeOutline } from "./visibility.ts";
import { prefs } from "./profile";
import { vehicle, fieldModel } from "./fleet";
import * as T from "three";
import {
  clamp,
  center,
  dist,
  width,
  flying,
  weaponRange,
  step,
  type Point,
} from "./world.ts";
import {
  blastDuration,
  sightOf,
  jamRadius,
  deployed,
  maxRange,
  priorityMode,
  type Game,
  type Unit,
} from "./game.ts";
import { terrain, relief } from "./terrain";
const cyan = "#61fbe2",
  red = "#ff7764";
const symbols = Object.fromEntries(
  Object.entries(identity).map(([mode, id]) => [mode, new Path2D(id.path)]),
);
type Rect = { x: number; y: number; w: number; h: number };
function intersects(a: Rect, b: Rect) {
  return (
    Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 &&
    Math.abs(a.y - b.y) * 2 < a.h + b.h + 2
  );
}
// Gold is reserved for the escort objective. Squad trucks use faction colours.
function truck(band = 0xe5ac48, cover = 0x80785e, detailed = false) {
  const body = new T.Group(),
    box = new T.BoxGeometry(),
    wheel = new T.CylinderGeometry(0.39, 0.39, 0.32, 12);
  const rubber = new T.MeshLambertMaterial({ color: 0x19242b }),
    paint = new T.MeshLambertMaterial({ color: 0x555a44 }),
    marking = new T.MeshLambertMaterial({ color: band }),
    canvas = new T.MeshLambertMaterial({ color: cover });
  function part(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    m: T.Material,
  ) {
    const o = new T.Mesh(box, m);
    o.scale.set(w, h, l);
    o.position.set(x, y, z);
    body.add(o);
  }
  part(0, 0.56, 0, 1.96, 0.42, 5, rubber);
  // Taut canvas over a shallow pitched frame. Narrow roof and cab bands
  // identify escorted vehicles and troop carriers from directly above.
  const profile = new T.Shape();
  profile.moveTo(-1, 0);
  profile.lineTo(-1, 1.12);
  profile.lineTo(-0.78, 1.35);
  profile.lineTo(0, 1.43);
  profile.lineTo(0.78, 1.35);
  profile.lineTo(1, 1.12);
  profile.lineTo(1, 0);
  profile.closePath();
  const hood = new T.ExtrudeGeometry(profile, {
    bevelEnabled: false,
    depth: 1,
  }).translate(0, 0, -0.5);
  const tarp = new T.Mesh(hood, canvas);
  tarp.position.set(0, 0.55, -0.87);
  tarp.scale.z = 3.32;
  body.add(tarp);
  for (const z of [-2.34, -0.86, 0.6]) {
    const middle = z === -0.86;
    const tie = new T.Mesh(hood, middle ? marking : paint);
    tie.scale.set(1.016, 1.01, middle ? 0.29 : 0.075);
    tie.position.set(0, 0.55, z);
    body.add(tie);
  }
  part(0, 1.12, 1.69, 2, 1.12, 1.55, paint);
  part(0, 1.44, 1.78, 2.04, 0.43, 1.46, rubber);
  part(0, 1.77, 1.65, 2.07, 0.18, 1.65, paint);
  part(0, 1.87, 1.65, 2, 0.025, 0.34, marking);
  for (const side of [-1, 1])
    for (const z of [-1.86, -0.82, 1.67]) {
      const o = new T.Mesh(wheel, rubber);
      o.rotation.z = Math.PI / 2;
      o.position.set(side, 0.4, z);
      body.add(o);
    }
  if (detailed) {
    const metal = new T.MeshLambertMaterial({ color: 0x5b6261 });
    const glass = new T.MeshPhongMaterial({
      color: 0x294855,
      specular: 0x99c2db,
      shininess: 16,
    });
    const lamp = new T.MeshBasicMaterial({ color: 0xffedbd });
    const tail = new T.MeshBasicMaterial({ color: 0xa63320 });
    const hub = new T.CylinderGeometry(0.21, 0.21, 0.035, 14);
    part(0, 1.25, -2.54, 1.74, 0.79, 0.035, rubber);
    part(0, 1.32, -2.57, 1.65, 0.68, 0.035, canvas);
    for (let i = 0; i < 3; i++)
      part(0, 0.65 + i * 0.115, -2.57, 2, 0.1, 0.07, paint);
    // Split windscreen, radiator, headlamps and a canvas tilt over the cargo bed.
    part(0, 0.55, 2.49, 2.06, 0.2, 0.15, metal);
    part(0, 0.95, 2.49, 1.08, 0.45, 0.06, rubber);
    for (let j = 0; j < 4; j++)
      part(0, 0.8 + 0.095 * j, 2.53, 1.04, 0.034, 0.04, metal);
    part(0, 1.46, 2.52, 2.04, 0.54, 0.065, paint);
    part(0, 1.79, 2.52, 2.16, 0.085, 0.21, paint);
    for (const side of [-1, 1]) {
      part(side * 0.83, 0.55, -2.56, 0.21, 0.095, 0.07, tail);
      part(side * 0.48, 1.46, 2.56, 0.87, 0.42, 0.04, glass);
      part(side * 0.48, 1.31, 2.59, 0.56, 0.025, 0.02, rubber);
      part(side * 0.78, 0.91, 2.49, 0.37, 0.27, 0.09, rubber);
      part(side * 0.78, 0.92, 2.55, 0.28, 0.16, 0.04, lamp);
      part(side * 1.026, 1.44, 1.7, 0.035, 0.53, 1.58, paint);
      part(side * 1.052, 1.46, 1.69, 0.032, 0.41, 1.1, glass);
      part(side * 1.015, 1, 1.69, 0.04, 0.38, 1.12, paint);
      part(side * 1.04, 1.08, 1.28, 0.045, 0.04, 0.2, rubber);
      part(side * 1.12, 1.49, 2.15, 0.25, 0.04, 0.045, metal);
      part(side * 1.24, 1.5, 2.15, 0.09, 0.32, 0.18, rubber);
      part(side * 0.91, 0.67, -0.88, 0.24, 0.45, 3.52, metal);
      for (let i = 0; i < 7; i++)
        part(side * 1.01, 0.86, -2.38 + i * 0.51, 0.06, 0.47, 0.06, metal);
      for (const z of [-1.86, -0.82, 1.67]) {
        const rim = new T.Mesh(hub, metal);
        rim.rotation.z = Math.PI / 2;
        rim.position.set(side * 1.17, 0.4, z);
        body.add(rim);
        part(side * 0.99, 0.85, z, 0.43, 0.09, 1, rubber);
      }
      for (const z of [-2.33, -0.86, 0.6])
        part(side * 1.02, 1.42, z, 0.03, 1.14, 0.046, metal);
    }
  }
  return body;
}
const cargo = truck(),
  closeCargo = truck(undefined, undefined, true),
  van = medicalVan();
const carriers = [truck(0x43ceb2, 0x66674d), truck(0xeb6248, 0x79634c)];
function model(u: Unit) {
  const body = u.ambulance
    ? van.clone()
    : u.type === -1
      ? closeCargo.clone()
      : vehicle(u.d.model, u.side);
  const obj = new T.Group();
  const [w, , l] = u.d.dimensions;
  const key = u.ambulance ? "ambulance" : u.type === -1 ? "cargo" : u.d.model;
  sizeModel(body, key, u.d.dimensions);
  obj.add(body);
  const shade = new T.Mesh(new T.PlaneGeometry(w * 1.65, l * 1.3), contact);
  shade.rotation.x = -Math.PI / 2;
  shade.name = "Contact";
  obj.add(shade);
  const distant = u.ambulance
    ? van.clone()
    : u.type === -1
      ? cargo.clone()
      : fieldModel(u.d.model, u.side);
  sizeModel(distant, "LOD_" + key, u.d.dimensions);
  obj.add(distant);
  if (u.d.mode === "foot") {
    const carrier = carriers[u.side].clone();
    sizeModel(carrier, "carrier", [2.32, 2.56, 5.65]);
    obj.add(carrier);
  }
  return obj;
}
function footprint() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 8, 32, 32, 32);
  g.addColorStop(0, "#000c");
  g.addColorStop(1, "#0000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  });
}
const contact = footprint();
export class View {
  renderer = new T.WebGLRenderer({ antialias: false, alpha: true });
  overview!: HTMLCanvasElement;
  private topo = { value: 0 };
  private summits: Point[] = [];
  private outlines = new WeakMap<
    Unit,
    Map<number, { key: string; points: Point[] }>
  >();
  get elevation() {
    return !!this.topo.value;
  }
  toggleElevation() {
    this.topo.value = 1 - this.topo.value;
    this.overview = relief(this.game.world, this.elevation);
    this.cachedTerrain = undefined;
    this.dirty = true;
  }
  // A single height correction can land on the wrong side of a steep slope.
  // Follow the ray from above, refining its first crossing of the heightfield.
  terrainPoint(x: number, y: number) {
    const w = this.game.world;
    const base = this.ground(x, y);
    const dx = Math.sin(this.angle) / Math.tan(this.pitch),
      dz = Math.cos(this.angle) / Math.tan(this.pitch);
    const at = (h: number) => ({ x: base.x + dx * h, z: base.z + dz * h });
    for (let h = 240; h >= 0; h -= 2) {
      const p = at(h);
      if (
        p.x < 0 ||
        p.z < 0 ||
        p.x >= w.width ||
        p.z >= w.depth ||
        w.height(p) < h
      )
        continue;
      let a = h,
        b = h + 2;
      for (let k = 0; k < 8; k++) {
        const m = (a + b) / 2;
        if (w.height(at(m)) >= m) a = m;
        else b = m;
      }
      return at(a);
    }
  }
  centreHeight() {
    const p = this.terrainPoint(this.hud.width / 2, this.hud.height / 2);
    if (p) return Math.round(this.game.world.height(p));
  }
  backdrop = document.createElement("canvas");
  landscape!: T.Group;
  private medical?: ReturnType<typeof ambulances>;
  private train?: ReturnType<typeof rollingStock>;
  private motionDetail!: ReturnType<typeof terrain>["motionDetail"];
  private posts: ReturnType<typeof terrain>["posts"] = [];
  private owners = "";
  private visibility = new GroundVisibility();
  private coverage = new GroundVisibility();
  private fog!: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private mask = document.createElement("canvas");
  private maskPixels = new ImageData(resolution, resolution);
  private updateVisibility() {
    if (this.preview) return;
    const sightChanged = this.visibility.update(this.game, undefined, false, 2);
    const coverageChanged = this.coverage.update(
      this.game,
      this.range !== "off" ? [...this.selected] : [],
      this.range === "sight",
      2,
    );
    if (!sightChanged && !coverageChanged) return;
    const pixels = this.maskPixels.data;
    for (let i = 0; i < this.visibility.shade.length; i++) {
      // Only tint exposed ground, preserving the fog over unscouted terrain.
      if (!this.visibility.shade[i] && !this.coverage.shade[i]) {
        const sight = this.range === "sight";
        pixels[i * 4] = sight ? 60 : 255;
        pixels[i * 4 + 1] = sight ? 233 : 165;
        pixels[i * 4 + 2] = sight ? 227 : 44;
        pixels[i * 4 + 3] = sight ? 113 : 158;
        continue;
      }
      pixels[i * 4] = 6;
      pixels[i * 4 + 1] = 18;
      pixels[i * 4 + 2] = 35;
      pixels[i * 4 + 3] = this.visibility.shade[i];
    }
    this.mask.getContext("2d")!.putImageData(this.maskPixels, 0, 0);
    this.fog.material.map!.needsUpdate = true;
    this.previousFrame = "";
  }
  previousFrame = "";
  dirty = true;
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  hud = document.querySelector<HTMLCanvasElement>("canvas#overlay")!;
  ctx = this.hud.getContext("2d")!;
  x = 512;
  z = 512;
  angle = 0;
  span = 1400;
  pitch = 0.87;
  game!: Game;
  models = new Map<Unit, T.Group>();
  selected = new Set<Unit>();
  range: "attack" | "sight" | "off" = "attack";
  area?: number[];
  preview = true;
  deploying = false;
  forecast: Point[][] = [];
  // The briefing panel occupies part of the canvas. Use the exposed map
  // centre for camera bounds and rotation, even in portrait orientation.
  briefFrame?: { cx: number; cy: number; fit: number };
  constructor() {
    this.mask.width = this.mask.height = resolution;
    document
      .querySelector("#scene")!
      .append(this.backdrop, this.renderer.domElement);
    this.backdrop.style.background = `linear-gradient(#70aab414 1px,transparent 1px) center/48px 48px,
      linear-gradient(90deg,#70aab414 1px,transparent 1px) center/48px 48px,
      radial-gradient(ellipse at center,#24434a,#091922 85%)`;
    this.renderer.setClearColor(0x10242b, 0);
  }
  place(g: Game, empty = false) {
    this.previousFrame = "";
    this.badges.clear();
    this.tracks.clear();
    this.clearModels();
    this.guides = g.world.footpaths.map(footpathCurve);
    const rescue = g.mission.rescue;
    if (rescue) {
      const points = (line: number[][]) =>
        line.map(([x, z]) => ({ x: (x + 0.5) * step, z: (z + 0.5) * step }));
      // The gravel spur joins the switchback where the forest path crosses it.
      const access = points(g.world.trails[1]);
      const paved = points(g.world.paved);
      const crossing = access.findIndex((p) =>
        paved.some((q) => p.x === q.x && p.z === q.z),
      );
      const turn = paved.findIndex(
        (p) => p.x === access[crossing]?.x && p.z === access[crossing]?.z,
      );
      this.street = [
        ...access.slice(0, Math.max(0, crossing)),
        ...paved.slice(Math.max(0, turn)).filter((p) => p.z <= rescue.home.z),
      ];
      this.bypass = [
        ...access,
        ...this.guides.flat(),
        ...points(g.world.trails[2]),
      ];
    }
    if (g.mission.estuary) {
      const west = center(32 * 64 + 25);
      const route = (via: Point) => [
        west,
        ...(g.world.path(west, via, "wheel", 3) ?? []),
        ...(g.world.path(via, g.mission.zones[1], "wheel", 3) ?? []),
      ];
      this.street = route(g.mission.estuary.inland);
      this.bypass = route(g.mission.estuary.coast);
    }
    this.game = g;
    this.visibility = new GroundVisibility(g.world);
    this.coverage = new GroundVisibility(g.world);
    if (
      this.mask.width !== this.visibility.columns ||
      this.mask.height !== this.visibility.rows
    ) {
      this.mask.width = this.visibility.columns;
      this.mask.height = this.visibility.rows;
      this.maskPixels = new ImageData(this.mask.width, this.mask.height);
    }
    this.selected.clear();
    this.area = undefined;
    if (empty) return;
    for (const u of g.all) {
      const a = model(u);
      this.scene.add(a);
      this.models.set(u, a);
    }
  }
  clearModels() {
    for (const obj of this.models.values()) {
      this.scene.remove(obj);
      (obj.children[1] as T.Mesh).geometry.dispose();
    }
    this.models.clear();
  }
  load(g: Game) {
    this.cachedTerrain = undefined;
    this.clearModels();
    // The overlay shares the terrain geometry, which the landscape disposes.
    if (this.fog) {
      this.scene.remove(this.fog);
      this.fog.material.map?.dispose();
      this.fog.material.dispose();
    }
    this.scene.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
      else if (o instanceof T.Mesh) {
        o.material.userData.mask?.dispose();
        o.material.userData.routes?.dispose();
        o.material.map?.dispose();
        o.material.dispose();
        o.geometry.dispose();
      }
    });
    this.scene.clear();
    this.models.clear();
    this.game = g;
    this.pitch = g.mission.rescue ? 0.65 : 0.87;
    this.selected.clear();
    this.area = undefined;
    const dusk = !!g.mission.broadcast;
    const sun = dusk
      ? new T.DirectionalLight(0xc4daff, 1.38)
      : new T.DirectionalLight(0xfff3d5, 2.35);
    if (g.mission.rescue) sun.position.set(-7, 7, -3);
    else if (dusk) sun.position.set(-6, 5, 2);
    else sun.position.set(-4, 8, 3);
    const { group, ground, posts, topo, motionDetail } = terrain(g);
    this.motionDetail = motionDetail;
    this.topo = topo;
    // Use traversable high points. Roads may cut below a hill's design centre.
    const w = g.world;
    this.summits = [];
    for (const [i, j] of w.map.hills) {
      let best = 0;
      let peak: Point | undefined;
      for (const k of w.mainRegion("foot")) {
        const tile = w.tiles[k];
        if (Math.hypot(tile.x - i, tile.z - j) > 3) continue;
        const pos = { x: (tile.x + 0.5) * step, z: (tile.z + 0.5) * step };
        const h = w.height(pos);
        if (h > best) {
          best = h;
          peak = pos;
        }
      }
      if (peak && best >= 10) this.summits.push(peak);
    }
    this.posts = posts;
    if (dusk) {
      const floodlight = new T.PointLight(0xffbb63, 2400, 76);
      floodlight.position.set(3, 14, -6);
      posts[2]!.base.add(floodlight);
    }
    this.owners = "";
    this.landscape = group;
    this.overview = relief(g.world);
    const mask = new T.CanvasTexture(this.mask);
    mask.colorSpace = T.SRGBColorSpace;
    mask.generateMipmaps = false;
    mask.minFilter = T.LinearFilter;
    this.fog = new T.Mesh(
      ground.geometry,
      new T.MeshBasicMaterial({
        map: mask,
        transparent: true,
        opacity: 0.31,
        depthWrite: false,
      }),
    );
    this.fog.rotation.copy(ground.rotation);
    this.fog.position.copy(ground.position);
    this.fog.renderOrder = -1;
    this.scene.add(
      dusk
        ? new T.HemisphereLight(0xacc6ff, 0x857790, 1.05)
        : new T.HemisphereLight(0xe4fbff, 0x97adbd, 1.72),
      sun,
      this.landscape,
      this.fog,
    );
    this.medical = g.mission.crossroads ? ambulances(w) : undefined;
    if (this.medical) this.scene.add(this.medical.group);
    this.train = g.mission.railway ? rollingStock(w) : undefined;
    if (this.train) this.scene.add(this.train.group);
    this.place(g);
    this.angle = 0;
    this.x = w.width / 2;
    this.z = w.depth / 2;
    this.fit();
  }
  // A separate perspective camera visits the actual mission sites. No combat
  // ticks, player camera changes or enemy models during the radio exchange.
  private lens = new T.PerspectiveCamera(39, 1, 0.5, 1800);
  storyFrame(shot: Shot, progress: number) {
    const g = this.game,
      { width: w, height: h } = this.hud;
    const [cx, cz, above, range, yaw, pitch] = shot.camera;
    const truck = shot.subject === "truck" ? g.mission.transport : undefined;
    const { x, z } = truck ?? { x: cx, z: cz };
    const camera = this.lens,
      portrait = w < h;
    const t = 1 - (1 - progress) ** 2;
    const a = yaw + 0.19 * (t - 0.5);
    const d = range * (1.08 - 0.13 * t) * Math.max(1, (0.74 * h) / w);
    const y = g.world.surface({ x, z }) + above;
    camera.position.set(
      x + d * Math.sin(a) * Math.cos(pitch),
      y + d * Math.sin(pitch),
      z + d * Math.cos(a) * Math.cos(pitch),
    );
    camera.lookAt(x, y, z);
    camera.setViewOffset(w, h, portrait ? 0 : -0.165 * w, 0.05 * h, w, h);
    this.landscape.visible = true;
    this.fog.visible = false;
    if (this.train && g.mission.railway) {
      this.train.group.visible = true;
      this.train.update(g.mission.railway, 0);
    }
    if (this.medical && g.mission.crossroads) {
      this.medical.group.visible = true;
      this.medical.update(g.mission.crossroads, 0, false);
    }
    for (const [u, obj] of this.models) {
      obj.visible = u === g.mission.rescue?.car || u === truck;
      if (!obj.visible) continue;
      obj.position.set(u.x, g.world.surface(u) + 0.18, u.z);
      obj.rotation.y = u.yaw;
      obj.children[0].visible = true;
      obj.children[2].visible = false;
    }
    this.scene.fog = new T.Fog(
      g.mission.rescue ? 0x9ca9b4 : 0xaca999,
      d * 1.02,
      d * 3.3,
    );
    this.renderer.render(this.scene, camera);
    this.scene.fog = null;
    this.ctx.clearRect(0, 0, w, h);
    if (truck) {
      const flash =
        progress === 1
          ? 0.42
          : Math.max(
              0,
              1 -
                Math.min(Math.abs(progress - 0.08), Math.abs(progress - 0.18)) *
                  21,
            );
      for (const dx of [-0.8, 0.8]) {
        const lamp = new T.Vector3(x + dx, y - 0.12, z - 3.3).project(camera);
        const px = ((lamp.x + 1) * w) / 2,
          py = ((1 - lamp.y) * h) / 2,
          r = (h / d) * 0.56;
        const light = this.ctx.createRadialGradient(px, py, 0, px, py, r);
        light.addColorStop(0, "#fffef4");
        light.addColorStop(0.22, "#ffe6a8aa");
        light.addColorStop(1, "#ffd89000");
        this.ctx.save();
        this.ctx.globalAlpha = flash;
        this.ctx.fillStyle = light;
        this.ctx.fillRect(px - r, py - r, r * 2, r * 2);
        this.ctx.restore();
      }
    }
    // Smoke starts at the stranded car's engine, in the same place as in battle.
    const car = g.mission.rescue?.car;
    if (car && Math.hypot(x - car.x, z - car.z) < 10) {
      const source = new T.Vector3(
        car.x - 1.45,
        g.world.surface(car) + 1.5,
        car.z - 1,
      ).project(camera);
      const unit = h / (2 * d * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
      this.smoke(
        ((source.x + 1) * w) / 2,
        ((1 - source.y) * h) / 2,
        unit * 0.1,
        progress * 7.6,
      );
    }
    this.cachedTerrain = undefined;
    this.previousFrame = "";
  }
  fit() {
    this.span = Math.max(
      this.game.world.width + 36,
      (((this.game.world.depth + 36) * this.hud.width) / this.hud.height) *
        Math.sin(this.pitch),
    );
    this.update();
  }
  // Use the displayed playfield as the single coordinate system. Mobile
  // browsers can report the scrollable document size as window.innerWidth.
  resizeViewport() {
    const w = this.hud.clientWidth,
      h = this.hud.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, prefs.resolution);
    if (
      this.hud.width === w &&
      this.hud.height === h &&
      this.renderer.getPixelRatio() === ratio
    )
      return;
    this.hud.width = w;
    this.hud.height = h;
    this.renderer.setDrawingBufferSize(w, h, ratio);
    this.cachedTerrain = undefined;
    this.backdrop.style.transform = "";
    this.previousFrame = "";
    this.badges.clear();
    this.dirty = true;
  }
  update() {
    this.dirty = true;
    const { width: w, height: h } = this.hud,
      c = this.camera;
    const a = this.span / 2;
    Object.assign(c, {
      left: -a,
      right: a,
      top: (a * h) / w,
      bottom: (-a * h) / w,
    });
    c.position.set(
      this.x + 1500 * Math.sin(this.angle),
      1500 * Math.tan(this.pitch),
      this.z + 1500 * Math.cos(this.angle),
    );
    c.lookAt(this.x, 0, this.z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  project(p: Point, y = 0) {
    const v = new T.Vector3(p.x, y, p.z).project(this.camera);
    return [
      ((v.x + 1) * this.hud.width) / 2,
      ((1 - v.y) * this.hud.height) / 2,
    ];
  }
  ground(x: number, y: number, height = 0) {
    const a = this.angle,
      r = ((x - this.hud.width / 2) * this.span) / this.hud.width,
      f =
        ((y - this.hud.height / 2) * this.span) /
          this.hud.width /
          Math.sin(this.pitch) +
        height / Math.tan(this.pitch);
    return {
      x: this.x + r * Math.cos(a) + f * Math.sin(a),
      z: this.z + f * Math.cos(a) - r * Math.sin(a),
    };
  }
  transform(x: number, y: number, scale = 1, angle = 0, dx = 0, dy = 0) {
    const hover = !this.preview && scale !== 1 && this.hit(x - dx, y - dy);
    const point =
      !hover && (scale !== 1 || angle)
        ? this.terrainPoint(x - dx, y - dy)
        : undefined;
    const height = hover
      ? this.unitHeight(hover)
      : point
        ? this.game.world.height(point)
        : 0;
    if (!dx && !dy && scale === 1 && !angle) return;
    const before = this.ground(x - dx, y - dy, height);
    this.span = clamp(
      this.span * scale,
      Math.max(24, this.hud.width * 0.031),
      this.briefFrame
        ? this.briefFrame.fit * 1.5
        : Math.max(
            this.game.world.width * 1.2,
            (this.game.world.depth * this.hud.width) / this.hud.height,
            1700,
            (1600 * this.hud.height) / this.hud.width,
          ),
    );
    this.angle += angle;
    const after = this.ground(x, y, height);
    const centre = this.briefFrame
      ? this.ground(this.briefFrame.cx, this.briefFrame.cy)
      : this;
    const nextX =
      clamp(centre.x + before.x - after.x, 0, this.game.world.width - 1) +
      (this.x - centre.x);
    const nextZ =
      clamp(centre.z + before.z - after.z, 0, this.game.world.depth - 1) +
      (this.z - centre.z);
    if (scale === 1 && !angle && nextX === this.x && nextZ === this.z) return;
    this.x = nextX;
    this.z = nextZ;
    this.update();
  }
  focus(p: Point) {
    const elevation =
      ("y" in p && typeof p.y === "number" ? p.y : this.game.world.surface(p)) /
      Math.tan(this.pitch);
    this.x = p.x - elevation * Math.sin(this.angle);
    this.z = p.z - elevation * Math.cos(this.angle);
    this.update();
  }
  private badges = new Map<Unit, Rect>();
  // The simulation's eye height and hit radius are abstract. Keep labels,
  // selection and the start of the order line aligned with the actual mesh.
  unitHeight(u: Unit) {
    return flying(u.d.mode)
      ? u.y + u.d.dimensions[1] / 2
      : this.game.world.surface(u) + (u.mounted ? 1.3 : u.d.dimensions[1] / 2);
  }
  private mapRadius(u: Unit) {
    return (
      (u.mounted ? 5.65 : Math.max(u.d.dimensions[0], u.d.dimensions[2])) * 0.55
    );
  }
  hit(x: number, y: number) {
    for (const [unit, r] of this.badges) {
      if (
        !unit.support &&
        unit.hp > 0 &&
        (!unit.side || unit.seen) &&
        Math.abs(x - r.x) <= r.w / 2 &&
        Math.abs(y - r.y) <= r.h / 2
      )
        return unit;
    }
    return this.game.visible
      .filter((u) => !u.support)
      .map((u) => {
        const [a, b] = this.project(u, this.unitHeight(u));
        return { u, r: Math.hypot(x - a, y - b) };
      })
      .sort((a, b) => a.r - b.r)
      .find(
        (t) =>
          t.r <
          Math.max(24, (this.mapRadius(t.u) * this.hud.width) / this.span),
      )?.u;
  }
  private tracks = new Map<
    Unit,
    (Point & { time: number; yaw: number; y: number; paved: boolean })[]
  >();
  private drawTracks() {
    const g = this.game,
      c = this.ctx,
      scale = this.hud.width / this.span;
    if (this.preview) return;
    c.save();
    for (const u of g.all) {
      const mode = u.d.mode;
      if (flying(mode) || mode === "boat" || mode === "foot") continue;
      // Discard the whole trail on loss of contact, including during a pause.
      if (!u.hp || (u.side && !u.seen)) {
        this.tracks.delete(u);
        continue;
      }
      if (!this.tracks.has(u)) this.tracks.set(u, []);
      const marks = this.tracks.get(u)!;
      while (marks.length && g.elapsed - marks[0].time > 5) marks.shift();
      const prior = marks[marks.length - 1];
      if (
        u.v > 0.3 &&
        (!prior || Math.hypot(u.x - prior.x, u.z - prior.z) > 1.85)
      ) {
        const tile = g.world.tiles[g.world.cell(u)];
        marks.push({
          x: u.x,
          z: u.z,
          time: g.elapsed,
          y: g.world.surface(u) + 0.16,
          yaw: u.yaw,
          paved: !!tile.road,
        });
      }
      if (scale < 1.2 || !marks.length) continue;
      const [sx, sy] = this.project(u, this.unitHeight(u)),
        margin = scale * 180;
      if (
        sx < -margin ||
        sx > this.hud.width + margin ||
        sy < -margin ||
        sy > this.hud.height + margin
      )
        continue;
      c.lineWidth = scale * (mode === "wheel" ? 0.48 : 0.93);
      c.strokeStyle = g.world.map.winter ? "#456078" : "#322417";
      let prev: number[] | undefined;
      for (const p of marks) {
        const age = g.elapsed - p.time;
        if (Math.hypot(p.x - u.x, p.z - u.z) < u.d.size * 0.85) continue;
        const [x, y] = this.project(p, p.y);
        const angle = p.yaw - this.angle,
          half = u.d.dimensions[0] * 0.38 * scale,
          dx = Math.cos(angle) * half,
          dy = -Math.sin(angle) * half * Math.sin(this.pitch);
        if (prev && Math.hypot(x - prev[0], y - prev[1]) < scale * 7) {
          c.globalAlpha = (1 - age / 5) * (p.paved ? 0.14 : 0.34);
          c.beginPath();
          for (const side of [-1, 1]) {
            c.moveTo(prev[0] + side * prev[2], prev[1] + side * prev[3]);
            c.lineTo(x + side * dx, y + side * dy);
          }
          c.stroke();
        }
        prev = [x, y, dx, dy];
        if (age < 1.6 && !p.paved) {
          const r = scale * (2 + age * 4),
            a = x + age * scale * 1.8,
            b = y - age * scale * 2;
          const puff = c.createRadialGradient(a, b, 0, a, b, r);
          puff.addColorStop(0, g.world.map.winter ? "#f4fcff" : "#e7ce9f");
          puff.addColorStop(1, "transparent");
          c.globalAlpha = (1 - age / 1.6) * (g.world.map.estuary ? 0.16 : 0.4);
          c.fillStyle = puff;
          c.fillRect(a - r, b - r, r * 2, r * 2);
        }
      }
    }
    c.restore();
  }
  // Orthographic views with matching axes differ only in translation and
  // scale, even for elevated objects. Cache the actual rendered world span.
  private cachedTerrain?: Point & {
    key: string;
    span: number;
    scaleX: number;
    scaleY: number;
  };
  private refineAt = 0;
  get needsRedraw() {
    return (
      this.dirty || (this.refineAt > 0 && performance.now() >= this.refineAt)
    );
  }
  private refreshBackdrop() {
    const { width, height } = this.hud;
    const key = [
      this.angle,
      this.pitch,
      width,
      height,
      this.renderer.getPixelRatio(),
      this.preview,
    ].join("/");
    const cached = this.cachedTerrain;
    const moving =
      this.dirty &&
      (!this.preview || !!this.briefFrame) &&
      cached?.key === key &&
      Math.hypot(this.x - cached.x, this.z - cached.z) < this.span * 0.5 &&
      this.span > cached.span * 0.6 &&
      this.span < cached.span * 1.6;
    const frame = this.renderer.domElement;
    const distant = this.span / frame.width > 0.5;
    let scaleX = 1,
      scaleY = 1;
    if (moving) {
      const zoom = cached.span / this.span;
      const sx = cached.scaleX * zoom,
        sy = cached.scaleY * zoom;
      const [x, y] = this.project(cached);
      const dx = x - width / 2,
        dy = y - height / 2;
      // Leave one CSS pixel for subpixel rounding on each edge.
      if (
        Math.max(sx, sy) <= (distant ? 1.95 : 1.55) &&
        Math.abs(dx) + 1 <= (width * (sx - 1)) / 2 &&
        Math.abs(dy) + 1 <= (height * (sy - 1)) / 2
      ) {
        this.backdrop.style.transform = `translate(${dx}px,${dy}px) scale(${sx},${sy})`;
        this.refineAt = performance.now() + 160;
        return;
      }
      if (zoom !== 1) {
        scaleX = scaleY = 1.35;
      } else {
        // Spend more of the available pixels on the axis with less motion.
        const margin = distant ? 0.86 : 0.42;
        const travel = Math.max(Math.abs(dx), Math.abs(dy), 1);
        scaleX = 1 + Math.max(0.2, (margin * Math.abs(dx)) / travel);
        scaleY = 1 + Math.max(0.2, (margin * Math.abs(dy)) / travel);
      }
    }
    this.cachedTerrain = {
      x: this.x,
      z: this.z,
      span: this.span,
      scaleX,
      scaleY,
      key,
    };
    this.backdrop.style.transform = moving ? `scale(${scaleX},${scaleY})` : "";
    const camera = this.camera.clone();
    camera.left *= scaleX;
    camera.right *= scaleX;
    camera.top *= scaleY;
    camera.bottom *= scaleY;
    camera.updateProjectionMatrix();
    this.fog.visible = false;
    this.landscape.visible = true;
    if (this.medical) this.medical.group.visible = false;
    if (this.train) this.train.group.visible = false;
    for (const obj of this.models.values()) obj.visible = false;
    const simplify = moving && distant;
    if (simplify) this.motionDetail(true);
    try {
      this.renderer.render(this.scene, camera);
    } finally {
      if (simplify) this.motionDetail(false);
    }
    if (
      this.backdrop.width !== frame.width ||
      this.backdrop.height !== frame.height
    ) {
      this.backdrop.width = frame.width;
      this.backdrop.height = frame.height;
    }
    const bg = this.backdrop.getContext("2d")!;
    bg.globalCompositeOperation = "copy";
    bg.drawImage(frame, 0, 0);
    bg.globalCompositeOperation = "source-over";
    this.refineAt = moving ? performance.now() + 160 : 0;
    this.landscape.visible = false;
  }
  // The bridge deck is baked into the backdrop. Keep the badge selectable
  // while the hull passes below it, rather than drawing a boat on the road.
  private underBridge(u: Unit) {
    return (
      u.d.mode === "boat" &&
      this.game.world.map.bridges.some(
        (row) => Math.abs(u.z - (row + 0.5) * step) < 9,
      )
    );
  }
  draw() {
    const c = this.ctx,
      g = this.game;
    c.clearRect(0, 0, this.hud.width, this.hud.height);
    // Flags belong to the cached landscape. Only invalidate it on ownership changes.
    const owners = g.mission.zones.map((z) => z.owner).join(",");
    if (owners !== this.owners) {
      this.owners = owners;
      this.posts.forEach((post, i) => {
        const owner = g.mission.zones[i].owner;
        post?.flag.color.set(
          owner === 0 ? cyan : owner === 1 ? red : "#ffe09c",
        );
      });
      this.cachedTerrain = undefined;
      this.dirty = true;
    }
    if (this.needsRedraw) {
      this.previousFrame = "";
      this.refreshBackdrop();
      this.dirty = false;
    }
    this.updateVisibility();
    this.drawTracks();
    this.fog.visible = !this.preview;
    let frame = "units";
    if (this.medical && g.mission.crossroads) {
      this.medical.group.visible = true;
      frame += this.medical.update(
        g.mission.crossroads,
        g.elapsed,
        g.result === "勝利",
      );
    }
    if (this.train && g.mission.railway) {
      this.train.group.visible = true;
      frame +=
        this.train.update(g.mission.railway, g.elapsed) +
        ":" +
        g.mission.railway.saved;
    }
    for (const [u, o] of this.models) {
      const wreck = u.hp === 0 && (u.wreckUntil ?? 0) > g.elapsed;
      o.visible =
        (!this.preview && wreck) ||
        (u.hp > 0 && (!u.side || (!this.preview && u.seen)));
      if (
        this.underBridge(u) ||
        (!this.preview && this.span > this.hud.width * 1.42 && !wreck)
      )
        o.visible = false;
      if (!o.visible) continue;
      const [near, shade, far, carrier] = o.children;
      const detailed = this.hud.width / this.span > 4.2 || u.d.mode === "foot";
      near.visible = detailed && !u.mounted;
      far.visible = !detailed && !u.mounted;
      if (carrier) carrier.visible = !!u.mounted;
      const [sx, sy] = this.project(u, this.unitHeight(u));
      const margin = Math.max(36, (this.hud.width / this.span) * 14);
      if (
        sx < -margin ||
        sx > this.hud.width + margin ||
        sy < -margin ||
        sy > this.hud.height + margin
      ) {
        o.visible = false;
        continue;
      }
      frame +=
        [
          u.id,
          u.x,
          u.z,
          u.y,
          u.yaw,
          u.aim,
          u.secondaryAim,
          u.deploy,
          u.mounted,
          wreck ||
          flying(u.d.mode) ||
          u.d.mode === "ew" ||
          (u.d.mode === "foot" && u.moving)
            ? g.elapsed
            : 0,
        ].join(",") + ";";
      const body = u.mounted ? carrier : detailed ? near : far;
      const floor = Math.max(5.18, g.world.height(u) + 0.18);
      const air = flying(u.d.mode);
      o.position.set(u.x, floor, u.z);
      o.rotation.y = u.yaw;
      body.position.y = air ? u.y - floor : 0;
      if (!air) {
        const p = (x: number, z: number) =>
          g.world.surface({ x: u.x + x, z: u.z + z });
        const ax = (p(4, 0) - p(-4, 0)) / 8,
          az = (p(0, 4) - p(0, -4)) / 8;
        body.rotation.x = -Math.atan(
          ax * Math.sin(u.yaw) + az * Math.cos(u.yaw),
        );
        body.rotation.z = Math.atan(
          ax * Math.cos(u.yaw) - az * Math.sin(u.yaw),
        );
        shade.rotation.set(-Math.PI / 2 + body.rotation.x, body.rotation.z, 0);
      }
      if (wreck) {
        body.rotation.z = 0.47;
        body.position.y =
          Math.max(
            0,
            body.position.y * (1 - (g.elapsed + 2.4 - u.wreckUntil!) * 2),
          ) - 1;
        body.userData.intactScale ??= body.scale.clone();
        body.scale
          .copy(body.userData.intactScale)
          .multiplyScalar(clamp((u.wreckUntil! - g.elapsed) * 1.8, 0, 1));
      }
      shade.position.set(0.45, 0.16, -0.48);
      for (const piece of body.children) {
        if (piece.name.endsWith("Radar")) piece.rotation.y = g.elapsed * 1.8;
        if (piece.name.includes("Soldier")) {
          const phase = Number(piece.name.slice(-1)) * 2 + g.elapsed * 12;
          piece.position.y = u.moving ? 0.075 * Math.abs(Math.sin(phase)) : 0;
          piece.rotation.x = u.moving ? 0.09 : 0;
          piece.rotation.y = u.aim === undefined ? 0 : u.aim - u.yaw;
        }
        if (piece.name.endsWith("TailRotor")) piece.rotation.x = g.elapsed * 32;
        else if (piece.name.endsWith("MainRotor"))
          piece.rotation.y = g.elapsed * 13;
        else if (piece.name.includes("Rotor"))
          piece.rotation.y = g.elapsed * 28;
        // Mesa's turret and elevated barrels are sibling meshes.
        const yaw = u.aim === undefined ? 0 : u.aim - u.yaw;
        if (piece.name.endsWith("MachineGun"))
          piece.rotation.y =
            u.secondaryAim === undefined ? yaw : u.secondaryAim - u.yaw;
        if (piece.name.endsWith("Lift"))
          piece.rotation.set(-u.deploy * 0.45, yaw, 0, "YXZ");
        if (
          piece.name.endsWith("Crown") &&
          ["track", "deploy", "aa", "armor"].includes(u.d.mode)
        )
          piece.rotation.y = yaw;
      }
      if (air && !wreck) {
        body.rotation.x = (u.v / u.d.speed) * 0.12;
        body.rotation.z = Math.sin(u.id + g.elapsed * 2) * 0.04;
      }
    }
    if (frame !== this.previousFrame) {
      this.renderer.render(this.scene, this.camera);
      this.previousFrame = frame;
    }
    c.font = "bold 12px sans-serif";
    c.textAlign = "center";
    if (this.preview && this.deploying) return;
    if (this.preview)
      showForecast(
        this.hud,
        this.forecast.map((line) =>
          line.map((p) => this.project(p, g.world.surface(p))),
        ),
        this.span,
      );
    else if (this.elevation || this.span >= 700) this.drawSummits(c);
    if (!this.preview) this.drawRanges(c, false);
    this.drawFootpaths(c, false);
    if (g.mission.estuary) this.drawEstuary(c);
    if ((g.mission.railway || g.mission.crossroads) && g.result === "勝利")
      return;
    if (g.mission.evacuation) this.drawConvoy(c, false);
    const objectiveLabels = this.drawObjectives(c, false);
    if (g.mission.rescue) this.drawRescue(c, false);
    if (g.mission.railway) this.drawRailway(c, false);
    if (this.preview) {
      const north = g.mission.north;
      if (north) {
        c.save();
        c.textAlign = "center";
        const markers = north.targets.filter(
          ([, goal]) => !north.zones.some((z) => z === goal),
        );
        if (north.landing) markers.push([tr("旧渡し場"), gridPoint(89, 110)]);
        for (const [name, p] of markers) {
          const [x, y] = this.project(p, g.world.surface(p));
          c.fillStyle = "#08242a";
          c.fillRect(x - 35, y - 23, 70, 21);
          c.fillStyle = cyan;
          c.fillText(name, x, y - 8);
        }
        c.restore();
      }
      const split = g.stage.deployment;
      (split ?? g.stage.zones).forEach(([x, X, z, Z], i) => {
        const enemy = !split && i > 0;
        if (
          (g.mission.rescue ||
            g.mission.railway ||
            g.mission.crossroads ||
            g.mission.evacuation ||
            g.mission.broadcast ||
            g.mission.finale ||
            g.mission.north ||
            g.mission.polder ||
            g.mission.estuary) &&
          enemy
        )
          return;
        const corners = [
          [x, z],
          [X + 1, z],
          [X + 1, Z + 1],
          [x, Z + 1],
        ].map(([col, row]) => {
          const p = { x: col * step, z: row * step };
          return this.project(p, split ? g.world.surface(p) : 0);
        });
        const xs = corners.map((p) => p[0]);
        const a = Math.min(...xs),
          d = Math.max(...xs);
        const b = corners[0][1],
          e = corners[2][1];
        c.fillStyle = (enemy ? red : cyan) + "44";
        c.strokeStyle = enemy ? red : cyan;
        c.beginPath();
        for (const [px, py] of corners) c.lineTo(px, py);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = "#06181bea";
        if (split) {
          const cx = (a + d) / 2;
          const cy = (b + e) / 2;
          c.fillRect(cx - 19, cy - 10, 38, 20);
          c.fillStyle = cyan;
          c.fillText(g.areaNames[i], cx, cy + 4);
          return;
        }
        const labelX = (a + d) / 2 > this.hud.width * 0.72 ? a - 56 : d + 56;
        c.fillRect(labelX - 50, (b + e) / 2 - 13, 100, 26);
        c.fillStyle = c.strokeStyle;
        c.fillText(
          i ? tr("敵 予想位置") : tr("自軍 初期配置"),
          labelX,
          (b + e) / 2 + 4,
        );
      });
      return;
    }
    for (const u of this.selected) {
      if (!u.hp) continue;
      const [x, y] = this.project(u, this.unitHeight(u));
      c.strokeStyle = cyan;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, y);
      for (const p of u.path) {
        const [a, b] = this.project(p, g.world.height(p));
        c.lineTo(a, b);
      }
      c.setLineDash([5, 4]);
      c.stroke();
      c.setLineDash([]);
      if (u.path.length) {
        const [a, b] = this.project(u.goal, g.world.height(u.goal));
        c.strokeRect(a - 5, b - 5, 10, 10);
      }
    }
    const scale = this.hud.width / this.span,
      overview = this.span > this.hud.width * 1.42;
    const bodies = g.visible.map((u) => {
      const [x, y] = this.project(u, this.unitHeight(u));
      const diameter = Math.max(13, 1.7 * this.mapRadius(u) * scale);
      return { u, x, y, w: diameter, h: diameter };
    });
    this.badges.clear();
    for (const { u, x, y } of bodies) {
      if (
        x < -40 ||
        x > this.hud.width + 40 ||
        y < -40 ||
        y > this.hud.height + 40
      )
        continue;
      if (
        u.support &&
        !g.mission.finale &&
        !u.ambulance &&
        !g.mission.rescue?.repaired
      )
        continue;
      const special =
        u.ambulance || (u.support && g.mission.finale)
          ? u.d.name
          : u === g.mission.rescue?.carrier
            ? tr("記録班")
            : u.support
              ? tr("味方")
              : "";
      const color = special ? "#ffdb82" : u.side ? red : cyan;
      c.strokeStyle = color;
      c.lineWidth = 2;
      if (this.selected.has(u)) {
        c.beginPath();
        c.arc(
          x,
          y,
          Math.max(15, (this.mapRadius(u) * 1.32 * this.hud.width) / this.span),
          0,
          7,
        );
        c.stroke();
      }
      const mark = identity[u.type === -1 ? "cargo" : u.d.mode];
      const title = special
        ? special
        : this.underBridge(u)
          ? tr("橋下")
          : scale >= 2.35 || u.type === -1
            ? u.mounted
              ? tr("乗車")
              : mark.label
            : "";
      const w = title ? 32 + title.length * 12 : overview ? 20 : 25,
        h = overview ? 20 : 24;
      const lift = overview
        ? 0
        : Math.max(22, scale * this.mapRadius(u) * 1.16 + 12);
      const origin = { x: Math.round(x), y: Math.round(y - lift), w, h };
      const placed = [...objectiveLabels, ...this.badges.values()];
      // Prefer a centred plate. Fan out crowded groups with short leader lines.
      let plate = origin;
      const free = (p: Rect) =>
        p.y >= h / 2 &&
        p.y <= this.hud.height - h / 2 &&
        p.x >= w / 2 &&
        p.x <= this.hud.width - w / 2 &&
        !placed.some((b) => intersects(b, p)) &&
        (overview || !bodies.some((b) => b.u !== u && intersects(b, p)));
      const below = { ...origin, y: Math.round(y + lift) };
      if (!overview && !free(plate) && u.d.mode !== "deploy" && free(below))
        plate = below;
      if (!free(plate)) {
        search: for (let ring = 1; ring <= 4; ring++) {
          for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]) {
            const trial = {
              ...origin,
              x: origin.x + dx * ring * (w / 2 + 2),
              y: origin.y + dy * ring * (h / 2 + 2),
            };
            if (
              !overview &&
              Math.abs(trial.x - x) < w / 2 + Math.max(8, u.d.size * scale) &&
              Math.abs(trial.y - y) < h / 2 + Math.max(8, u.d.size * scale)
            )
              continue;
            if (free(trial)) {
              plate = trial;
              break search;
            }
          }
        }
      }
      this.badges.set(u, plate);
      if (plate !== origin) {
        const dx = plate.x - x,
          dy = plate.y - y;
        const cut = overview
          ? 0
          : Math.min(0.7, (scale * u.d.size * 0.85) / Math.hypot(dx, dy));
        c.beginPath();
        c.moveTo(x + dx * cut, y + dy * cut);
        c.lineTo(plate.x, plate.y);
        c.strokeStyle = "#061820";
        c.lineWidth = 2.5;
        c.stroke();
        c.strokeStyle = color;
        c.lineWidth = 1;
        c.stroke();
      }
      if (g.team(0).some((t) => t.target === u) && u.seen) {
        c.strokeStyle = "#ffce65";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y, 19, 0, 2 * Math.PI);
        c.stroke();
      }
      if (!overview && (u.side ? u.observed : u.jammed)) {
        const status = u.side ? tr("観測中") : tr("妨害中");
        c.lineWidth = 3;
        c.strokeStyle = "#07121b";
        c.strokeText(status, x, y + 28);
        c.fillStyle = "#ffda69";
        c.fillText(status, x, y + 28);
      } else if (u.d.mode === "deploy" && !overview) {
        const status = deployed(u)
          ? tr("準備完了")
          : !u.path.length
            ? tr("発射準備")
            : u.deploy
              ? tr("移動準備")
              : tr("移動");
        const bottom = y + Math.max(28, scale * u.d.size + 16);
        c.lineWidth = 3;
        c.strokeStyle = "#061820";
        c.strokeText(status, x, bottom);
        c.fillStyle = color;
        c.fillText(status, x, bottom);
      }
    }
    drawWeaponEffects(c, g, scale, (p, y) => this.project(p, y));
    for (const e of g.effects) {
      if (!e.blastSize) continue;
      const [x, y] = this.project(e, e.y);
      explosion(
        c,
        x,
        y,
        clamp(e.blastSize * scale * 2.1, 24, 175),
        1 - e.life / blastDuration,
      );
    }
    for (const [u, { x, y, w, h }] of this.badges) {
      if (
        u.support &&
        !g.mission.finale &&
        !u.ambulance &&
        !g.mission.rescue?.repaired
      )
        continue;
      const special =
        u.ambulance || (u.support && g.mission.finale)
          ? u.d.name
          : u === g.mission.rescue?.carrier
            ? tr("記録班")
            : u.support
              ? tr("味方")
              : "";
      const color = special ? "#ffdb82" : u.side ? red : cyan;
      c.save();
      c.translate(x - w / 2, y - h / 2);
      if (
        u.side &&
        this.range === "attack" &&
        [...this.selected].some(
          (a) =>
            a.hp && deployed(a) && a.d.guns.some((id) => g.inRange(a, u, id)),
        )
      ) {
        c.beginPath();
        for (const dx of [-1, 1])
          for (const dy of [-1, 1]) {
            const ax = dx < 0 ? -4 : w + 4,
              ay = dy < 0 ? -4 : h + 4;
            c.moveTo(ax - dx * 7, ay);
            c.lineTo(ax, ay);
            c.lineTo(ax, ay - dy * 7);
          }
        c.lineWidth = 4;
        c.strokeStyle = "#101a22";
        c.stroke();
        c.lineWidth = 2;
        c.strokeStyle = "#ffbd56";
        c.stroke();
      }
      c.beginPath();
      c.roundRect(0, 0, w, h, 4);
      c.fillStyle = u.side ? "#2e1319f5" : "#061820f5";
      c.fill();
      c.lineWidth = this.selected.has(u) ? 2 : 1;
      c.strokeStyle = this.selected.has(u) ? "#fff" : color;
      c.stroke();
      const size = overview ? 15 : 18;
      c.save();
      c.translate(w > 25 ? 4 : (w - size) / 2, (h - 4 - (size * 20) / 24) / 2);
      c.scale(size / 24, size / 24);
      c.fillStyle = identity[u.type === -1 ? "cargo" : u.d.mode].color;
      c.fill(symbols[u.type === -1 ? "cargo" : u.d.mode], "evenodd");
      c.restore();
      if (w > 25) {
        c.fillStyle = "#fff";
        c.textAlign = "left";
        c.textBaseline = "middle";
        c.fillText(
          special
            ? special
            : this.underBridge(u)
              ? tr("橋下")
              : u.mounted
                ? tr("乗車")
                : identity[u.type === -1 ? "cargo" : u.d.mode].label,
          25,
          (h - 4) / 2,
        );
      }
      c.fillStyle = "#52606a";
      c.fillRect(2, h - 5, w - 4, 3);
      c.fillStyle = color;
      c.fillRect(2, h - 5, ((w - 4) * u.hp) / u.d.hp, 3);
      c.restore();
    }
    if (this.area) {
      const [x, y, w, h] = this.area;
      c.strokeStyle = cyan;
      c.fillStyle = "#57ffe722";
      c.fillRect(x, y, w, h);
      c.strokeRect(x, y, w, h);
    }
  }
  showReturnRoutes() {
    const { post, home } = this.game.mission.rescue!;
    const west = Math.min(...this.street.map((p) => p.x));
    const east = Math.max(...this.bypass.map((p) => p.x));
    this.span = Math.max(
      east - west + 175,
      (this.hud.width / this.hud.height) * 580,
    );
    const y =
      (this.game.world.surface(post) + this.game.world.surface(home)) / 2;
    const mid = {
      x: Math.max((west + east) / 2, Math.min(width / 2, this.span * 0.46)),
      z: (post.z + home.z) / 2,
      y,
    };
    this.focus(mid);
  }
  private street: Point[] = [];
  private bypass: Point[] = [];
  private guides: ReturnType<typeof footpathCurve>[] = [];
  private drawFootpaths(c: CanvasRenderingContext2D, mini: boolean) {
    const estuary = this.game.mission.estuary;
    const truckRoutes =
      estuary &&
      (this.preview ||
        this.game.paused ||
        this.selected.has(this.game.mission.transport!));
    const rescueRoutes =
      this.game.mission.rescue &&
      (this.preview || this.game.mission.rescue.choosing);
    const showPaths =
      this.preview ||
      [...this.selected].some((u) => u.hp && u.d.mode === "foot");
    if (!truckRoutes && !rescueRoutes && !showPaths) return;
    const draw = (path: Point[], road: boolean, color?: string) => {
      c.save();
      c.beginPath();
      let px = 0,
        py = 0;
      for (const [k, p] of path.entries()) {
        const [x, y] = mini
          ? [
              (192 * p.x) / this.game.world.width,
              (192 * p.z) / this.game.world.depth,
            ]
          : this.project(p, this.game.world.surface(p));
        if (k === 0) c.moveTo(x, y);
        else if (estuary && (road || color)) {
          c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
          if (k === path.length - 1) c.lineTo(x, y);
        } else c.lineTo(x, y);
        px = x;
        py = y;
      }
      c.lineCap = "round";
      const close =
        !mini && !road && this.game.world.map.escarpment && this.span < 285;
      c.lineWidth = mini ? 2.5 : close ? 2 : 4;
      if (close) c.globalAlpha = 0.45;
      c.strokeStyle = "#11251ef0";
      c.stroke();
      if (!road) c.setLineDash(mini ? [2, 2] : [5, 5]);
      c.lineWidth = mini || close ? 1.2 : 2;
      c.strokeStyle = color ?? (road ? cyan : "#d4ed86");
      c.stroke();
      c.restore();
    };
    if (truckRoutes || rescueRoutes) {
      draw(this.street, true);
      draw(this.bypass, false, estuary ? "#ffce7f" : undefined);
    }
    if (showPaths && !rescueRoutes)
      for (const path of mini ? this.game.world.footpaths : this.guides)
        draw(path, false);
  }
  private smoke(x: number, y: number, scale: number, time: number) {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    for (let i = 0; i < 9; i++) {
      const t = (time * 0.42 + i / 9) % 1;
      const px = 16 * t * t + Math.sin(i * 7) * 3,
        py = -56 * t;
      const smoke = c.createRadialGradient(px, py, 0, px, py, 5 + 17 * t);
      smoke.addColorStop(0, "rgba(25,29,31," + 0.84 * (1 - t) + ")");
      smoke.addColorStop(1, "rgba(59,63,67,0)");
      c.fillStyle = smoke;
      c.fillRect(px - 23, py - 23, 46, 46);
    }
    c.restore();
  }
  private drawRescue(c: CanvasRenderingContext2D, mini: boolean) {
    const g = this.game,
      r = g.mission.rescue!;
    c.save();
    if (!mini) {
      if (this.preview || this.span > 680) {
        c.font = "bold 12px sans-serif";
        c.textAlign = "center";
        for (const { label, cell: i } of r.landmarks) {
          const p = center(i);
          const [x, y] = this.project(p, g.world.height(p));
          const dx = label === tr("採石場") ? -47 : 38;
          c.fillStyle = "#09212ad9";
          c.fillRect(x + dx - 25, y - 15, 50, 20);
          c.fillStyle = "#efdfbe";
          c.fillText(label, x + dx, y);
        }
      }
      const pass = g.world.map.escarpment;
      if (pass && (this.preview || r.choosing) && this.span > 300) {
        const p = this.guides[Math.floor(this.guides.length / 2)][0];
        const [sx, sy] = this.project(p, g.world.surface(p));
        const angle = Math.round(
          (Math.atan(pass.rise / ((pass.foot - pass.crest) * step)) * 180) /
            Math.PI,
        );
        const dx = sx + 107 > this.hud.width ? -1 : 1;
        c.strokeStyle = "#efc584";
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(sx + dx * 6, sy);
        c.lineTo(sx + dx * 20, sy - 12);
        c.lineTo(sx + dx * 30, sy - 12);
        c.stroke();
        c.fillStyle = "#132025ef";
        c.fillRect(sx + dx * 67 - 37, sy - 23, 74, 22);
        c.font = "bold 12px sans-serif";
        c.textAlign = "center";
        c.fillStyle = "#ffcf83";
        c.fillText(tr("急坂 約") + angle + "°", sx + dx * 67, sy - 8);
      }
      const [x, y] = this.project(r.car, r.car.y);
      if (!r.repaired && !r.recovered) {
        this.smoke(x, y, 1, g.elapsed);
      }
      if (r.saved && r.repairedAt !== undefined) {
        const t = g.elapsed - r.repairedAt;
        if (t < 1.2 && t % 0.6 < 0.33) {
          c.fillStyle = "#baf9ff";
          c.shadowColor = "#28cfff";
          c.shadowBlur = 14;
          c.beginPath();
          c.arc(x, y, 7, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    if (r.dropped) {
      const p = r.dropped;
      const [x, y] = mini
        ? [
            (192 * p.x) / this.game.world.width,
            (192 * p.z) / this.game.world.depth,
          ]
        : this.project(p, g.world.height(p));
      c.fillStyle = "#ffe197";
      c.strokeStyle = "#332d1f";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, mini ? 5 : 9, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      if (!mini) {
        c.fillStyle = "#17252e";
        c.fillRect(x - 24, y - 37, 48, 22);
        c.fillStyle = "#ffe197";
        c.fillText(tr("記録"), x, y - 21);
      }
    }
    c.restore();
  }
  focusTrain() {
    if (!this.train) return;
    this.span = Math.max(150, (this.hud.width / this.hud.height) * 145);
    this.focus(this.train.engine.position);
  }
  private drawRailway(c: CanvasRenderingContext2D, mini: boolean) {
    if (!this.train) return;
    const rail = this.game.mission.railway!;
    const p = this.train.engine.position;
    c.save();
    c.fillStyle = "#ffdc81";
    if (mini) {
      c.fillRect(
        (p.x * 192) / this.game.world.width - 4,
        (p.z * 192) / this.game.world.depth - 2,
        8,
        4,
      );
    } else {
      c.font = "bold 12px sans-serif";
      c.textAlign = "center";
      const draw = (
        pos: Point,
        label: string,
        colour: string,
        offset: number,
      ) => {
        const [x, y] = this.project(pos, this.game.world.surface(pos));
        const w = c.measureText(label).width + 16;
        c.fillStyle = "#071923e8";
        c.fillRect(x - w / 2, y - offset - 14, w, 21);
        c.fillStyle = colour;
        c.fillText(label, x, y - offset);
      };
      draw(
        p,
        rail.whistles === 2
          ? tr("二度目の汽笛　分岐を通過")
          : this.game.elapsed >= finalPush
            ? tr("避難列車　進行中")
            : tr("ベルナ駅　住民が乗車中"),
        "#ffdc81",
        this.span < 390 ? 45 : 20,
      );
      if (this.preview || this.span > 670) {
        for (const [x, z, label] of [
          [18, 20, tr("県道橋")],
          [34, 21, tr("牧場")],
          [51, 17, tr("集荷場")],
        ] as const)
          draw(
            { x: (x + 0.5) * step, z: (z + 0.5) * step },
            label,
            "#ebe8d8",
            14,
          );
      }
    }
    c.restore();
  }
  private drawConvoy(c: CanvasRenderingContext2D, mini: boolean) {
    const g = this.game;
    const point = (p: Point) =>
      mini
        ? [
            (p.x * 192) / this.game.world.width,
            (p.z * 192) / this.game.world.depth,
          ]
        : this.project(p, g.world.surface(p));
    c.save();
    c.lineWidth = mini ? 1.6 : 2.5;
    c.setLineDash(mini ? [4, 3] : [9, 6]);
    c.strokeStyle = "#ffdb82";
    for (const car of g.mission.evacuation!.cars) {
      if (!car.hp) continue;
      c.beginPath();
      for (const p of [car, ...car.path]) {
        const [x, y] = point(p);
        c.lineTo(x, y);
      }
      c.stroke();
    }
    if (!mini) {
      c.font = "bold 12px sans-serif";
      c.textAlign = "center";
      for (const [x, z, name] of [
        [33, 49, tr("南橋")],
        [12, 38, tr("待避所")],
        [44, 47, tr("製材所")],
      ] as const) {
        const [a, b] = point({ x: x * 16 + 8, z: z * 16 + 8 });
        c.fillStyle = "#091b24cc";
        c.fillRect(a - 26, b + 8, 52, 20);
        c.fillStyle = "#f1e6c7";
        c.fillText(name, a, b + 22);
      }
    }
    c.restore();
  }
  private drawObjectives(c: CanvasRenderingContext2D, mini: boolean) {
    const labels: Rect[] = [];
    const g = this.game,
      m = g.mission;
    c.save();
    if (m.broadcast?.live) {
      const radio = m.broadcast;
      const antenna = (i: number) => {
        const { position } = this.posts[i]!.base;
        const p = { x: position.x - 8, z: position.z };
        return mini
          ? [
              (p.x * 192) / this.game.world.width,
              (p.z * 192) / this.game.world.depth,
            ]
          : this.project(p, position.y + 23);
      };
      const [x, y] = antenna(2);
      c.save();
      c.strokeStyle = "#77ffe6b0";
      c.lineWidth = mini ? 1 : 2;
      c.setLineDash(mini ? [3, 3] : [6, 9]);
      c.lineDashOffset = -g.elapsed * (mini ? 6 : 24);
      for (const [i, relay] of [radio.west, radio.east].entries()) {
        if (!radio.connected(relay)) continue;
        const [a, b] = antenna(i);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(a, b);
        c.stroke();
      }
      c.restore();
    }
    c.font = mini ? "bold 10px sans-serif" : "bold 13px sans-serif";
    c.textAlign = "center";
    for (const z of m.zones) {
      const [x, y] = mini
        ? [
            (z.x * 192) / this.game.world.width,
            (z.z * 192) / this.game.world.depth,
          ]
        : this.project(z, g.world.height(z));
      const breach =
        z === m.railway?.points ||
        z === m.broadcast?.transmitter ||
        z === m.north?.base ||
        z === m.finale?.base;
      const color =
        breach && z.progress
          ? red
          : z.contested
            ? "#ffc76a"
            : z.owner === 0
              ? cyan
              : z.owner === 1
                ? red
                : "#ffe09c";
      const r = mini ? 9 : (radius * this.hud.width) / this.span,
        h = mini ? r : r * Math.sin(this.pitch);
      c.beginPath();
      c.ellipse(x, y, r, h, 0, 0, Math.PI * 2);
      c.fillStyle = color + "1a";
      c.fill();
      c.lineWidth = mini ? 1.5 : 2;
      c.strokeStyle = color;
      c.stroke();
      if (z.progress) {
        c.beginPath();
        c.ellipse(
          x,
          y,
          r,
          h,
          0,
          -Math.PI / 2,
          -Math.PI / 2 +
            (Math.PI * 2 * z.progress) /
              (m.kind === "defend" || breach ? breachTime : captureSeconds),
        );
        c.lineWidth = mini ? 3 : 5;
        c.strokeStyle = z.claim === 0 ? cyan : red;
        c.stroke();
      }
      const label = mini
        ? z.label[0]
        : (m.broadcast
            ? z === m.broadcast.west
              ? tr("A　西中継所")
              : z === m.broadcast.east
                ? tr("B　東中継所")
                : tr("送信所")
            : m.evacuation?.cars.some((car) => car.ambulance === z.label)
              ? z.label + (z.owner === 0 ? tr("　出発済") : tr("　救護所"))
              : m.crossroads
                ? ({ A: tr("A　丘の農場"), B: tr("B　風車"), C: tr("C　倉庫") }[
                    z.label
                  ] ?? z.label)
                : z.label) +
          (m.rescue && z !== m.rescue.junction
            ? "  " + Math.round(g.world.surface(z)) + "m"
            : "") +
          (breach && z.progress
            ? tr("　侵入 ") + Math.floor(z.progress) + tr("/20秒")
            : z === m.railway?.signal &&
                z.owner < 0 &&
                !z.progress &&
                !z.contested
              ? tr("　消灯")
              : z.contested
                ? tr(" 争奪中")
                : z.progress
                  ? " " +
                    Math.ceil(
                      ((m.kind === "defend" || breach
                        ? breachTime
                        : captureSeconds) -
                        z.progress) /
                        z.rate,
                    ) +
                    tr("秒")
                  : z.income === 2
                    ? tr(" 歩兵守備 ＋2/秒")
                    : z.income === 1
                      ? tr(" ＋1/秒")
                      : "");
      const ty = mini
          ? y
          : z === m.broadcast?.transmitter && !this.preview
            ? y - h - 19
            : z.headquarters ||
                m.finale ||
                m.north ||
                m.polder ||
                m.crossroads ||
                m.evacuation ||
                m.broadcast
              ? y + h
              : z === m.rescue?.post
                ? y - h - 16
                : y - h,
        w = c.measureText(label).width + (mini ? 3 : 16);
      c.fillStyle = "#081a24ee";
      c.fillRect(x - w / 2, ty - (mini ? 6 : 12), w, mini ? 12 : 24);
      c.fillStyle = color;
      c.fillText(label, x, ty + (mini ? 3 : 5));
      if (m.broadcast && !mini) labels.push({ x, y: ty, w, h: 24 });
    }
    c.restore();
    return labels;
  }
  private drawEstuary(c: CanvasRenderingContext2D) {
    const { world, mission } = this.game;
    const ridge = mission.estuary!.ridge;
    const height = Math.round(world.surface(ridge));
    c.save();
    c.font = "bold 12px sans-serif";
    c.textBaseline = "middle";
    for (const [p, label] of [
      [ridge, tr("高台 {height}m", { height })],
      [center(24 * 64 + 24), tr("川沿い")],
      [center(24 * 64 + 7), tr("丘回り")],
      [center(50 * 64 + 37), tr("東桟橋")],
    ] as const) {
      const [x, y] = this.project(p, world.surface(p));
      const w = c.measureText(label).width + 12;
      c.fillStyle = "#0a1722e0";
      c.fillRect(x - w / 2, y - 31, w, 19);
      c.fillStyle = "#ffdb8b";
      c.fillText(label, x, y - 21);
      c.beginPath();
      c.moveTo(x - 4, y - 12);
      c.lineTo(x + 4, y - 12);
      c.lineTo(x, y - 6);
      c.fill();
    }
    c.restore();
  }
  private drawSummits(c: CanvasRenderingContext2D) {
    const world = this.game.world;
    c.save();
    c.font = "bold 12px monospace";
    c.textBaseline = "middle";
    for (const p of this.summits) {
      if (
        this.game.mission.estuary &&
        dist(p, this.game.mission.estuary.ridge) < 50
      )
        continue;
      const h = world.height(p);
      const [x, y] = this.project(p, h);
      if (x < 34 || x > this.hud.width - 34 || y < 28 || y > this.hud.height)
        continue;
      if (
        this.elevation &&
        Math.abs(x - this.hud.width / 2) < 80 &&
        Math.abs(y - this.hud.height / 2) < 50
      )
        continue;
      c.fillStyle = "#101f24db";
      c.beginPath();
      c.roundRect(x - 31, y - 24, 62, 20, 4);
      c.fill();
      c.fillStyle = "#ffe2a0";
      c.fillText("▲ " + Math.round(h) + "m", x, y - 13);
    }
    c.restore();
  }
  private drawRanges(c: CanvasRenderingContext2D, mini: boolean) {
    if (this.range === "off" || !this.selected.size) return;
    const single = this.selected.size === 1;
    const sight = this.range === "sight";
    c.save();
    c.lineJoin = "round";
    for (const u of this.selected) {
      if (!u.hp || u.side) continue;
      const ready = sight || deployed(u);
      const monitor = sight || u.d.mode === "air";
      const jamming = !sight && u.d.mode === "ew";
      const radii = monitor
        ? [sightOf(u)]
        : jamming
          ? [jamRadius]
          : single
            ? u.d.guns.map((id) => weaponRange(id, priorityMode(u)))
            : [maxRange(u)];
      radii.forEach((r, index) => {
        if (!r) return;
        const secondary = index > 0;
        const color = jamming
          ? "#eaaaef"
          : monitor
            ? "#73ecff"
            : secondary
              ? "#fff0b5"
              : "#ffb84d";
        c.beginPath();
        const kind = jamming ? "jam" : monitor ? "sight" : "fire";
        let cache = this.outlines.get(u);
        if (!cache) {
          cache = new Map();
          this.outlines.set(u, cache);
        }
        const key = [
          kind,
          r,
          priorityMode(u),
          single,
          Math.round(u.x * 2),
          Math.round(u.z * 2),
          Math.round(u.y * 4),
        ].join("/");
        let ring = cache.get(index);
        if (ring?.key !== key) {
          ring = {
            key,
            points: rangeOutline(
              this.game,
              u,
              r,
              kind,
              single ? u.d.guns[index] : undefined,
            ),
          };
          cache.set(index, ring);
        }
        let start = true;
        const { width, depth } = this.game.world;
        const scale = c.canvas.width / width;
        for (const p of ring.points) {
          if (p.x < 0 || p.z < 0 || p.x >= width || p.z >= depth) {
            start = true;
            continue;
          }
          const [x, y] = mini
            ? [p.x * scale, (p.z * c.canvas.height) / depth]
            : this.project(p, this.game.world.surface(p));
          if (start) c.moveTo(x, y);
          else c.lineTo(x, y);
          start = false;
        }
        c.setLineDash(
          !ready ? [2, 4] : secondary ? (mini ? [3, 3] : [8, 6]) : [],
        );
        c.globalAlpha = single ? 1 : 0.6;
        const stroke = mini ? 1.4 : single ? 2.4 : 1.5;
        c.lineWidth = stroke + (mini ? 1 : 2);
        c.strokeStyle = "#101a22a8";
        c.stroke();
        c.lineWidth = stroke;
        c.strokeStyle = color;
        c.stroke();
      });
    }
    c.restore();
  }
  mini(el: HTMLCanvasElement) {
    const c = el.getContext("2d")!;
    c.drawImage(this.overview, 0, 0);
    c.save();
    c.globalAlpha = this.fog.material.opacity;
    c.drawImage(this.mask, 0, 0, el.width, el.height);
    c.restore();
    this.drawRanges(c, true);
    this.drawFootpaths(c, true);
    if (this.game.mission.evacuation) this.drawConvoy(c, true);
    this.drawObjectives(c, true);
    if (this.game.mission.rescue) this.drawRescue(c, true);
    if (this.game.mission.railway) this.drawRailway(c, true);
    for (const u of this.game.visible) {
      c.fillStyle = u.type === -1 ? "#ffd270" : u.side ? red : cyan;
      c.fillRect(
        (u.x / this.game.world.width) * 192 - 3,
        (u.z / this.game.world.depth) * 192 - 3,
        6,
        6,
      );
    }
    c.beginPath();
    c.strokeStyle = "white";
    for (const [x, y] of [
      [0, 0],
      [this.hud.width, 0],
      [this.hud.width, this.hud.height],
      [0, this.hud.height],
    ]) {
      const p = this.ground(x, y);
      c.lineTo(
        (p.x * 192) / this.game.world.width,
        (p.z * 192) / this.game.world.depth,
      );
    }
    c.closePath();
    c.stroke();
  }
}

// The same simulation time drives the flash, expanding fireball and embers.
function explosion(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  t: number,
) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  function glow(
    a: number,
    b: number,
    r: number,
    alpha: number,
    core: string,
    edge: string,
  ) {
    if (alpha <= 0) return;
    const grad = c.createRadialGradient(a, b, 0, a, b, r);
    grad.addColorStop(0, core);
    grad.addColorStop(0.56, edge);
    grad.addColorStop(1, edge + "00");
    c.fillStyle = grad;
    c.globalAlpha = alpha;
    c.fillRect(a - r, b - r, 2 * r, 2 * r);
  }
  const spread = 1 - Math.exp(-7 * t);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    glow(
      Math.cos(a) * spread * 0.56 + t * 0.22,
      Math.sin(a) * spread * 0.32 - t * (0.7 + 0.09 * i),
      0.34 + 0.47 * t,
      Math.min(1, t * 8) * (1 - t) * 0.88,
      "#302921",
      "#575451",
    );
  }
  c.globalCompositeOperation = "lighter";
  glow(0, 0, 0.68 + spread, 0.96 * (1 - 3 * t), "#fffbd5", "#ff922f");
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    glow(
      Math.cos(a) * spread * 0.5,
      Math.sin(a) * spread * 0.4 - t * 0.54,
      0.32 + spread * 0.28,
      Math.min(1, 1.3 - 2.35 * t - 0.15 * Math.cos(i)),
      "#fff6b8",
      "#ff5811",
    );
  }
  c.globalAlpha = Math.max(0, 1 - t * 1.48);
  c.lineWidth = 0.035;
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4,
      v = 0.7 + 0.55 * Math.sin(i * 17);
    c.strokeStyle = i % 2 ? "#ff932e" : "#fff5bd";
    const r = 0.26 + spread * v;
    c.beginPath();
    c.moveTo(Math.sin(a) * r, Math.cos(a) * r + 1.7 * t * t - t);
    c.lineTo(
      Math.sin(a) * (r + 0.16),
      Math.cos(a) * (r + 0.16) + 1.7 * t * t - t,
    );
    c.stroke();
  }
  c.restore();
}
