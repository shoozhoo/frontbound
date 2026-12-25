import { assetRoot, tr } from "./i18n.ts";
import { streets } from "./pavement";
import { bridges } from "./bridges";
import { northernScenery } from "./northern-scenery";
import { waterworks, boardwalk } from "./waterworks";
import { harborSite, pier } from "./harbor";
import { valleySite, sawmill } from "./valley";
import { passShade, passRock, passWorks } from "./mountain-detail";
import { farmSite, farmBuildings, harvest, hedgerow } from "./farmland";
import { fields, yard } from "./rail-yard";
import { contours } from "./contours";
import {
  groundDetail,
  groundUniforms,
  meadowDetail,
  roadDetail,
} from "./ground-detail";
import { accessRoads, outpost } from "./outpost";
import { escarpment } from "./escarpment";
import { footpathCurve, noise, roads } from "./roadbed";
import * as T from "three";
import { center, clamp, step, type World } from "./world";
import type { Game } from "./game";

function canvas(n: number, h = n) {
  const el = document.createElement("canvas");
  el.width = n;
  el.height = h;
  return el.getContext("2d")!;
}
async function atlas(id: "terrain" | "conifers") {
  const img = new Image();
  const data = document.getElementById(id + "-data")?.textContent;
  img.src =
    data || assetRoot + (id === "terrain" ? "terrain.jpg" : "conifers.webp");
  await img.decode();
  const n = img.width / 2;
  return Array.from({ length: 4 }, (_, i) => {
    const ctx = canvas(n - 12);
    ctx.drawImage(img, -(i % 2) * n - 6, -Math.floor(i / 2) * n - 6);
    const map = new T.CanvasTexture(ctx.canvas);
    map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    return map;
  });
}
let micro: T.DataTexture;
let surfaces: T.CanvasTexture[],
  foliage: T.MeshBasicMaterial[],
  stone: T.MeshLambertMaterial;
export async function loadScenery() {
  const [base, trees] = await Promise.all([
    atlas("terrain"),
    atlas("conifers"),
  ]);
  surfaces = base;
  micro = groundDetail();
  stone = new T.MeshLambertMaterial({ map: base[1] });
  foliage = trees.map((map) => {
    const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.38 });
    // Anchor the trunk at the terrain sample while the crown faces the camera.
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace(
        "#include <project_vertex>",
        `
 vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
 mvPosition.xy+=(position.xy+vec2(0.,.47))*vec2(instanceMatrix[0].x,instanceMatrix[1].y*length(viewMatrix[1].xy));
 gl_Position=projectionMatrix*mvPosition;
 `,
      );
    };
    return mat;
  });
}

