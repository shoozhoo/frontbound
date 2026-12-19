import { assembly, type Part } from "./assembly";
import * as T from "three";
import { center, grid, step, type World } from "./world";
import type { Batch } from "./terrain";
import type { Mission } from "./missions";
import type { Crossroads } from "./crossroads";
import { siteFlag } from "./outpost";
import { noise } from "./roadbed";

// The headlands follow field boundaries. Alternate the harvesting direction,
// leaving paired wheel tracks, windrows and small groups of round bales.
export function harvest(
  c: CanvasRenderingContext2D,
  w: World,
  b: Batch,
  random: () => number,
) {
  const straw = new T.CylinderGeometry(0.77, 0.77, 1.35, 12).rotateZ(
    Math.PI / 2,
  );
  const colours = [
    "#b9803ca3",
    "#e5b450b5",
    "#ab834e9e",
    "#cf9f4fb5",
    "#868e4899",
    "#d4b26aaf",
  ];
  c.save();
  c.globalCompositeOperation = "destination-over";
  for (const [z0, z1, ...ends] of [
    [0, 11, 4, 14, 22, 29, 39, 51, 60],
    [12, 16, 4, 14, 22, 29, 39, 51, 60],
    [17, 25, 5, 12, 21, 30, 39, 51, 60],
    [25, 31, 2, 11, 21, 31, 39, 51, 60],
    [33, 39, 0, 11, 20, 34, 40, 52, 60],
    [39, 47, 0, 10, 20, 35, 40, 52, 60],
    [47, 58, 0, 19, 29, 36, 41, 53, 63],
    [58, 64, 16, 29, 37, 41, 53, 64],
  ]) {
    for (let j = 1; j < ends.length; j++) {
      const x0 = ends[j - 1],
        x1 = ends[j];
      const dx = (x1 - x0) * step - 9,
        dz = (z1 - z0) * step - 10;
      c.save();
      c.translate((x0 + x1 + 1) * 8, (z0 + z1 + 1) * 8);
      const turn = random() > 0.55;
      const a = (turn ? dz : dx) / 2,
        d = (turn ? dx : dz) / 2;
      c.rotate(turn ? Math.PI / 2 : 0);
      c.beginPath();
      c.roundRect(-a, -d, a * 2, d * 2, 4);
      c.clip();
      c.save();
      const skew = (random() - 0.5) * 0.23;
      c.transform(1, 0, skew, 1, 0, 0);
      for (let i = -a - 24; i < a + 24; i += 2.2) {
        c.fillStyle = random() > 0.5 ? "#fff3c324" : "#51330b27";
        c.fillRect(i, -d + 3, 0.9, 2 * d - 6);
        if (Math.round((i + a) / 2.2) % 6 === 0) {
          c.fillStyle = "#56341139";
          for (const offset of [-1, 1])
            c.fillRect(i + offset, -d + 1, 0.5, 2 * d - 2);
        }
      }
      c.restore();
      // Uneven straw and tire loops at the edges of the harvested strips.
      for (let side of [-1, 1]) {
        for (let k = -a + 9; k < a - 10; k += 16) {
          c.beginPath();
          c.ellipse(
            k,
            side * (d - 9),
            7,
            6,
            0,
            side > 0 ? 0 : Math.PI,
            side > 0 ? Math.PI : 2 * Math.PI,
          );
          c.lineWidth = 0.7;
          c.strokeStyle = "#64441430";
          c.stroke();
        }
      }
      for (let k = 0; k < 5; k++) {
        c.fillStyle = "#46301321";
        c.fillRect(-a, -d + random() * 2 * d, 2 * a, 1.2);
      }
      c.strokeStyle = "#59452650";
      c.lineWidth = 1.5;
      c.strokeRect(-a + 3, -d + 3, 2 * a - 6, 2 * d - 6);
      const gradient = c.createLinearGradient(-a, -d, a, d);
      gradient.addColorStop(0, "#30210336");
      gradient.addColorStop(0.65, "#f1cf7510");
      gradient.addColorStop(1, "#967a3a33");
      c.fillStyle = gradient;
      c.fillRect(-a, -d, 2 * a, 2 * d);
      c.fillStyle = colours[Math.floor(random() * colours.length)];
      c.fillRect(-a, -d, 2 * a, 2 * d);
      c.restore();
      if (random() < 0.55)
        for (let k = 0; k < 12; k++) {
          const x = (x0 + 1 + random() * (x1 - x0 - 1)) * step,
            z = (z0 + 1 + random() * (z1 - z0 - 1)) * step;
          const i = Math.floor(z / step) * 64 + Math.floor(x / step),
            t = w.tiles[i];
          if (!t || t.road || t.forest || t.trail || w.stations.has(i))
            continue;
          b.put(
            x,
            w.surface({ x, z }) + 0.75,
            z,
            1,
            1,
            1,
            "#d4ab62",
            straw,
            turn ? Math.PI / 2 : 0,
          );
        }
    }
  }
  c.restore();
}

