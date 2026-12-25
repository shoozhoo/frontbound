import { tr } from "./i18n.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { step, type World } from "./world.ts";
import type { Mission } from "./missions.ts";

type Zone = Mission["zones"][number];
const cube = new T.BoxGeometry(),
  rod = new T.CylinderGeometry(0.5, 0.5, 1, 10);
const dish = new T.LatheGeometry(
  [
    new T.Vector2(0.01, 0),
    new T.Vector2(1, 0.12),
    new T.Vector2(2, 0.48),
    new T.Vector2(2.8, 1),
  ],
  24,
);
const axis = new T.Vector3(0, 1, 0);

// Feed the access road into the same gravel and rut mask as the through roads.
export function accessRoads(w: World, zones: Zone[]) {
  const roads: number[][][] = [];
  for (const z of zones) {
    if (!z.post || w.tiles[z.post[0]].water) continue;
    if (z.headquarters) continue; // Paved apron painted over the highway shoulder.
    const [a, b] = z.post.map(w.center);
    const x = (a.x + b.x) / 2,
      y = (a.z + b.z) / 2;
    const dx = a.x === b.x ? Math.sign(z.x - x) : 0;
    const dy = a.z === b.z ? Math.sign(z.z - y) : 0;
    // Only the checkpoint at the bridge needs a short apron.
    const checkpoint =
      w.map.estuary &&
      w.map.bridges.some((row) => row === w.tiles[w.cell(z)].z);
    const endX = checkpoint ? x + dx * 17 : z.x;
    const endY = checkpoint ? y + dy * 17 : z.z;
    const path = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        u = 1 - t,
        offset = u * (6 * u + 26 * t);
      path.push([
        (x + offset * dx + t * t * (endX - x)) / step - 0.5,
        (y + offset * dy + t * t * (endY - y)) / step - 0.5,
      ]);
    }
    roads.push(path);
  }
  return roads;
}