function bank(w: World, x: number, z: number) {
  return (
    step * w.shore(x / step - 0.5, z / step - 0.5) +
    (noise(x / 12, z / 12) - 0.5) * 8 +
    (noise(x / 3, z / 3) - 0.5) * 3
  );
}
function landscape(
  w: World,
  paint: HTMLCanvasElement,
  distances: Uint8Array,
  topo: { value: number },
  coarseTerrain: { value: boolean },
) {
  const { width, depth, grid, rows } = w;
  const routes = new T.DataTexture(
    distances,
    paint.width,
    paint.height,
    T.RGBAFormat,
  );
  routes.flipY = true;
  routes.minFilter = routes.magFilter = T.LinearFilter;
  routes.needsUpdate = true;
  // The mask stores signed distance to shore, exposed rock and meadow variation.
  const shadow = w.map.escarpment ? passShade(w) : undefined;
  const pixels = new Uint8Array(width * depth * 4);
  for (let z = 0, i = 0; z < depth; z++)
    for (let x = 0; x < width; x++) {
      const mottling =
        noise(x / 68, z / 68) * 0.65 + noise(x / 17, z / 17) * 0.35;
      pixels[i++] = clamp(128 + bank(w, x, z) * 3, 0, 255);
      pixels[i++] = clamp(
        (w.surface({ x, z }) - 13) * (shadow ? 0.49 : 6) +
          (mottling - 0.5) * 270,
        0,
        255,
      );
      pixels[i++] = mottling * 255;
      pixels[i++] = shadow
        ? 255 * shadow(x, z)
        : 255 * (noise(x / 93, z / 86) * 0.65 + noise(z / 30, x / 29) * 0.35);
    }
  const mask = new T.DataTexture(pixels, width, depth);
  mask.flipY = true;
  mask.magFilter = mask.minFilter = T.LinearFilter;
  mask.needsUpdate = true;
  const map = new T.CanvasTexture(paint);
  map.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshLambertMaterial({ map });
  mat.userData.mask = mask;
  mat.userData.routes = routes;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      topo,
      coarseTerrain,
      maskMap: { value: mask },
      routeDistances: { value: routes },
      microMap: { value: micro },
      mapMetres: { value: new T.Vector2(width, depth) },
      season: {
        value: new T.Vector2(w.map.estuary ? 1 : 0, w.map.winter ? 1 : 0),
      },
      fieldMap: { value: surfaces[w.map.winter ? 2 : 0] },
      granite: { value: surfaces[1] },
      riverMap: { value: surfaces[3] },
      tint: {
        value: new T.Vector3(
          ...(w.map.winter
            ? [0.86, 0.94, 1]
            : w.map.estuary
              ? [0.71, 0.82, 0.77]
              : [0.95, 0.96, 0.74]),
        ),
      },
    });
    const vary = "varying float groundHeight;\n";
    s.vertexShader =
      vary +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n groundHeight=position.z+5.;",
      );
    s.fragmentShader =
      vary +
      contours +
      groundUniforms +
      `uniform sampler2D maskMap,fieldMap,granite,riverMap;
 uniform vec3 tint; uniform vec2 season;
 ` +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `
 vec4 terrainData=texture2D(maskMap,vMapUv);
 vec3 mask=terrainData.rgb;
 float marsh=season.x, winter=season.y, patchiness=terrainData.a;
 vec2 groundUv=vMapUv*mapMetres/1024.;
 vec2 uv=groundUv+mask.b*.015;
 vec2 detail=mat2(.8,-.6,.6,.8)*groundUv;
 vec3 rock=mix(texture2D(granite,uv*8.).rgb,texture2D(granite,detail*32.).rgb,.37);
 float d=(mask.r-.502)*85.+(rock.r-.25)*4.;
 vec3 meadow=mix(texture2D(fieldMap,uv*6.).rgb,texture2D(fieldMap,detail*28.).rgb,.42)*tint;
 ${meadowDetail}
 meadow*=mix(vec3(.44,.63,.66),vec3(1.26,1.15,1.),mask.b);
 ${shadow ? "float castShade=patchiness;patchiness=mask.b;" : ""}
 float dry=smoothstep(.42,.79,patchiness+rock.r*.2);
 meadow*=mix(vec3(.74,.92,.82),vec3(1.22,1.05,.95),dry*(1.-winter));
 vec3 silt=vec3(.31,.218,.119)*(.68+rock.r+mask.b*.48);
 meadow=mix(meadow,silt,marsh*smoothstep(.57,.85,patchiness+rock.r*.32)*.64);
 vec3 land=mix(meadow,rock,smoothstep(.08,.86,mask.g+rock.r*.3));
 float shelf=5.+patchiness*10.+marsh*14.;
 float sand=smoothstep(.38,.8,patchiness+rock.g*.2+marsh*.28);
 vec3 gravel=mix(rock*.9,silt*1.3,sand);
 gravel=mix(gravel,meadow*.82,winter*.63);
 land=mix(gravel*mix(.51,1.,smoothstep(0.,5.,d)),land,smoothstep(1.,shelf,d+rock.r*5.));
 vec3 current=mix(texture2D(riverMap,uv*4.25).rgb,texture2D(riverMap,detail*17.).rgb,.39);
 vec3 water=current*vec3(.50,.62,.69)+vec3(.003,.02,.032);
 water=mix(water,vec3(.025,.095,.112)+current*.35,marsh);
 water=mix(water,vec3(.019,.06,.096)+current*vec3(.38,.4,.54),winter);
 float shallow=smoothstep(-shelf*1.65,1.,d);
 vec3 bottom=mix(vec3(.066,.28,.231),vec3(.18,.218,.13),marsh);
 water=mix(water,bottom+gravel*.3,shallow*(.58+patchiness*.38));
 water=mix(water,vec3(.48,.68,.73)+rock*.28,winter*smoothstep(-8.,0.,d+patchiness*6.+rock.r*4.-4.)*.81);
 float foam=1.-smoothstep(0.,1.6,abs(d+1.));
 water+=vec3(.35,.46,.45)*foam*(.18+rock.r)*(.95-marsh*.76);
 ${shadow ? passRock : ""}
 ${roadDetail}
 ${shadow ? "diffuseColor.rgb*=mix(vec3(1.),vec3(.65,.70,.79),castShade*(1.-glade*.72));" : ""}
 diffuseColor.rgb=reliefColour(diffuseColor.rgb,groundHeight,max(paint.a,smoothstep(.0,1.,d)));
 `,
      );
  };
  const geo = new T.PlaneGeometry(width, depth, grid, rows);
  w.elevations.forEach((h, i) => geo.attributes.position.setZ(i, h - 5));
  geo.computeVertexNormals();
  const ground = new T.Mesh(geo, mat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(width / 2, 5.15, depth / 2);
  return ground;
}

