import { assetRoot, tr } from "./i18n.ts";
import { identity, insignia } from "./identity";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ranger } from "./ranger";
import { fittings } from "./vehicle-detail";
import { clamp, units, weapons, transport, damage, accuracyAt } from "./world";
const library = new Map<string, T.Object3D>();
const paints = new Map<string, T.MeshStandardMaterial>();
// Tileable microtexture projected in local modelling space. Shared between teams.
function finishTexture(pattern = 0) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 1024;
  const c = tile.getContext("2d")!;
  let state = 23;
  const rng = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const layer = document.createElement("canvas");
  for (const [dim, strength] of [
    [12, 0.25],
    [32, 0.27],
    [128, 0.34],
    [512, 0.47],
    [1024, 0.45],
  ]) {
    layer.width = layer.height = dim;
    const d = layer.getContext("2d")!,
      pixels = d.createImageData(dim, dim);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = 135 + rng() * 120;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade;
      pixels.data[i + 3] = 255;
    }
    d.putImageData(pixels, 0, 0);
    c.globalAlpha = dim === 12 ? 1 : strength;
    c.drawImage(layer, 0, 0, 1024, 1024);
  }
  c.globalAlpha = 1;
  if (pattern) {
    c.globalAlpha = pattern;
    // Overlapping islands of pigment wrap across the seams of the cloth tile.
    for (let i = 0; i < 300; i++) {
      const x = rng() * 1024,
        y = rng() * 1024,
        r = 12 + rng() * 47;
      c.fillStyle = ["#302b1b66", "#10171188", "#f5deba44", "#5055406b"][i % 4];
      for (let j = 0; j < 6; j++) {
        const a = x + r * (rng() - 0.5) * 2,
          b = y + r * (rng() - 0.5),
          length = r * (0.35 + rng());
        for (const dx of [-1024, 0, 1024])
          for (const dy of [-1024, 0, 1024]) {
            c.beginPath();
            c.ellipse(a + dx, b + dy, length, r * 0.36, 0.4, 0, 2 * Math.PI);
            c.fill();
          }
      }
    }
  }
  c.globalAlpha = 1;
  for (let n = 0; n < 4500; n++) {
    c.fillStyle = rng() > 0.44 ? "#3a392c6b" : "#ffffff8a";
    c.fillRect(
      rng() * 1024,
      rng() * 1024,
      1 + Math.pow(rng(), 8) * 16,
      1 + rng() * 2,
    );
  }
  for (let n = 0; n < 90; n++) {
    const x = rng() * 1024,
      y = rng() * 1024;
    c.fillStyle = "#232e302a";
    c.fillRect(x, y, 12 + rng() * 160, 1);
    c.fillStyle = "#fff5";
    c.fillRect(x, y + 1, 16 + rng() * 80, 1);
  }
  const map = new T.CanvasTexture(tile);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
function mapSurface(o: T.Mesh, map: T.CanvasTexture, cloth = false) {
  const m = o.material as T.MeshStandardMaterial;
  if (["Canopy", "Lamp"].includes(m.name)) return;
  const scale = cloth ? 1.9 : 0.31;
  const g = o.geometry,
    p = g.attributes.position,
    n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    // A continuous weave over folds avoids streaks where the dominant normal changes.
    if (cloth) {
      uv[i * 2] = (x + 0.72 * z) * scale;
      uv[i * 2 + 1] = (y - 0.43 * z) * scale;
      continue;
    }
    const X = Math.abs(n.getX(i)),
      Y = Math.abs(n.getY(i)),
      Z = Math.abs(n.getZ(i));
    uv[i * 2] = (X > Y && X > Z ? z : x) * scale;
    uv[i * 2 + 1] = (Y >= X && Y > Z ? z : y) * scale;
  }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  m.map = map;
  m.bumpMap = map;
  m.bumpScale = 0.0014 / scale;
}