// Merge fixed fittings once. Only the flag material changes on capture.
export function outpost(w: World, zone: Zone, ctx: CanvasRenderingContext2D) {
  const site = zone.post!.map(w.center);
  const a = site[0],
    b = site.at(-1)!;
  const pier = w.tiles[zone.post![0]].water;
  const angle = zone.headquarters ? 0 : Math.atan2(a.z - b.z, b.x - a.x);
  const heights = site.flatMap((p) =>
    [-7, 7].flatMap((dx) =>
      [-7, 7].map((dz) => w.surface({ x: p.x + dx, z: p.z + dz })),
    ),
  );
  const floor = Math.max(...heights) + (pier ? 1.9 : 0.6);
  const base = new T.Group();
  base.position.set((a.x + b.x) / 2, floor, (a.z + b.z) / 2);
  base.rotation.y = angle;
  const parts: T.BufferGeometry[] = [];
  // Keep the bridge equipment below the capture-ring label.
  const lookout = zone.label === tr("監視所");
  const tiers = w.map.estuary || lookout ? 2 : 4,
    top = 0.9 + tiers * 4.8;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const approachX = zone.x - base.position.x,
    approachZ = zone.z - base.position.z;
  const gate = Math.sign(approachX * sin + approachZ * cos);
  const mast = zone.headquarters ? -18 : lookout ? 6 : -8;
  const steel = "#435158",
    edge = "#89979b",
    ivory = "#d5d5c7",
    dark = "#202d34",
    rust = "#bd5031",
    warning = "#cca153";
  const wall = w.map.winter
    ? "#8497a0"
    : pier
      ? "#be7834"
      : w.map.estuary
        ? "#a49165"
        : "#716f5b";
  const roof = w.map.winter ? "#d6e0e4" : "#889086";
  function part(
    shape: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    q?: T.Quaternion,
  ) {
    const g = shape.index ? shape.toNonIndexed() : shape.clone();
    g.deleteAttribute("uv");
    g.scale(sx, sy, sz);
    if (q) g.applyQuaternion(q);
    g.translate(x, y, z);
    const tint = new T.Color(color),
      rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    parts.push(g);
  }
  function box(
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) {
    part(cube, color, x, y, z, sx, sy, sz);
  }
  function strut(
    color: string,
    d: number,
    x: number,
    y: number,
    z: number,
    X: number,
    Y: number,
    Z: number,
  ) {
    const delta = new T.Vector3(X - x, Y - y, Z - z);
    part(
      rod,
      color,
      (x + X) / 2,
      (y + Y) / 2,
      (z + Z) / 2,
      d,
      delta.length(),
      d,
      new T.Quaternion().setFromUnitVectors(axis, delta.normalize()),
    );
  }
  function commandPost() {
    // A split-level operations building with an enclosed observation room.
    const snow = "#e0e8ed",
      concrete = "#89989a",
      blue = "#235570";
    ctx.save();
    ctx.translate(base.position.x, base.position.z);
    ctx.fillStyle = "#919a9b9c";
    ctx.beginPath();
    ctx.roundRect(-26, -18, 52, 36, 4);
    ctx.fill();
    ctx.fillStyle = "#0a182991";
    ctx.fillRect(-22, -17, 49, 31);
    ctx.fillRect(-8, -20, 32, 9);
    ctx.fillStyle = "#626b70e8";
    ctx.beginPath();
    ctx.moveTo(-5, 14);
    ctx.lineTo(5, 14);
    ctx.quadraticCurveTo(5, 31, 10, 34);
    ctx.lineTo(-10, 34);
    ctx.quadraticCurveTo(-5, 31, -5, 14);
    ctx.fill();
    ctx.fillStyle = "#e7e4cdbf";
    for (const side of [-1, 1]) ctx.fillRect(side * 4, 14, 0.25, 7);
    for (let i = -3; i <= 3; i++) ctx.fillRect(i * 1.35, 22, 0.86, 0.4);
    ctx.restore();
    box(steel, 0, -1, 0, 47.6, 1.9, 31.6);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++)
        box(
          (i + 2 * j) % 3 ? "#959e9e" : "#adb4b1",
          (i - 3.5) * 5.9,
          0,
          (j - 2.5) * 5.2,
          5.84,
          0.16,
          5.12,
        );
    // Interrupted blast walls leave the south gate and apron open.
    for (const side of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        box(concrete, side * 22.9, 0.94, i * 4.35, 1.1, 1.9, 4.26);
        box(snow, side * 22.9, 1.98, i * 4.35, 1.15, 0.2, 4.25);
      }
      for (let i = 0; i < 4; i++) {
        const x = side * (7 + i * 4.4);
        box(steel, x, 0.87, 14.9, 4.3, 1.7, 1.15);
        box(i % 2 ? snow : warning, x, 1.8, 14.9, 4.3, 0.16, 1.15);
      }
      for (const x of [5, 21]) {
        box(dark, x * side, 2, 14, 0.45, 4, 0.45);
        box(warning, x * side, 3.8, 14, 0.65, 0.65, 0.65);
      }
      box(ivory, side * 4, 0.12, 11, 0.22, 0.06, 9);
    }
    box(dark, 4, 1, -3, 31, 2, 17);
    box(concrete, 4, 4.6, -3, 30, 7.8, 16);
    for (const side of [-1, 1]) {
      for (const y of [3.3, 6.9]) {
        box(dark, 4, y, -3 + side * 8.03, 29, 1.95, 0.32);
        for (let i = 0; i < 12; i++)
          box(
            i % 5 ? "#486b7b" : "#dbc089",
            -9.2 + i * 2.4,
            y,
            -3 + side * 8.24,
            2.12,
            1.45,
            0.14,
          );
        box(steel, 4, y + 1.08, -3 + side * 8.4, 30, 0.35, 1.05);
      }
      for (let i = 0; i <= 6; i++)
        box(concrete, -10.4 + i * 4.8, 4.2, -3 + side * 8.51, 0.58, 8.2, 0.85);
      for (let i = 0; i < 6; i++)
        box(steel, 4 + side * 15.12, 4.5, -9 + i * 2.4, 0.46, 7.2, 0.56);
    }
    box(steel, 4, 8.64, -3, 31.4, 0.65, 17.6);
    box(snow, 4, 9.04, -3, 31.2, 0.26, 17.5);
    box(blue, 0, 3, 5.93, 6.35, 6, 2.6);
    box(dark, 0, 2.24, 7.32, 4.6, 4.48, 0.22);
    for (const side of [-1, 1])
      box("#668995", side * 1.04, 2.7, 7.46, 1.9, 2.8, 0.1);
    box(steel, 0, 5.37, 7.7, 8, 0.6, 4.1);
    box(snow, 0, 5.76, 7.7, 8, 0.2, 4.1);
    for (let i = 0; i < 3; i++)
      box(edge, 0, 0.16 + i * 0.19, 8.9 - i * 0.57, 5.8, 0.27, 0.6);
    // Raised lookout, roof parapets, radome and communications aerials.
    box(steel, 13, 10.4, -4, 10, 2.6, 12);
    box(dark, 13, 12.94, -4, 10.5, 2.7, 12.5);
    for (let i = 0; i < 5; i++)
      for (const s of [-1, 1]) {
        box("#6e99aa", 9 + i * 2, 12.98, -4 + s * 6.3, 1.8, 2.16, 0.18);
        box("#557789", 13 + s * 5.3, 12.98, -8.9 + i * 2.44, 0.16, 2.16, 2.15);
      }
    box(blue, 13, 14.38, -4, 11.7, 0.7, 13.5);
    box(snow, 13, 14.87, -4, 11.8, 0.38, 13.7);
    part(rod, steel, 13, 15.85, -4, 8, 1.55, 8);
    part(rod, rust, 13, 16.55, -4, 8.1, 0.45, 8.1);
    part(new T.IcosahedronGeometry(4, 2), ivory, 13, 17.25, -4, 1, 1, 1);
    for (const x of [-10, -7, 6]) {
      box(steel, x, 9.75, -10, 1.1, 1.25, 1.2);
      strut(steel, 0.21, x, 10, -10, x, 17, -10);
      box(rust, x, 17, -10, 0.29, 0.78, 0.29);
    }
    for (const x of [-18, 16]) {
      for (const z of [7.4, 11.2]) {
        box(blue, x, 1.42, z, 7, 2.7, 3.2);
        for (let i = 0; i < 10; i++)
          box(steel, x - 3 + i * 0.66, 1.42, z, 0.15, 2.7, 3.35);
        box(snow, x, 2.86, z, 7, 0.17, 3.25);
      }
    }
    const sign = document.createElement("canvas");
    sign.width = 512;
    sign.height = 320;
    const ink = sign.getContext("2d")!;
    ink.fillStyle = "#193b50";
    ink.fillRect(0, 0, 512, 320);
    ink.strokeStyle = "#7aebda";
    ink.lineWidth = 10;
    ink.strokeRect(15, 15, 482, 290);
    ink.fillStyle = "#f2fffe";
    ink.font = "900 230px Arial, sans-serif";
    ink.textAlign = "center";
    ink.fillText("HQ", 256, 235, 430);
    const map = new T.CanvasTexture(sign);
    map.colorSpace = T.SRGBColorSpace;
    const plate = new T.Mesh(
      new T.PlaneGeometry(15, 10),
      new T.MeshBasicMaterial({ map }),
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(-1, 9.22, -2);
    base.add(plate);
  }
  function relay() {
    // Gravel turnout and contact shadows on the same ground map as the roads.
    ctx.save();
    ctx.translate(base.position.x, base.position.z);
    ctx.rotate(-angle);
    if (!pier) {
      ctx.fillStyle = w.map.winter ? "#97a5a780" : "#9486719a";
      ctx.beginPath();
      ctx.roundRect(-17, -9, 34, 18, 3);
      ctx.fill();
    }
    ctx.fillStyle = "#0e182283";
    ctx.fillRect(-15, -8, 32, 15);
    ctx.fillStyle = "#0918224d";
    ctx.fillRect(-10, -4, 9, 8);
    ctx.restore();
    const depth = floor - Math.min(...heights) + 0.5;
    if (pier) {
      for (const x of [-13, 0, 13])
        for (const z of [-5, 5]) box(steel, x, -2, z, 2, 4, 2);
      // A catwalk joins the raised deck to the bridge truss.
      box(edge, 0, -0.4, 15.3, 3.2, 0.7, 17);
      for (const side of [-1, 1]) {
        box(warning, 1.52 * side, 1, 15.3, 0.12, 0.14, 17);
        for (const z of [7.2, 11.2, 15.3, 19.4, 23.6])
          box(steel, 1.52 * side, 0.5, z, 0.15, 1.2, 0.15);
      }
    } else {
      box("#545950", 0, -depth / 2 - 0.22, 0, 29.7, depth, 13.5);
      const drop =
        floor -
        w.surface({
          x: base.position.x + gate * sin * 10,
          z: base.position.z + gate * cos * 10,
        });
      const count = Math.min(10, Math.ceil(drop / 0.35));
      for (let i = 0; i < count; i++)
        box(
          edge,
          0,
          -0.2 - (i * drop) / count,
          gate * (7.15 + i * 0.45),
          3.8,
          0.4,
          0.5,
        );
      if (count > 1)
        for (const sign of [-1, 1]) {
          const end = gate * (7 + count * 0.45);
          strut(
            warning,
            0.15,
            sign * 1.8,
            1,
            gate * 7,
            sign * 1.8,
            1 - drop,
            end,
          );
          box(steel, sign * 1.8, 0.5, gate * 7, 0.16, 1, 0.16);
          box(steel, sign * 1.8, 0.5 - drop, end, 0.16, 1, 0.16);
        }
    }
    box(steel, 0, -0.4, 0, 30, 0.65, 14);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++)
        box(
          (i + j) % 3 === 0 ? "#908f83" : "#99998f",
          i * 5 - 12.5,
          -0.08,
          (j - 1) * 4.65,
          4.91,
          0.2,
          4.56,
        );
    if (!lookout)
      for (const s of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
          const x = i * 4.1;
          if (!i) continue;
          box(edge, x, 0.5, s * 6.65, 3.9, 1, 0.65);
          box(i % 2 ? warning : ivory, x, 1.02, s * 6.65, 3.65, 0.06, 0.48);
        }
        for (let j = -3; j <= 3; j++)
          box(
            j % 2 ? dark : warning,
            14.55 * s,
            0.08,
            j * 1.8,
            0.64,
            0.12,
            1.8,
          );
      }
    if (lookout) {
      // Concrete observation room, continuous glazing and a fenced terrace.
      box("#68685e", 5, 0.36, 0, 13, 0.74, 8.7);
      box("#908d7e", 5, 3.07, 0, 12.3, 4.95, 8);
      box(dark, 5, 3.65, 0, 12.48, 1.94, 8.18);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++)
          box(
            i === 2 || i === 5 ? "#e0b16e" : "#635c4c",
            0.05 + i * 1.65,
            3.68,
            s * 4.13,
            1.49,
            1.53,
            0.12,
          );
        for (let i = 0; i < 5; i++)
          box(
            i % 3 ? "#514e43" : "#d6a765",
            5 + s * 6.29,
            3.68,
            (i - 2) * 1.46,
            0.12,
            1.53,
            1.31,
          );
        for (const t of [-1, 1])
          box("#77776d", 5 + s * 6, 3.12, t * 3.95, 0.55, 5, 0.55);
        box(steel, 5, 2.65, s * 4.16, 12.8, 0.15, 0.54);
        box(steel, 5 + s * 6.28, 2.65, 0, 0.54, 0.15, 8.7);
        box("#696960", 5, 6.24, s * 4.52, 13.9, 0.58, 0.2);
        box("#696960", 5 + s * 6.85, 6.24, 0, 0.2, 0.58, 9);
        for (const y of [0.65, 1.35])
          box(dark, -7.3, y, s * 5.86, 12.6, 0.09, 0.09);
        for (let j = 0; j <= 6; j++)
          box(dark, -13.6 + j * 2.1, 0.69, s * 5.86, 0.11, 1.42, 0.11);
      }
      box(steel, 5, 5.5, 0, 14, 0.6, 9.4);
      box("#656962", 5, 5.9, 0, 13.9, 0.28, 9.25);
      // Slab seams, cable runs, service hatch and the drain at the eaves.
      for (let i = 0; i < 8; i++) {
        box(
          ["#74766d", "#7c7c72", "#77786d"][i % 3],
          i * 1.68 - 0.88,
          6.05,
          0,
          1.64,
          0.04,
          8.83,
        );
      }
      for (const s of [-1, 1]) {
        for (let j = 0; j < 6; j++)
          box(
            j % 2 ? "#817f73" : "#8a8879",
            j * 1.95 + 0.13,
            1.62,
            s * 4.03,
            1.88,
            1.73,
            0.09,
          );
        strut(steel, 0.14, 10.52, 0.72, s * 4.34, 10.52, 5.48, s * 4.34);
        box(dark, 6, 6.12, s * 0.93, 6.2, 0.13, 0.12);
        for (const x of [4, 6, 8])
          box(steel, x, 6.22, s * 0.93, 0.1, 0.1, 0.34);
      }
      box(steel, 1, 6.14, -1.7, 2.8, 0.18, 2.2);
      box("#929086", 1, 6.28, -1.7, 2.59, 0.14, 2.02);
      for (let i = 0; i < 5; i++)
        box(dark, 1, 6.36, -2.25 + i * 0.25, 1.96, 0.03, 0.094);
      for (const x of [9.1, 9.8]) {
        box(steel, x, 6.52, 0, 0.64, 0.93, 1.54);
        strut(dark, 0.075, x, 6.9, 0, x, 10 + 0.48 * (x - 9), 0);
      }
      box(dark, -1.24, 1.31, 0, 0.27, 2.61, 1.58);
      box(steel, -1.43, 1.27, 0, 0.12, 2.41, 1.36);
      for (const y of [0.65, 1.35]) box(dark, -13.6, y, 0, 0.09, 0.09, 11.8);
      for (let i = -2; i <= 2; i++)
        box(dark, -13.6, 0.69, i * 2, 0.11, 1.42, 0.11);
      for (const x of [0, 10]) {
        strut(dark, 0.16, x, 6, 3.9, x, 7.34, 3.9);
        box(dark, x, 7.35, 3.9, 1.13, 0.64, 0.54);
        box(ivory, x, 7.35, 4.18, 0.94, 0.47, 0.06);
      }
      return;
    }
    // Ribbed field shelter, recessed windows, personnel door and roof vents.
    box(dark, 6, 0.32, 0, 13.4, 0.62, 8.7);
    box(wall, 6, 2.74, 0, 12.8, 4.6, 8);
    for (let i = 0; i <= 16; i++) {
      const x = -0.4 + i * 0.8;
      box(wall, x, 2.7, 0, 0.15, 4.6, 8.24);
    }
    for (const x of [0, 12]) {
      box(steel, x, 2.75, 0, 0.4, 4.7, 8.5);
      for (let i = 0; i < 4; i++)
        box(dark, x === 0 ? -0.44 : 12.44, 1.7 + i * 0.38, 0, 0.18, 0.23, 4.8);
    }
    for (const s of [-1, 1]) {
      box(dark, 4, 3, s * 4.18, 6.7, 1.7, 0.22);
      for (const x of [2, 4, 6])
        box("#61858b", x, 3.14, s * 4.31, 1.76, 1, 0.08);
      box(steel, 4, 4, s * 4.55, 7, 0.18, 1);
      box(dark, 10, 2, s * 4.15, 2.3, 3.7, 0.23);
      box(roof, 10, 2, s * 4.3, 1.85, 3.35, 0.1);
      box(warning, 10, 3, s * 4.39, 1.7, 0.26, 0.1);
      box(steel, 10, 0.25, s * 4.85, 2.8, 0.5, 1.2);
    }
    box(steel, 6, 5, 0, 13.6, 0.5, 8.9);
    box(roof, 6, 5.35, 0, 13.3, 0.25, 8.6);
    for (let i = 0; i < 15; i++) box(roof, i * 0.9, 5.52, 0, 0.16, 0.12, 8.6);
    for (const x of [8.5, 11]) {
      box(steel, x, 5.95, -1.7, 2.2, 0.85, 2.65);
      for (let i = 0; i < 6; i++)
        box(dark, x, 6.39, -2.6 + i * 0.36, 1.75, 0.06, 0.18);
    }
    if (zone.label === "A") {
      // Weatherproof radome on the western relay.
      part(rod, steel, 3.65, 6.34, 0, 6.5, 1.7, 6.5);
      part(new T.IcosahedronGeometry(3.35, 2), ivory, 3.65, 7.5, 0, 1, 1, 1);
      part(rod, rust, 3.65, 7.34, 0, 6.84, 0.35, 6.84);
    } else if (zone.label === "C") {
      // Directional panel and paired aerials on the eastern relay.
      box(dark, 4, 7, 0, 1.6, 3.6, 1.6);
      box(steel, 4, 9, 0, 7.5, 3.7, 1.2);
      for (let j = 0; j < 8; j++)
        box("#85a3aa", 0.85 + j * 0.9, 9, 0, 0.74, 3.25, 1.36);
      for (const x of [1, 7]) strut(ivory, 0.16, x, 10, 0, x, 13, 0);
    } else {
      // Parabolic receiver with feed suspended over its bowl.
      const mount = new T.Vector3(3.65, 7.1, 0);
      const normal = new T.Vector3(-0.23, 0.74, 0.62).normalize();
      const q = new T.Quaternion().setFromUnitVectors(axis, normal);
      box(steel, mount.x, 6.35, 0, 1.45, 2, 1.45);
      part(dish, ivory, mount.x, mount.y, 0, 1, 1, 1, q);
      const feed = mount.clone().addScaledVector(normal, 3.1);
      for (let i = 0; i < 3; i++) {
        const v = new T.Vector3(
          2.6 * Math.cos(i * 2.094),
          0.93,
          2.6 * Math.sin(i * 2.094),
        )
          .applyQuaternion(q)
          .add(mount);
        strut(steel, 0.1, v.x, v.y, v.z, feed.x, feed.y, feed.z);
      }
      part(rod, dark, feed.x, feed.y, feed.z, 0.54, 0.74, 0.54, q);
    }
  }
  if (zone.headquarters) commandPost();
  else relay();
  // Project the mast shadow along the map's key light.
  ctx.save();
  ctx.translate(base.position.x + mast * cos, base.position.z - mast * sin);
  ctx.strokeStyle = "#08182765";
  ctx.lineWidth = 0.7;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-2 * side, -2.6 * side);
    ctx.lineTo(top * 0.5 - 0.8 * side, -top * 0.375 - 1.1 * side);
    ctx.lineTo((top + 10) * 0.5, -(top + 10) * 0.375);
    ctx.stroke();
  }
  ctx.restore();
  // Build the lookout aerial on the roof using the same local tower geometry.
  const towerStart = parts.length;
  // Four tapering lattice faces share the same corner posts.
  box(steel, mast, 0.45, 0, 7.5, 0.9, 7.5);
  for (let k = 0; k < tiers; k++) {
    const y = 0.9 + k * 4.8,
      Y = y + 4.8,
      r = 3 - k * (2 / tiers),
      R = r - 2 / tiers,
      tone = lookout ? steel : k % 2 ? rust : ivory;
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        strut(tone, 0.48, mast + s * r, y, t * r, mast + s * R, Y, t * R);
        strut(tone, 0.23, mast + s * r, y, t * r, mast - s * R, Y, t * R);
        strut(tone, 0.23, mast + s * r, y, t * r, mast + s * R, Y, -t * R);
      }
      box(steel, mast, y, s * r, 2 * r, 0.32, 0.34);
      box(steel, mast + s * r, y, 0, 0.34, 0.32, 2 * r);
    }
  }
  box(steel, mast, top + 0.1, 0, 4.6, 0.65, 4.6);
  for (const s of [-1, 1]) {
    box(ivory, mast + s * 2, top + 1.7, 0, 0.68, 3, 1.1);
    box(dark, mast, top + 1.7, s * 2, 1, 2.7, 0.68);
  }
  strut(steel, 0.42, mast, top, 0, mast, top + 10.9, 0);
  part(rod, "#ff5226", mast, top + 11.15, 0, 0.86, 0.8, 0.86);
  if (lookout) {
    for (const g of parts.slice(towerStart))
      g.translate(-mast, 0, 0).scale(0.39, 0.69, 0.39).translate(mast, 6, 0);
  } else if (!zone.headquarters)
    for (const x of [-13, -3]) {
      box(wall, x, 1.14, 4.4, 2.6, 2.2, 2.8);
      for (const dx of [-0.85, 0.85])
        box(dark, x + dx, 1.19, 4.4, 0.2, 2.22, 2.83);
    }
  const hardware = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  base.add(hardware);
  const flag = siteFlag(
    zone.headquarters ? "HQ" : zone.label === tr("送信所") ? "FM" : zone.label,
  );
  flag.position.set(mast, lookout ? 6 + (top + 8.4) * 0.69 : top + 8.4, 0);
  flag.rotation.y = -angle + 0.16;
  base.add(flag);
  return { base, flag: flag.material };
}
export function siteFlag(label: string) {
  // Printed, folded fabric. Keep the wind direction consistent across sites.
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 144;
  const ink = canvas.getContext("2d")!;
  ink.fillStyle = "white";
  ink.fillRect(0, 0, 256, 144);
  ink.fillStyle = "#162329";
  ink.fillRect(0, 0, 13, 144);
  ink.font = "900 132px Arial";
  ink.fillText(label, 24, 120, 115);
  for (const x of [151, 190]) {
    ink.beginPath();
    ink.moveTo(x, 27);
    ink.lineTo(x + 20, 27);
    ink.lineTo(x + 53, 72);
    ink.lineTo(x + 20, 117);
    ink.lineTo(x, 117);
    ink.lineTo(x + 33, 72);
    ink.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const fabric = new T.PlaneGeometry(10, 5.6, 24, 6);
  const attr = fabric.attributes.position;
  for (let i = 0; i < attr.count; i++) {
    const x = attr.getX(i) + 5,
      y = attr.getY(i);
    attr.setXYZ(
      i,
      x,
      y - 0.1 * x + 0.23 * Math.sin(x),
      0.72 * Math.sin(x * 1.1 + y * 0.12) * Math.min(1, x / 3) - y * 0.52,
    );
  }
  fabric.computeVertexNormals();
  const flag = new T.Mesh(
    fabric,
    new T.MeshBasicMaterial({ map, side: T.DoubleSide }),
  );
  flag.scale.setScalar(0.44);
  return flag;
}