const box = new T.BoxGeometry(),
  rock = new T.DodecahedronGeometry(0.54, 1),
  farRock = new T.DodecahedronGeometry(0.54, 0),
  tree = new T.PlaneGeometry(),
  matte = new T.MeshLambertMaterial();
for (const shape of [rock, farRock]) {
  const pos = shape.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    pos.setXYZ(i, x + y * 0.29, y + noise(x * 5, z * 6) * 0.23, z);
    shape.attributes.uv.setXY(i, x + y * 0.4, z + y * 0.6);
  }
  shape.computeVertexNormals();
}
// Shared grass fan. Vertex tint keeps the roots dark even on sunlit banks.
const fan = new T.BufferGeometry(),
  straw = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true });
{
  const v: number[] = [],
    colors: number[] = [];
  const blades = 30;
  for (let i = 0; i < blades; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a),
      r = 0.38 * Math.sqrt(i / blades),
      half = 0.011 + 0.02 * noise(i, 7);
    v.push(
      x * r - z * half,
      -0.08,
      z * r + x * half,
      x * r + z * half,
      -0.08,
      z * r - x * half,
      x * r * 1.65 + 0.12,
      1.04 + 0.28 * noise(i, 12) - r * 1.45,
      z * r * 1.65,
    );
    colors.push(0.15, 0.18, 0.16, 0.25, 0.23, 0.19, 1.19, 1.14, 0.89);
  }
  fan.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  fan.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
}
export class Batch {
  parts = new Map<T.Material, Map<T.BufferGeometry, [T.Matrix4, T.Color][]>>();
  put(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: T.ColorRepresentation,
    geo: T.BufferGeometry = box,
    rotation = 0,
    material: T.Material = matte,
  ) {
    if (!this.parts.has(material)) this.parts.set(material, new Map());
    const shapes = this.parts.get(material)!;
    if (!shapes.has(geo)) shapes.set(geo, []);
    const m = new T.Matrix4()
      .makeRotationY(rotation)
      .scale(new T.Vector3(sx, sy, sz))
      .setPosition(x, y, z);
    shapes.get(geo)!.push([m, new T.Color(color)]);
    return m;
  }
  beam(a: number, b: number, x: number, y: number, z: number, color: string) {
    const m = this.put((a + x) / 2, (b + y) / 2, z, 1, 1, 1, color);
    m.makeRotationZ(-Math.atan2(x - a, y - b))
      .scale(new T.Vector3(0.65, Math.hypot(x - a, y - b), 0.8))
      .setPosition((a + x) / 2, (b + y) / 2, z);
  }
  group() {
    const group = new T.Group();
    for (const [material, parts] of this.parts)
      for (const [geo, items] of parts) {
        // Cull stands outside the orthographic viewport as a group.
        const regions = new Map<number, typeof items>();
        for (const item of items) {
          const e = item[0].elements,
            key =
              items.length < 350
                ? 0
                : Math.floor(e[12] / 256) + 8 * Math.floor(e[14] / 256);
          if (!regions.has(key)) regions.set(key, []);
          regions.get(key)!.push(item);
        }
        for (const local of regions.values()) {
          const mesh = new T.InstancedMesh(geo, material, local.length);
          local.forEach(([m, c], i) => {
            mesh.setMatrixAt(i, m);
            mesh.setColorAt(i, c);
          });
          group.add(mesh);
        }
      }
    return group;
  }
}