let surface: T.CanvasTexture;
let camo: T.CanvasTexture;
let patina: T.CanvasTexture;
export async function loadFleet() {
  surface = finishTexture();
  const inline = document.querySelector("#fleet-data")?.textContent;
  const bytes = inline
    ? Uint8Array.from(atob(inline), (x) => x.charCodeAt(0)).buffer
    : await (await fetch(assetRoot + "fleet.glb")).arrayBuffer();
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  for (const u of units) {
    const asset = scene.getObjectByName(u.model);
    if (!asset) throw Error(u.model);
    asset.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const m = o.material;
      m.side = T.FrontSide;
      mapSurface(o, surface);
      if (["Team", "Lamp"].includes(m.name))
        m.emissive.copy(m.color).multiplyScalar(0.28);
      if (m.name === "Canopy") {
        m.color.set("#1b2a2c");
        m.metalness = 0.46;
        m.roughness = 0.3;
      }
    });
    library.set(u.model, asset);
    library.set("LOD_" + u.model, scene.getObjectByName("LOD_" + u.model)!);
  }
}
// Paint is shared by the field LODs. Recognition colours stay on the
// tactical symbols and unit bands, not the whole armour plate.
const livery: Record<string, [number, number, number]> = {
  wheel: [0x66664d, 0x797659, 0x51553f],
  track: [0x626646, 0x737659, 0x50563e],
  armor: [0x60674f, 0x707860, 0x555e4c],
  foot: [0x64684b, 0x777456, 0x51533c],
  heli: [0x515947, 0x636951, 0x434c41],
  air: [0x56594c, 0x737662, 0x343931],
  strike: [0x474a40, 0x606253, 0x414437],
  boat: [0x777e7b, 0x9b9f97, 0x535f62],
  deploy: [0x776f50, 0x867d5e, 0x5f6049],
  aa: [0x515b49, 0x6d765e, 0x525d4c],
  ew: [0x696d54, 0x7d8063, 0x5c624d],
};
function painted(name: string, side = 0, display = false) {
  const obj = library.get(name)!.clone();
  const role = units.find((u) => u.model === name.replace(/^LOD_/, ""))!;
  const trim: Record<string, number> = {
    Team: display ? 0x62644b : side ? 0xc05037 : 0x35978a,
    Machined: 0x73736a,
    Recess: 0x2b2e27,
    Carbon: 0x41443b,
    Warning: role.mode === "deploy" ? 0x86714a : 0x9a733b,
    Tyre: 0x1d1d19,
    Lamp: 0xf4dda4,
  };
  obj.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const slot = o.material.name;
    const panel = ["Hull", "Ceramic", "Slate"].indexOf(slot);
    if (panel < 0 && !(slot in trim)) return;
    const key = role.mode + side + slot + display;
    if (!paints.has(key)) {
      const coat = o.material.clone();
      coat.color.set(panel >= 0 ? livery[role.mode][panel] : trim[slot]);
      if (panel >= 0 && side) coat.color.lerp(new T.Color(0x815540), 0.58);
      if (slot === "Team")
        coat.emissive.copy(coat.color).multiplyScalar(display ? 0 : 0.19);
      if (panel >= 0 || slot === "Team") {
        coat.metalness = 0.19;
        coat.roughness = 0.76;
      }
      paints.set(key, coat);
    }
    o.material = paints.get(key)!;
  });
  return obj;
}
const closeModels = new Map<string, T.Object3D>();
export function vehicle(name: string, side = 0) {
  const key = name + side;
  if (!closeModels.has(key)) {
    const obj = painted(name, side);
    fittings(obj, name, false);
    closeModels.set(key, obj);
  }
  return closeModels.get(key)!.clone();
}
export function lighting(scene: T.Scene) {
  const key = new T.DirectionalLight(0xffefda, 2.05);
  key.position.set(-5, 9, 4);
  const rim = new T.DirectionalLight(0xb2e2ff, 1.3);
  rim.position.set(4, 3, -5);
  scene.add(new T.HemisphereLight(0xeaf6ff, 0x8b8581, 1.1), key, rim);
  return key;
}
let studio: T.WebGLRenderer;
let scene: T.Scene;
let camera: T.OrthographicCamera;
let specimen: T.Object3D;
let studioKey: T.DirectionalLight;
const exhibits = new Map<string, { object: T.Object3D; size: T.Vector3 }>();
function exhibit(model: string) {
  let entry = exhibits.get(model);
  if (!entry) {
    const object = model === "Ranger" ? ranger() : painted(model, 0, true);

    if (model === "Ranger") {
      object.traverse((o) => {
        if (o instanceof T.Mesh && o.material.roughness > 0.9)
          mapSurface(o, (camo ??= finishTexture(0.52)), true);
      });
    } else {
      object.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        if (["Hull", "Ceramic", "Slate", "Team"].includes(o.material.name)) {
          o.material.map =
            model === "Skiff" ? surface : (patina ??= finishTexture(0.1));
        }
      });
      fittings(object, model, true);
    }
    if (model === "Mesa")
      object.getObjectByName("Mesa_Lift")!.rotation.x = -0.29;
    const bounds = new T.Box3().setFromObject(object, true);
    const origin = bounds.getCenter(new T.Vector3());
    object.position.set(-origin.x, -bounds.min.y + 0.01, -origin.z);
    entry = { object, size: bounds.getSize(new T.Vector3()) };
    exhibits.set(model, entry);
  }
  return entry;
}
function setupStudio() {
  studio = new T.WebGLRenderer({ alpha: true, antialias: true });
  studio.setPixelRatio(clamp(devicePixelRatio, 1.5, 2));
  studio.shadowMap.enabled = true;
  studio.shadowMap.type = T.PCFShadowMap;
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 90);
  scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(studio);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.52;
  room.dispose();
  pmrem.dispose();
  studio.toneMapping = T.ACESFilmicToneMapping;
  studio.toneMappingExposure = 0.96;
  const key = (studioKey = lighting(scene));
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.far = 34;
  const floor = new T.Mesh(
    new T.PlaneGeometry(50, 50),
    new T.ShadowMaterial({ opacity: 0.6 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new T.GridHelper(32, 32, "#50747a", "#50747a");
  grid.material.transparent = true;
  grid.material.opacity = 0.18;
  scene.add(grid);
}
export function inspect(host: HTMLElement, i: number) {
  if (!studio) setupStudio();
  const u = units[i];
  if (specimen) scene.remove(specimen);
  const { object, size } = exhibit(u.model);
  specimen = object;
  const radius = Math.max(size.x, size.y, size.z) * 0.89;
  const shadow = studioKey.shadow;
  Object.assign(shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias = radius * 0.0016;
  scene.add(specimen);
  if (studio.domElement.parentElement !== host) host.append(studio.domElement);
  const foot = u.mode === "foot";
  const drone = u.mode === "air" || u.mode === "strike";
  // Leave clearance for the roof aerials and the quadcopters' diagonal span.
  const framing = u.mode === "wheel" || u.mode === "ew" ? 0.54 : 0.405;
  let angle = foot ? -0.44 : -0.76,
    pitch = foot ? 0.11 : 0.35,
    zoom = u.mode === "heli" ? 1.12 : 1;
  const render = () => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const extent = Math.max(size.x, size.z);
    const half =
      (foot
        ? Math.max(size.y * 0.55, (extent * 0.68 * h) / w)
        : Math.max(
            extent * framing,
            extent * Math.sin(pitch) * (drone ? 0.69 : 0.56),
            (extent * (drone ? 0.68 : 0.63) * h) / w,
          )) / zoom;
    Object.assign(camera, {
      left: (-half * w) / h,
      right: (half * w) / h,
      top: half,
      bottom: -half,
    });
    const rise =
      size.y *
      (foot
        ? 0.507 + 0.49 * Math.cos(pitch) * Math.max(0, 1 - 1 / zoom)
        : 0.48);
    camera.position.set(
      21 * Math.sin(angle) * Math.cos(pitch),
      rise + 21 * Math.sin(pitch),
      21 * Math.cos(angle) * Math.cos(pitch),
    );
    camera.lookAt(0, rise, 0);
    camera.updateProjectionMatrix();
    studio.setSize(w, h);
    studio.render(scene, camera);
  };
  const pointers = new Map<number, number[]>();
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  host.onpointerdown = (e) => {
    host.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  host.onpointermove = (e) => {
    const a = pointers.get(e.pointerId);
    if (!a) return;
    const d = pointers.size === 2 ? distance() : 0;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (d) zoom = clamp((zoom * distance()) / d, 0.75, 2.5);
    else {
      angle -= (e.clientX - a[0]) * 0.011;
      pitch = clamp(pitch + (e.clientY - a[1]) * 0.009, 0.025, 1.54);
    }
    render();
  };
  host.onpointercancel = host.onpointerup = (e) => pointers.delete(e.pointerId);
  host.onwheel = (e) => {
    e.preventDefault();
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.75, 2.5);
    render();
  };
  const observer = new ResizeObserver(render);
  observer.observe(host);
  render();
  return () => observer.disconnect();
}
const ratings = units.map((u) => {
  const guns = u.guns.map((id) => weapons[id]);
  return [
    Math.max(0, ...guns.map((g) => g.power)),
    u.mode === "strike"
      ? 0
      : Math.max(0, ...guns.map((g) => g.power / g.delay)),
    Math.max(0, ...guns.map((g) => g.range)),
    u.hp,
    u.armor,
    u.speed,
    u.sight,
    u.cost,
  ];
});
const metrics = [
  tr("最大威力"),
  tr("最大秒間火力"),
  tr("最大射程"),
  tr("耐久値"),
  tr("装甲"),
  tr("基本速度"),
  tr("索敵距離"),
  tr("編成コスト"),
].map((label, k) => ({
  label,
  unit: ["", " DPS", " m", "", "", " m/s", " m", ""][k],
  max: Math.max(...ratings.map((row) => row[k])),
  color:
    k < 3 ? "#ffbd73" : k < 5 ? "#91c9ff" : k < 7 ? "var(--mint)" : "#d4b6f9",
}));
function meter(i: number, k: number) {
  const m = metrics[k],
    v = ratings[i][k];
  if (k === 1 && units[i].mode === "strike")
    return `<span class="meter"></span><strong>${tr("単発")}</strong>`;
  return `<span class="meter" aria-hidden="true"><i style="width:${(v / m.max) * 100}%;background:${m.color}"></i></span><strong>${k === 1 ? v.toFixed(1) : v}${m.unit}</strong>`;
}
const note = `<p class="scaleNote">${tr("棒の長さは全機種の最高値と比較。DPSは全弾が当たった場合の1秒あたりのダメージで、敵の装甲を引く前の値です。")}</p>`;
const targets = [...units, transport];
export const fullCatalog = {
  models: units.map((_, id) => id),
  opponents: targets.map((_, id) => id),
};
type Catalog = typeof fullCatalog;
function galleryBar(i: number, count: number, compare = false) {
  return `<div class="galleryBar"><small>${tr("機体図鑑")}</small><button data-do="${compare ? "inspect" : "compare"}" data-i="${i}">${compare ? tr("機体詳細に戻る") : tr("全{count}種を比較", { count })}</button><button data-do="close" aria-label="${tr("閉じる")}">✕</button></div>`;
}
export function comparison(i: number, catalog: Catalog, k = 1) {
  const order = [...catalog.models].sort(
    (a, b) => (ratings[b][k] - ratings[a][k]) * (k === 7 ? -1 : 1),
  );
  const cell = (j: number) => (j === k ? 'class="metricSelected"' : "");
  return (
    galleryBar(i, catalog.models.length, true) +
    `<div class="sortBar"><b>${tr("性能比較")}</b><label>${tr("並び順")}<select id="sortMetric">${metrics.map((m, j) => `<option value="${j}" ${j === k ? "selected" : ""}>${tr(j === 7 ? "{metric}が低い順" : "{metric}が高い順", { metric: m.label })}</option>`).join("")}</select></label></div>
 <table class="comparison"><thead><tr><th>${tr("機体")}</th>${metrics.map((m, j) => `<th ${cell(j)}>${m.label}</th>`).join("")}</tr></thead><tbody>${order
   .map((id) => {
     const u = units[id];
     return `<tr class="${id === i ? "current" : ""}"><th scope="row"><button data-do="inspect" data-i="${id}">${insignia(u.mode)}<span>${u.name}<br><em>${u.model}</em></span></button></th>${metrics.map((_, j) => `<td ${cell(j)}>${meter(id, j)}</td>`).join("")}</tr>`;
   })
   .join("")}</tbody></table>${note}`
  );
}
function armament(i: number, target: number) {
  const enemy = targets[target];
  const guns = units[i].guns;
  const rows = guns.map((id) => {
    const gun = weapons[id];
    const stats = enemy ? gun.targets[enemy.mode] : gun;
    if (!stats)
      return `<tr class="unarmed"><th>${gun.name}</th><td colspan="4">${tr("使用不可")}</td></tr>`;
    const effect = enemy
      ? damage(stats.power, enemy.armor)
      : gun.targets.air || gun.targets.heli
        ? tr("可")
        : tr("不可");
    return `<tr><th>${gun.name}</th><td>${stats.power}</td><td>${units[i].mode === "strike" ? tr("1回") : gun.delay + tr(" 秒")}</td><td>${stats.range} m</td><td>${effect}</td></tr>`;
  });
  if (!guns.length)
    rows.push(
      `<tr class="unarmed"><th>${tr("支援")}</th><td colspan="4">${tr("非武装")}</td></tr>`,
    );
  if (guns.length <= 1)
    rows.push(
      `<tr class="unarmed"><th>${tr("副武器")}</th><td colspan="4">${tr("搭載なし")}</td></tr>`,
    );
  return `<thead><tr><th>${tr("武装")}</th><th>${tr("攻撃力")}</th><th>${tr("発射間隔")}</th><th>${tr("射程")}</th><th>${enemy ? tr("ダメージ") : tr("対空")}</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}
// All current loadouts assign at most one weapon to a given enemy class.
export function bindMatchup(
  host: HTMLElement,
  i: number,
  trial: { metres: number; shooterMoving: boolean; targetMoving: boolean },
) {
  const select = host.querySelector<HTMLSelectElement>("#opponent")!;
  const table = host.querySelector<HTMLElement>(".armament")!;
  const panel = host.querySelector<HTMLElement>(".forecast")!;
  const update = () => {
    if (!units[i].guns.length) {
      select.disabled = true;
      table.innerHTML = armament(i, -1);
      panel.innerHTML =
        units[i].mode === "air"
          ? `<div class="forecastEmpty"><b>${tr("自動観測　索敵")}${units[i].sight}m</b><span>${tr("命中率 ＋10ポイント（迫撃砲 ＋15）")}</span><span>${tr("機数を増やしても効果は同じです")}</span></div>`
          : `<div class="forecastEmpty"><b>${tr("自動妨害　半径180m")}</b><span>${tr("敵の偵察・攻撃ドローンの索敵を半減")}</span><span>${tr("ヘリ・味方は対象外")}</span></div>`;
      return;
    }
    const index = Number(select.value);
    const enemy = targets[index];
    table.innerHTML = armament(i, index);
    const id =
      enemy && units[i].guns.find((id) => weapons[id].targets[enemy.mode]);
    if (id === undefined) {
      panel.innerHTML = `<div class="forecastEmpty"><b>${enemy ? tr("この敵に使える武器はありません") : tr("攻撃対象を選ぶと命中率を確認できます")}</b><span>${tr("攻撃力 − 敵の装甲 ＝ 命中時のダメージ")}</span></div>`;
      return;
    }
    const stats = weapons[id].targets[enemy.mode]!;
    const amount = damage(stats.power, enemy.armor);
    if (units[i].mode === "strike") {
      panel.innerHTML = `<div class="forecastEmpty"><b>${tr("敵を指定して突入　1回限り")}</b><span>${tr("威力")} ${stats.power} ${tr("− 敵の装甲")} ${enemy.armor} ＝ ${amount} ${tr("ダメージ")}</span><span>${tr("敵まで")} ${stats.range}${tr("m以内で命中。撃墜されると不発")}</span></div>`;
      return;
    }
    const fixed = units[i].mode === "deploy";
    const loss = (n: number) => (n ? "−" + n : "±0");
    panel.innerHTML = `<div class="damageMath">
      <div>${tr("攻撃力")}<strong>${stats.power}</strong></div><span>−</span>
      <div>${tr("敵の装甲")}<strong>${enemy.armor}</strong></div><span>＝</span>
      <div>${tr("命中時のダメージ")}<strong>${amount}</strong></div>
      </div>
      <label class="shotDistance">${tr("距離")} <output id="metres" for="shotDistance"></output>
      <input id="shotDistance" type="range" min="0" max="${stats.range}" step="1" value="${Math.min(trial.metres, stats.range)}" aria-label="${tr("敵までの距離（m）")}">
      </label>
      <div class="motionOptions">
        <label><input id="shooterMoving" type="checkbox" ${fixed ? "disabled" : ""}>${fixed ? tr("停止後3秒で射撃") : `${tr("自機が移動中")} <span>${loss(weapons[id].shooterPenalty)}</span>`}</label>
        <label><input id="targetMoving" type="checkbox">${tr("敵が移動中")} <span>${loss(stats.targetPenalty)}</span></label>
      </div>
      <div class="hitStats"><span class="factors"></span><span>${tr("命中率")} <output id="hitChance" for="shotDistance shooterMoving targetMoving"></output></span></div>`;
    const slider = panel.querySelector<HTMLInputElement>("#shotDistance")!;
    const shooter = panel.querySelector<HTMLInputElement>("#shooterMoving")!;
    const target = panel.querySelector<HTMLInputElement>("#targetMoving")!;
    shooter.checked = !fixed && trial.shooterMoving;
    target.checked = trial.targetMoving;
    const preview = () => {
      const value = slider.valueAsNumber;
      const { base, affinity, penalty, chance } = accuracyAt(
        id,
        enemy.mode,
        value,
        { shooterMoving: shooter.checked, targetMoving: target.checked },
      )!;
      panel.querySelector("#metres")!.textContent = value + " m";
      panel.querySelector(".factors")!.textContent = tr(
        "基本 {base}%　相性 {sign}{affinity}　距離 −{penalty}",
        { base, sign: affinity > 0 ? "+" : "", affinity, penalty },
      );
      panel.querySelector("#hitChance")!.textContent = chance + "%";
    };
    slider.oninput = () => {
      trial.metres = slider.valueAsNumber;
      preview();
    };
    shooter.onchange = target.onchange = () => {
      if (!fixed) trial.shooterMoving = shooter.checked;
      trial.targetMoving = target.checked;
      preview();
    };
    preview();
  };
  select.onchange = update;
  update();
}
export function specifications(
  i: number,
  { models, opponents }: Catalog,
  target?: number,
) {
  const u = units[i];
  if (target === undefined) {
    const usable = (id: number) =>
      u.guns.some((gun) => weapons[gun].targets[targets[id].mode]);
    const preferred = u.mode === "aa" ? 6 : usable(1) ? 1 : 0;
    target = opponents.includes(preferred)
      ? preferred
      : (opponents.find(usable) ?? -1);
  }
  return ` <div class="modelName"><h2>${u.model}</h2><b>${insignia(u.mode)} ${u.name}</b></div><p class="modelDescription">${models.map((k) => `<span ${i === k ? "" : 'aria-hidden="true"'}>${units[k].description}</span>`).join("")}</p>
 ${metrics.map((m, k) => `<div class="rating">${m.label}${meter(i, k)}</div>`).join("")}
 <label class="matchup">${tr("攻撃対象")}<select id="opponent" data-target="${target}"><option value="-1">${u.guns.length ? tr("武器の最大値") : tr("非武装")}</option>${opponents.map((n) => `<option value="${n}" ${u.guns.length && n === target ? "selected" : ""}>${targets[n].name}　${tr("敵の装甲")} ${targets[n].armor}</option>`).join("")}</select></label>
 <table class="armament" aria-live="polite"></table>
 <div class="forecast"></div>
 <p class="scaleNote"><span ${u.guns.length ? "" : 'aria-hidden="true"'}>${tr("命中時は最低1、外れは0。支援を除いた基本値です。")}</span><span ${u.guns.length ? 'aria-hidden="true"' : ""}>${tr("支援効果は戦場で自動的に発動します。")}</span></p>`;
}
export function gallery(i: number, catalog: Catalog) {
  return (
    galleryBar(i, catalog.models.length) +
    `
 <div class="galleryBody"><div class="turntable"></div><div class="specs">${specifications(i, catalog)}</div></div>
 <div class="carousel">${catalog.models.map((k) => `<button class="${i === k ? "on" : ""}" data-do="inspect" data-i="${k}">${units[k].model}<span>${units[k].name}</span></button>`).join("")}</div>
 <div class="hint">${tr("ドラッグで回転　・　ホイール / ピンチで拡大")}</div>`
  );
}
// At strategic scales small fittings are subpixel. Batch the visible shells
// of each articulated part once and share their geometry across the fleet.
const tactical = new Map<string, T.Object3D>();
const paint = new T.MeshLambertMaterial({ vertexColors: true });
export function fieldModel(name: string, side: number) {
  const id = name + side;
  if (!tactical.has(id)) {
    const source = painted("LOD_" + name, side);
    const result = new T.Group();
    for (const part of source.children) {
      const pieces: T.BufferGeometry[] = [];
      part.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.updateMatrix();
        const geo = o.geometry.clone();
        if (o !== part) geo.applyMatrix4(o.matrix);
        const positions = geo.attributes.position,
          colors = new Float32Array(positions.count * 3);
        const c = o.material.color;
        for (let i = 0; i < positions.count; i++) c.toArray(colors, i * 3);
        geo.setAttribute("color", new T.BufferAttribute(colors, 3));
        geo.deleteAttribute("uv");
        pieces.push(geo);
      });
      const mesh = new T.Mesh(mergeGeometries(pieces), paint);
      mesh.name = part.name;
      mesh.position.copy(part.position);
      mesh.quaternion.copy(part.quaternion);
      result.add(mesh);
    }
    tactical.set(id, result);
  }
  return tactical.get(id)!.clone();
}