// A low dome lets the crown catch light from the same sun as the other
// scenery. The cutout breaks up the outline even at very close zoom.
const crown = new T.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2);
const vertices = crown.attributes.position;
for (let i = 0; i < vertices.count; i++) {
  const r = Math.hypot(vertices.getX(i), vertices.getZ(i));
  vertices.setY(i, Math.max(0, 1 - 3.6 * r * r + 0.26 * (noise(i, 29) - 0.5)));
}
crown.computeVertexNormals();

function hedgeMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!;
  let seed = 678;
  const random = () =>
    ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  // Build a single mipmapped canopy from overlapping sprays of leaves.
  // Place the outer sprays first so the sunlit centre overlaps them.
  c.fillStyle = "#354937";
  c.beginPath();
  c.arc(128, 128, 92, 0, Math.PI * 2);
  c.fill();
  for (let k = 0; k < 168; k++) {
    const angle = k * 2.4;
    const r = Math.sqrt(1 - k / 168) * (90 + random() * 15);
    const x = 128 + r * Math.cos(angle),
      y = 128 + r * Math.sin(angle);
    const size = 8 + random() * 17;
    const tone = 0.74 + random() * 0.49 - r * 0.0021;
    c.fillStyle = "#0c1e14a6";
    c.beginPath();
    c.arc(x + 3, y - 2, size * 0.92, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 65; i++) {
      const a = random() * Math.PI * 2,
        d = Math.sqrt(1 - i / 65) * size;
      const light = Math.floor(
        tone * (0.4 + random() * 0.8 + (0.38 * i) / 65) * 230,
      );
      c.fillStyle = `rgb(${light},${light},${light * 0.84})`;
      c.beginPath();
      c.ellipse(
        x + d * Math.cos(a),
        y + d * Math.sin(a),
        1.1 + random() * 2.2,
        1 + random(),
        a,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshLambertMaterial({
    map,
    alphaTest: 0.43,
    side: T.DoubleSide,
  });
}
let leaves: T.MeshLambertMaterial;

export function hedgerow(
  w: World,
  b: Batch,
  tile: World["tiles"][number],
  random: () => number,
  footDistance: (x: number, z: number) => number,
  shade: (x: number, z: number, r: number, length: number) => void,
) {
  leaves ??= hedgeMaterial();
  const x = (tile.x + 0.5) * step,
    z = (tile.z + 0.5) * step;
  const alongX = tile.hedge![1] === tile.hedge![3];
  const clump = (
    u: number,
    v: number,
    wide: number,
    height: number,
    tint: string,
  ) => {
    const dx = x + (alongX ? u : v),
      dz = z + (alongX ? v : u);
    // The footpath is a narrow opening, not a gap for vehicles.
    const clearance = footDistance(dx, dz);
    if (clearance < 1.6) return;
    if (clearance < 255 / 64) wide = Math.min(wide, 2.1 * (clearance - 0.9));
    shade(dx + height * 0.42, dz - height * 0.31, wide * 0.62, wide * 0.87);
    b.put(
      dx,
      w.surface({ x: dx, z: dz }) + 0.08,
      dz,
      wide,
      height,
      wide * 0.93,
      tint,
      crown,
      random() * Math.PI * 2,
      leaves,
    );
  };
  // Dark brambles on both sides give the hedge a continuous silhouette
  // against the field margins. Leave the vehicle gaps between tiles clear.
  for (const side of [-1, 1]) {
    for (const u of [-5.2, 0, 5.2]) {
      clump(
        u + random() * 1.55 - 0.775,
        side * (2.1 + random() * 2),
        4.25 + random() * 2.55,
        1.4 + random() * 1.65,
        random() < 0.3 ? "#4e6c36" : "#28543b",
      );
    }
    // At a T or + junction the tile stores only the first hedge. Fill
    // the missing half-row up to its neighbour, never across an opening.
    const neighbour =
      w.tiles[
        (tile.z + (alongX ? side : 0)) * grid + tile.x + (alongX ? 0 : side)
      ];
    if (neighbour?.hedge && Math.abs(tile.x - neighbour.x) <= 1) {
      clump(0, side * 5.7, 7.7, 4.1, "#548341");
    }
  }
  for (const u of [-6, -2, 2, 6]) {
    const tall = random() < 0.12;
    const tint = tall ? "#87a54a" : random() < 0.6 ? "#58873e" : "#417841";
    clump(
      u + random() * 0.95 - 0.475,
      random() * 2.7 - 1.35,
      6.8 + random() * 2.8,
      (tall ? 5.2 : 3.1) + random() * 2.1,
      tint,
    );
  }
}

const bin = new T.CylinderGeometry(0.5, 0.5, 1, 24);
const cap = new T.ConeGeometry(0.5, 1, 24);
export function farmSite(
  w: World,
  zone: Mission["zones"][number],
  c: CanvasRenderingContext2D,
  b: Batch,
) {
  const [p, q] = zone.post!.map(center);
  const x = (p.x + q.x) / 2,
    z = (p.z + q.z) / 2,
    y = Math.max(w.surface(p), w.surface(q)) + 0.5;
  const base = new T.Group();
  base.position.set(x, y, z);
  const angle = Math.atan2(p.z - q.z, q.x - p.x);
  base.rotation.y = angle;
  const sign = zone.label === "C" ? -1 : 1;
  const block = (
    u: number,
    h: number,
    v: number,
    dx: number,
    dy: number,
    dz: number,
    col: string,
    geo?: T.BufferGeometry,
  ) =>
    b.put(
      x + u * Math.cos(angle) + v * Math.sin(angle),
      y + h,
      z + v * Math.cos(angle) - u * Math.sin(angle),
      dx,
      dy,
      dz,
      col,
      geo,
      angle,
    );
  c.save();
  c.translate(x, z);
  c.rotate(-angle);
  c.fillStyle = "#92775bc9";
  c.fillRect(-17, -9, 34, 18);
  c.fillStyle = "#31241269";
  c.fillRect(-9, -10, 26, 14);
  c.restore();
  block(0, -1.6, 0, 31.6, 3.2, 15.6, "#8c826b");
  if (zone.label === "B") {
    // Whitewashed tower mill, timber sails and reefing bars.
    block(
      0,
      7,
      0,
      11,
      14,
      11,
      "#ead9b8",
      new T.CylinderGeometry(0.32, 0.5, 1, 24),
    );
    block(0, 16, 0, 9.5, 4.5, 9.5, "#843e2d", cap);
    block(0, 2, 5, 2.1, 4, 0.5, "#4a3020");
    block(0, 8, 4.1, 1.1, 1.8, 0.4, "#342e29");
    block(0, 13, 5, 1.5, 1.5, 3.8, "#513320");
    for (let i = 0; i < 4; i++) {
      const a = 0.54 + (i * Math.PI) / 2;
      const slat = (
        r: number,
        s: number,
        length: number,
        depth: number,
        col: string,
      ) => {
        const dx = x + Math.cos(a) * r - Math.sin(a) * s,
          dy = y + 13 + Math.sin(a) * r + Math.cos(a) * s;
        const m = b.put(dx, dy, z + 7, 1, 1, 1, col);
        m.makeRotationZ(a)
          .scale(new T.Vector3(length, depth, 0.23))
          .setPosition(dx, dy, z + 7);
      };
      slat(5.7, 0, 11.4, 0.44, "#593827");
      slat(7.1, 1, 8.1, 1.65, "#f6e9c7");
      for (let k = 3; k <= 11; k++) slat(k, 1, 0.12, 2.2, "#754931");
    }
  } else {
    const silo = zone.label === "C";
    block(4, 2.8, 0, 17, 5.6, 10, silo ? "#b7afa0" : "#ead5a5");
    for (const side of [-1, 1]) {
      const geo = new T.BoxGeometry(18, 0.56, 5.85).rotateX(-side * 0.39);
      block(4, 6.55, side * 2.65, 1, 1, 1, silo ? "#555f63" : "#a9492b", geo);
      for (const u of [-2, 1, 7, 10])
        block(u, 3, side * 5, 1.4, 1.8, 0.2, "#36424b");
      block(4, 2, side * 5, 3, 4, 0.3, "#59422f");
    }
    if (silo)
      for (const v of [-3, 3]) {
        block(-8, 6, v, 5.4, 12, 5.4, "#abb7b3", bin);
        for (const k of [1, 5, 9, 12])
          block(-8, k, v, 5.6, 0.25, 5.6, "#505559", bin);
        block(-8, 13, v, 5.8, 2.2, 5.8, "#865345", cap);
      }
    else block(-2, 6.7, -2, 1.1, 4, 1.1, "#835541");
  }
  block(-14, 6, sign * 5, 0.22, 12, 0.22, "#343739");
  const flag = siteFlag(zone.label);
  flag.position.set(-14, 10.5, sign * 5);
  flag.rotation.y = 0.16 - angle;
  base.add(flag);
  return { base, flag: flag.material };
}

export function farmBuildings(
  w: World,
  b: Batch,
  stage: Crossroads,
  c: CanvasRenderingContext2D,
) {
  c.save();
  // Clinic forecourt and access from the south road. Keep the shoulder open.
  c.fillStyle = "#a3957f";
  c.beginPath();
  c.roundRect(600, 902, 46, 25, 3);
  c.fill();
  c.fillRect(592, 904, 10, 8);
  c.fillStyle = "#554f4688";
  c.fillRect(612, 911, 30, 12);
  c.fillStyle = "#e2d8be";
  for (let i = 0; i < 5; i++) c.fillRect(614 + i * 3.5, 902, 0.16, 4.7);
  c.fillStyle = "#907555c9";
  c.fillRect(479, 207, 44, 20);
  c.fillRect(872, 784, 26, 16);
  c.restore();
  for (const [i, id] of stage.stations.entries()) {
    const { x, z } = center(id),
      y = w.surface({ x, z });
    const clinic = i >= 3;
    b.put(x, y + 2.5, z, 14, 5, 10, clinic ? "#e7dac0" : "#ab7452");
    b.put(x, y + 5.3, z, 15, 0.65, 11, clinic ? "#acc3ac" : "#74412e");
    for (const side of [-1, 1]) {
      for (let k = -5; k <= 5; k += 2.5)
        b.put(x + k, y + 3, z + side * 5, 1.6, 1.5, 0.18, "#354654");
      b.put(x, y + 2, z + side * 5, 2, 4, 0.25, "#584637");
    }
    if (clinic)
      for (const [a, d] of [
        [6, 1.8],
        [1.8, 6],
      ])
        b.put(x, y + 5.7, z, a, 0.12, d, "#f7f5e8");
  }
}

// Civilian traffic is scenery and never contributes to sight, scoring or combat.
export function medicalVan() {
  const parts: Part[] = [
    [0, 0.54, 0, 2, 0.46, 5.7, "#353637"],
    [0, 1.44, -0.72, 2.18, 2, 4.15, "#f5f2e3"],
    [0, 1.2, 2, 2, 0.96, 1.82, "#e5e5db"],
    [0, 1.85, 1.88, 1.91, 0.78, 1.21, "#21405a"],
    [0, 2.28, 1.87, 2, 0.18, 1.31, "#faf5e6"],
    [0, 2.55, 1.02, 1.64, 0.23, 0.47, "#2a97e3"],
    [0, 2.47, -0.85, 1.6, 0.07, 0.5, "#2589af"],
    [0, 2.47, -0.85, 0.5, 0.07, 1.6, "#2589af"],
  ];
  for (const side of [-1, 1]) {
    parts.push([side * 1.1, 1.2, -0.72, 0.06, 0.25, 4.15, "#e55927"]);
    for (const z of [-1.7, 1.87])
      parts.push([side * 1, 0.44, z, 0.27, 0.85, 0.86, "#26262a"]);
  }
  return assembly(parts);
}
export function ambulances(w: World) {
  const first = medicalVan(),
    last = first.clone();
  const group = new T.Group();
  group.add(first, last);
  const path = (knots: number[][]) =>
    new T.CatmullRomCurve3(knots.map(([x, z]) => new T.Vector3(x, 0, z)));
  const south = path([
    [610, 906],
    [595, 908],
    [590, 914],
    [591, 935],
    [600, 1020],
  ]);
  const bypass = path(
    [
      ...w.trails[2].filter(([x]) => x >= 32),
      ...w.branch.filter(([, z]) => z > 54 && z < 58),
    ].map(([x, z]) => [(x + 0.5) * step, (z + 0.5) * step]),
  );
  const turn = path([
    [454, 524],
    [492, 520],
    [515, 522],
    [526, 534],
    [538, 583],
  ]);
  const drive = (v: T.Object3D, route: T.CatmullRomCurve3, t: number) => {
    const p = route.getPointAt(t),
      dir = route.getTangentAt(t);
    v.position.set(p.x, w.surface(p), p.z);
    v.rotation.y = Math.atan2(dir.x, dir.z);
  };
  return {
    group,
    update(stage: Crossroads, elapsed: number, won: boolean) {
      const run =
        stage.opened === undefined
          ? 0
          : Math.min(1, (elapsed - stage.opened) / 11);
      first.visible = run < 1 && !won;
      if (first.visible) drive(first, south, run);
      last.visible = won || !!stage.reserve;
      if (last.visible) {
        drive(
          last,
          stage.millSafe ? turn : bypass,
          won ? Math.min(1, stage.departure / 6) : 0,
        );
      }
      return (
        "ambulance" +
        run +
        ":" +
        last.visible +
        ":" +
        stage.millSafe +
        ":" +
        stage.departure
      );
    },
  };
}