export function terrain({ world: w, mission }: Game) {
  // Keep the road texture within mobile canvas limits, with the same
  // metres per pixel on both axes. Fine grain is added in the shader.
  const { width, depth, grid } = w;
  const scale = Math.min(2, 2560 / Math.max(width, depth));
  const ctx = canvas(width * scale, depth * scale),
    batch = new Batch(),
    m = w.map;
  ctx.scale(scale, scale);
  let seed = 4791;
  const random = () =>
    ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const shade = (x: number, z: number, r: number, length: number) => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-0.64);
    ctx.scale(length, r);
    const soft = ctx.createRadialGradient(0, 0, 0.13, 0, 0, 1);
    soft.addColorStop(0, "#071625a8");
    soft.addColorStop(1, "#07162500");
    ctx.fillStyle = soft;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const { distances, footDistance } = roads(
    ctx,
    w,
    random,
    accessRoads(w, mission.zones),
  );
  if (mission.crossroads) harvest(ctx, w, batch, random);
  if (mission.railway) {
    yard(w, ctx, batch, distances);
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    fields(ctx);
    ctx.restore();
  }
  bridges(w, batch, ctx, surfaces[1]);
  if (mission.rescue || mission.finale?.code === "15B") passWorks(w, batch);
  if (mission.crossroads) farmBuildings(w, batch, mission.crossroads, ctx);
  if (mission.evacuation) sawmill(w, batch, ctx);
  if (mission.estuary) pier(w, batch, ctx);
  if (mission.polder || mission.finale?.code === "12A") boardwalk(w, batch);
  if (mission.finale?.code === "15A") {
    // Snow shed protecting the last length of road through the pass.
    const { x, z } = mission.zones[0];
    for (let i = 0; i < 6; i++) {
      const at = z + 32 + i * 8,
        y = w.surface({ x, z: at });
      for (const side of [-1, 1]) {
        batch.put(x + side * 9, y + 3, at, 2, 9, 3, "#888980");
        batch.put(x + side * 9, y + 7, at, 2.6, 1.3, 8, "#565958");
        batch.put(x + side * 7.9, y + 5, at, 0.3, 0.65, 1.65, "#ffdc87");
      }
      batch.put(x, y + 8, at, 22, 1.4, 8, "#939592");
      batch.put(x, y + 8.8, at, 21, 0.45, 8, "#e3edf4");
    }
  }
  if (mission.finale?.code === "14B") {
    // The old bridge abutments mark the missing crossing on both banks.
    for (const col of [29, 37]) {
      const { x, z } = w.center(29 * w.grid + col);
      const h = w.surface({ x, z });
      batch.put(x, h - 0.5, z, 14, 1.6, 15, "#797b76");
      for (let i = -5; i <= 5; i++)
        batch.put(x, h + 1, z + i, 1, 1.45, 1, i % 2 ? "#ae3e26" : "#f3dfa9");
    }
  }
  if (mission.north) northernScenery(w, batch, ctx);
  const posts = mission.zones.map((z) =>
    mission.polder
      ? waterworks(w, z, ctx, batch)
      : mission.estuary
        ? harborSite(w, z, ctx, batch)
        : mission.evacuation
          ? valleySite(w, z, ctx, batch)
          : mission.crossroads
            ? farmSite(w, z, ctx, batch)
            : z.post
              ? outpost(w, z, ctx)
              : undefined,
  );
  const facilities =
    (mission.rescue ?? mission.broadcast)?.landmarks.map((p) => ({
      ...p,
      ...center(p.cell),
    })) ?? [];
  for (const { x, z, label } of facilities) {
    const h = w.surface({ x, z });
    shade(x + 1.5, z - 1, 7, 11);
    if (label === tr("採石場")) {
      // Cut blocks beside the quarry haul road.
      for (let row = -1; row <= 1; row++)
        for (let column = -1; column <= 1; column++) {
          const a = x + column * 4,
            b = z + row * 4;
          batch.put(
            a,
            w.surface({ x: a, z: b }) + 0.75,
            b,
            3.6,
            2.8 + noise(a, b) * 2,
            3.1,
            row === 1 ? "#988c74" : "#b8ac98",
            box,
            0.07 * column,
          );
        }
      continue;
    }
    const roof = label === tr("検問所") ? "#414d50" : "#615a4a";
    batch.put(x, h - 0.3, z, 11, 2, 9, "#736b5e");
    batch.put(x, h + 2.3, z, 8, 3.5, 6, "#b4a98e");
    batch.put(x, h + 4.2, z, 9, 0.48, 7, roof);
    for (const side of [-1, 1]) {
      batch.put(x + side * 4, h + 2.62, z, 0.15, 1.1, 3.9, "#273639");
      for (const dz of [-0.7, 0.7])
        batch.put(
          x + side * 4.11,
          h + 2.62,
          z + dz,
          0.09,
          1.18,
          0.12,
          "#757269",
        );
      batch.put(x, h + 4.5, z + side * 3.43, 9, 0.22, 0.18, "#47483f");
    }
    for (const dx of [-2.5, 2.5])
      batch.put(x + dx, h + 2.6, z + 3, 1.9, 1.25, 0.18, "#1a3641");
    batch.put(x, h + 1.9, z + 3, 0.99, 2.4, 0.24, "#45392c");
    batch.put(x + 3, h + 5.6, z - 2, 0.13, 6, 0.13, "#333e43");
    if (label === tr("検問所")) {
      // A raised barrier leaves the road open to passing vehicles.
      for (const sign of [-1, 1]) {
        const a = x - 32 + sign * 6.7,
          base = w.surface({ x: a, z });
        batch.put(a, base + 1, z, 1, 2, 1, "#675746");
        for (let k = 0; k < 8; k++)
          batch.put(
            a,
            base + 2 + k * 0.68,
            z,
            0.26,
            0.68,
            0.33,
            k % 2 ? "#b13929" : "#f5ead7",
          );
      }
    }
  }
  const nearStation = (x: number, z: number) =>
    facilities.some((p) => Math.abs(x - p.x) < 9 && Math.abs(z - p.z) < 9) ||
    posts.some((p, i) => {
      if (!p) return false;
      const hq = mission.zones[i].headquarters;
      const vertical = p.base.rotation.y % Math.PI;
      return (
        Math.abs(x - p.base.position.x) < (hq ? 27 : vertical ? 10 : 17) &&
        Math.abs(z - p.base.position.z) < (hq ? 19 : vertical ? 17 : 10)
      );
    });
  const pine = (x: number, z: number, h: number) => {
    if (footDistance(x, z) < (m.escarpment ? 3.4 : 1.8)) return;
    if (
      m.escarpment &&
      Math.abs(w.surface({ x, z: z - 4 }) - w.surface({ x, z: z + 4 })) > 7
    )
      return;
    // Keep the trail visible beneath overhanging crowns at the default pitch.
    for (let offset = 2; offset < h * 0.85; offset += 2) {
      if (footDistance(x, z - offset) < 2.15) {
        h = Math.min(h, offset + 1 + noise(x, z) * 2);
        break;
      }
    }
    if (nearStation(x, z) || bank(w, x, z) < (m.estuary ? 9 : 2)) return;
    const variant = m.winter
      ? 2
      : random() < 0.045
        ? 3
        : random() < 0.68
          ? 0
          : 1;
    shade(x + h * 0.23, z - h * 0.17, h * 0.24, h * 0.64);
    const tone = 0.68 + random() * 0.37;
    batch.put(
      x,
      w.surface({ x, z }),
      z,
      h * (0.34 + random() * 0.16),
      h,
      1,
      m.winter
        ? new T.Color(tone * 0.9, tone, tone)
        : new T.Color(
            tone * (1.04 + 0.2 * noise(x * 0.14, z * 0.14)),
            tone,
            tone * 0.82,
          ),
      tree,
      0,
      foliage[variant],
    );
  };
  for (const t of w.tiles) {
    const x = (t.x + 0.5) * step,
      z = (t.z + 0.5) * step;
    if (t.cliff) {
      if (!t.rockFace) shade(x + 8, z - 7, 17, 25);
      for (let k = 0; k < 4; k++) {
        const a = random() * 6.28,
          dx = x + Math.sin(a) * 10,
          dz = z + Math.cos(a) * 10;
        const size = 1.5 + random() * 5;
        batch.put(
          dx,
          w.surface({ x: dx, z: dz }),
          dz,
          size,
          size * 0.56,
          size * 0.83,
          "#a99e8e",
          rock,
          a,
          stone,
        );
      }
    } else if (t.hedge) {
      hedgerow(w, batch, t, random, footDistance, shade);
    } else if (t.forest) {
      const dense = t.forest === 2;
      const trail =
        m.escarpment && t.z >= 31 && t.z <= 45 && t.x >= 27 && t.x <= 36;
      shade(x, z, trail ? 7 : dense ? 16 : 10, trail ? 8 : dense ? 17 : 12);
      const count = trail
          ? t.footpath
            ? 2
            : 4
          : (dense ? 7 : 2) + Math.floor(random() * 5),
        phase = random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = phase + i * 2.4 + random() * 0.85,
          r = Math.sqrt((i + 0.4) / count) * 10;
        pine(
          x + Math.cos(a) * r,
          z + Math.sin(a) * r,
          (trail ? 8 : dense ? 13 : 9) + random() * 7,
        );
      }
      if (!dense && random() < 0.36 && bank(w, x, z) > 10) {
        const a = random() * 6.28;
        batch.put(
          x,
          w.surface({ x, z }) + 0.45,
          z,
          5 + random() * 4,
          0.65,
          0.71,
          m.winter ? "#888985" : "#644939",
          box,
          a,
        );
        shade(x, z, 1.6, 3.3);
      }
    }
  }
  // Small isolated trees are scenery. Forest density follows the tactical map.
  const paths = ctx.getImageData(
    0,
    0,
    ctx.canvas.width,
    ctx.canvas.height,
  ).data;
  for (let i = 0; i < 14000; i++) {
    const x = random() * width,
      z = random() * depth,
      t = w.tiles[Math.floor(z / 16) * grid + Math.floor(x / 16)];
    const d = bank(w, x, z),
      y = w.surface({ x, z });
    if (
      nearStation(x, z) ||
      footDistance(x, z) < (mission.polder ? 7 : 1.25) ||
      t.road ||
      t.rail ||
      t.cliff ||
      t.forest ||
      t.trail ||
      d < -3 ||
      paths[
        4 * (Math.floor(x * scale) + ctx.canvas.width * Math.floor(z * scale)) +
          3
      ] > 95
    )
      continue;
    if (d < 6 || y > (m.escarpment ? 134 : 32) + random() * 35) {
      if (d >= 6 && random() > 0.27) continue;
      const size = d < 6 ? 2 + random() * 7 : 5 + random() * 19;
      shade(x, z, size * 0.62, size * 0.77);
      batch.put(
        x,
        y - 0.5,
        z,
        size,
        size * (0.35 + 0.6 * random()),
        size * 0.78,
        m.winter ? "#e9f3fc" : "#c6c3b7",
        rock,
        random() * 6,
        stone,
      );
      continue;
    }
    if (random() < 0.08 && noise(x / 70, z / 70) > 0.42)
      pine(x, z, 8 + random() * 7);
  }
  // Small patches span tile boundaries. Keep gravel, lanes and bridge decks clear.
  for (let i = 0; i < 19000; i++) {
    const x = random() * width,
      z = random() * depth,
      d = bank(w, x, z);
    if (d < -3 || (d < 2 && !m.estuary)) continue;
    const t = w.tiles[Math.floor(z / step) * grid + Math.floor(x / step)];
    if (
      nearStation(x, z) ||
      footDistance(x, z) < (mission.polder ? 3 : 1.25) ||
      t.cliff ||
      t.rail ||
      t.road ||
      paths[
        (Math.floor(x * scale) + ctx.canvas.width * Math.floor(z * scale)) * 4 +
          3
      ] > 100
    )
      continue;
    const reeds = m.estuary && d < 19;
    const cluster = noise(x / 21, z / 19);
    if (cluster < (reeds ? 0.32 : m.winter ? 0.84 : 0.72)) continue;
    if (!reeds && t.forest === 1) pine(x, z, 2 + random() * 3);
    const color = reeds
      ? cluster > 0.6
        ? "#cbb36b"
        : "#9b984f"
      : m.winter
        ? "#b6ad98"
        : cluster > 0.84
          ? "#c2af68"
          : "#8f9a52";
    for (let k = 0; k < (reeds ? 10 : 3); k++) {
      const X = x + (random() - 0.5) * 7,
        Z = z + (random() - 0.5) * 5,
        h = (reeds ? 1.75 : 0.52) * (0.75 + random() * 0.8);
      if (footDistance(X, Z) < 1.35) continue;
      batch.put(
        X,
        w.surface({ x: X, z: Z }) + 0.16,
        Z,
        reeds ? 2.5 : 1.24,
        h,
        reeds ? 2.5 : 1.24,
        color,
        fan,
        random() * 6.28,
        straw,
      );
    }
  }
  // Cluster low plants, leaf litter and exposed stones on the two banks.
  // Put them last so the random sequence for the surrounding forest is stable.
  for (const line of w.footpaths) {
    if (
      mission.polder ||
      mission.finale?.code === "12A" ||
      (m.id === 11 && line.some((p) => w.tiles[w.cell(p)].water))
    )
      continue;
    const curve = footpathCurve(line);
    for (const [i, p] of curve.entries()) {
      if (!i || i === curve.length - 1) continue;
      const prev = curve[i - 1];
      for (const side of [-1, 1]) {
        const lush = noise(p.x / 3 + side, p.z / 3 - side);
        const count = 1 + Math.floor(lush * 6);
        for (let j = 0; j < count; j++) {
          const r = side * (0.79 + random() ** 1.6 * 1.92);
          const x = p.x + (p.z - prev.z) * r + random() - 0.5;
          const z = p.z - (p.x - prev.x) * r + random() - 0.5;
          if (footDistance(x, z) < 0.72) continue;
          const y = w.surface({ x, z }) + 0.15;
          if (random() < (m.winter ? 0.39 : 0.2)) {
            const size = 0.1 + 0.45 * random() ** 2;
            batch.put(
              x,
              y,
              z,
              size,
              size * 0.65,
              size * 0.88,
              m.winter ? "#dbecfa" : "#ae9d7d",
              rock,
              random() * 6.28,
              stone,
            );
          } else {
            const h = (0.14 + lush * 0.34) * (0.63 + random() * 0.79);
            const colour = m.winter
              ? "#968671"
              : random() < 0.24
                ? "#aa813c"
                : lush > 0.52
                  ? "#70913f"
                  : "#a8ab53";
            batch.put(
              x,
              y,
              z,
              h * 1.91,
              h,
              h * 1.91,
              colour,
              fan,
              random() * 6.28,
              straw,
            );
          }
        }
      }
    }
  }
  const group = batch.group(),
    topo = { value: 0 },
    coarseTerrain = { value: false },
    ground = landscape(w, ctx.canvas, distances, topo, coarseTerrain);
  const rocks = group.children.filter(
    (obj): obj is T.InstancedMesh =>
      obj instanceof T.InstancedMesh && obj.geometry === rock,
  );
  // Reuse instance transforms, colours and materials for distant scenery.
  function motionDetail(coarse: boolean) {
    coarseTerrain.value = coarse;
    for (const mesh of rocks) mesh.geometry = coarse ? farRock : rock;
    fan.setDrawRange(0, coarse ? 9 * 3 : Infinity);
  }
  group.add(ground, escarpment(w, surfaces[1], surfaces[2], topo));
  for (const post of posts) if (post) group.add(post.base);
  return { group, ground, posts, topo, motionDetail };
}

