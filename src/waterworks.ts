import { tr } from "./i18n.ts";
import * as T from "three";
import type { Batch } from "./terrain";
import type { Mission } from "./missions";
import { type World } from "./world";
import { siteFlag } from "./outpost";

export function boardwalk(w: World, b: Batch) {
  const path = w.footpaths[0];
  const { x } = path[0],
    north = Math.min(path.at(-1)!.z, path[0].z) + 9,
    south = Math.max(path.at(-1)!.z, path[0].z) - 9;
  for (let z = north; z < south; z += 0.5) {
    const plank = Math.round(2 * z);
    b.put(
      x,
      5.09,
      z,
      3.25,
      0.18,
      0.47,
      ["#b89568", "#b49b7b", "#a88762", "#987553", "#ac8c6e"][plank % 5],
    );
    if (plank % 8 === 0)
      for (const side of [-1, 1]) {
        const edge = x + side * 1.49;
        b.put(edge, 5.1, z, 0.24, 2.6, 0.24, "#514235");
        b.put(edge, 6.2, z + 2, 0.14, 0.16, 4, "#c6ad81");
        b.put(edge, 5.65, z + 2, 0.08, 0.08, 4, "#765d3c");
      }
  }
  if (w.map.id !== 9) return;
  // Outfall gates cross the shallow channel beside the walkway.
  const z = path[6].z;
  for (let offset = -20; offset <= 20; offset += 8) {
    b.put(x - 9, 5.4, z + offset, 11, 2.6, 1.6, "#969383");
    b.put(x - 9, 8, z + offset, 1, 5, 0.7, "#485657");
    b.put(x - 9, 10.6, z + offset, 1.5, 1, 1.8, "#cf8d35");
    if (offset < 20) b.put(x - 9, 6, z + offset + 4, 0.7, 2, 7, "#427476");
  }
  b.put(x - 9, 9.8, z, 1.3, 0.5, 42, "#b4a98d");
}

export function waterworks(
  w: World,
  zone: Mission["zones"][number],
  ctx: CanvasRenderingContext2D,
  b: Batch,
) {
  const [a, c] = zone.post!.map(w.center),
    x = (a.x + c.x) / 2,
    z = a.z;
  const base = new T.Group(),
    y = w.surface({ x, z });
  base.position.set(x, y, z);
  const part = (
    dx: number,
    h: number,
    dz: number,
    l: number,
    t: number,
    d: number,
    color: string,
  ) => b.put(x + dx, y + h, z + dz, l, t, d, color);
  ctx.fillStyle = "#958773cc";
  ctx.fillRect(x - 16, z - 8, 32, 16);
  part(0, -0.55, 0, 32, 1.6, 16, "#969187");
  const gate = zone.label === tr("西水門"),
    pump = zone.label === tr("揚水場");
  const height = gate ? 5 : 8;
  part(-2, height / 2, 0, 22, height, 11, "#d3c4a6");
  for (const side of [-1, 1]) {
    part(
      -2,
      height + 0.26,
      side * 3,
      23,
      0.55,
      6.1,
      pump ? "#407683" : gate ? "#bd623f" : "#4c6065",
    );
    for (let j = -11; j <= 7; j += 3)
      part(j, height - 2, side * 5.55, 2, 1.6, 0.14, "#33494c");
  }
  if (gate) {
    // Concrete race and three sluice gates at the foot of the western levee.
    for (let i = -6; i <= 6; i += 4) {
      part(20, 1, i, 22, 2.5, 1.2, "#b9b5a6");
      part(19, 4, i, 0.7, 6, 0.9, "#444d4f");
      part(19, 7.3, i, 1.8, 1, 1.5, "#d49837");
      if (i < 6) part(19, 2, i + 2, 0.7, 3.5, 3.1, "#396667");
    }
    part(19, 6.5, 0, 1.7, 0.5, 14, "#e2be79");
    // The white turn marker from yesterday's retreat.
    part(-4, 1.5, 5.56, 5, 0.34, 0.1, "#fff9e4");
    for (const side of [-1, 1]) {
      const line = part(0, 0, 0, 1, 1, 1, "#fff9e4");
      line
        .makeRotationZ(side * 0.52)
        .scale(new T.Vector3(2, 0.36, 0.1))
        .setPosition(x - 2.15, y + 1.5 + side * 0.46, z + 5.56);
    }
  } else if (pump) {
    const pipe = new T.CylinderGeometry(0.85, 0.85, 1, 12).rotateX(Math.PI / 2);
    for (const dx of [-9, -2, 5]) {
      b.put(x + dx, y + 1.15, z + 17, 1, 1, 24, "#588682", pipe);
      for (let k = 8; k <= 28; k += 5)
        b.put(x + dx, y + 1.15, z + k, 1.2, 1.2, 0.45, "#354344", pipe);
      part(dx, 8.9, 0, 4, 1.3, 5, "#b7b6a6");
      part(dx, 9.6, 0, 3, 0.15, 4, "#465656");
    }
  } else {
    part(10, 6, 0, 6, 12, 8, "#dfd8bd");
    part(10, 11, 0, 6.3, 1.6, 8.2, "#334754");
    part(10, 12.2, 0, 7.5, 0.5, 9, "#586868");
    for (let i = 0; i < 5; i++)
      part(10, 13 + 2 * i, 0, 0.52, 2, 0.52, i % 2 ? "#c84d37" : "#eee4cd");
    part(10, 22, 0, 0.75, 0.75, 0.75, "#f98b32");
  }
  part(-14, 5.5, 6, 0.25, 11, 0.25, "#403c39");
  const flag = siteFlag(zone.label[0]);
  flag.position.set(-14, 9.5, 6);
  base.add(flag);
  return { base, flag: flag.material };
}