// Bake a low-contrast relief map once. Reserve bright pixels for live markers.
export function relief(w: World, topo = false) {
  const { width, depth } = w;
  const c = canvas(192),
    img = c.createImageData(192, 192);
  for (let j = 0, i = 0; j < 192; j++)
    for (let k = 0; k < 192; k++) {
      const x = ((k + 0.5) * width) / 192,
        z = ((j + 0.5) * depth) / 192;
      const t = w.tiles[w.cell({ x, z })];
      const h = w.surface({ x, z }),
        slope = h - w.surface({ x: x - 6, z: z - 6 });
      const d = bank(w, x, z);
      const rgb =
        t.water && t.footpath
          ? [196, 157, 103]
          : t.road
            ? t.bridge
              ? [177, 124, 75]
              : [136, 140, 127]
            : t.cliff
              ? [145, 125, 102]
              : t.forest === 2
                ? [16, 44, 36]
                : t.forest
                  ? [37, 75, 51]
                  : d < 0
                    ? [29, 99, 130]
                    : d < 6
                      ? [103, 152, 143]
                      : w.map.winter
                        ? [118, 139, 151]
                        : w.map.hedges
                          ? [123, 107, 65]
                          : [68, 95, 73];
      const light =
        t.road || d < 0
          ? 0
          : clamp(
              h * 0.35 + slope * 4 + (noise(x / 38, z / 38) - 0.5) * 14,
              -24,
              29,
            );
      if (topo && d > 0 && !t.road) {
        const grade = clamp((h + t.cliff - 5) / 80, 0, 1);
        const elevation = [
          62 + grade * 168,
          126 + Math.sin(grade * Math.PI) * 42 - grade * 30,
          119 - grade * 65,
        ];
        for (let channel = 0; channel < 3; channel++)
          rgb[channel] = rgb[channel] * 0.23 + elevation[channel] * 0.77;
      }
      for (const channel of rgb) img.data[i++] = channel + light;
      img.data[i++] = 255;
    }
  c.putImageData(img, 0, 0);
  c.strokeStyle = w.map.winter ? "#706863" : "#9b885e";
  c.lineWidth = 2.1;
  c.lineJoin = c.lineCap = "round";
  for (const path of w.trails) {
    c.beginPath();
    for (const [x, z] of path)
      c.lineTo(((x + 0.5) * 192) / w.grid, ((z + 0.5) * 192) / w.rows);
    c.stroke();
  }
  c.strokeStyle = "#b4b4a8";
  c.beginPath();
  for (const path of streets(w)) {
    c.moveTo((path[0][0] * 192) / width, (path[0][1] * 192) / depth);
    for (const [x, z] of path) c.lineTo((x * 192) / width, (z * 192) / depth);
  }
  c.stroke();
  for (const track of w.rails) {
    c.strokeStyle = "#253237";
    c.lineWidth = 2.4;
    c.beginPath();
    for (const [x, z] of track)
      c.lineTo(((x + 0.5) * 192) / w.grid, ((z + 0.5) * 192) / w.rows);
    c.stroke();
    c.strokeStyle = "#eadab4";
    c.setLineDash([2, 2]);
    c.lineWidth = 1;
    c.stroke();
  }
  return c.canvas;
}
