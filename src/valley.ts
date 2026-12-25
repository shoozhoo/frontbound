import { tr } from "./i18n.ts";
import * as T from "three";
import { center, type World } from "./world";
import { valleySites } from "./evacuation";
import type { Batch } from "./terrain";
import type { Mission } from "./missions";
import { siteFlag } from "./outpost";

// The clinics face their access tracks. The flag at the west abutment
// belongs to the centre of the crossing, leaving both lanes open.
export function valleySite(
  w: World,
  z: Mission["zones"][number],
  ctx: CanvasRenderingContext2D,
  b: Batch,
) {
  const gate = z.label === tr("南口");
  const clinic = !!z.post && !gate;
  const [a, c = a] = (z.post ?? [valleySites.booth]).map(center);
  const x = (a.x + c.x) / 2,
    y = a.z,
    floor = w.surface({ x, z: y });
  const base = new T.Group();
  base.position.set(x, floor, y);
  const metal = new T.BoxGeometry();
  const part = (
    dx: number,
    h: number,
    dz: number,
    l: number,
    t: number,
    d: number,
    color: string,
    tilt = 0,
  ) => {
    const m = b.put(x + dx, floor + h, y + dz, l, t, d, color, metal);
    if (tilt)
      m.makeRotationX(tilt)
        .scale(new T.Vector3(l, t, d))
        .setPosition(x + dx, floor + h, y + dz);
  };
  ctx.fillStyle = "#917f65d9";
  ctx.fillRect(
    x - (clinic || gate ? 16 : 7),
    y - 7,
    clinic || gate ? 32 : 14,
    16,
  );
  if (clinic || gate) {
    const roof = gate ? "#c9c7b6" : "#426573";
    part(0, -1.9, 0, 31, 4.4, 15, "#786e60");
    part(-3, 2.5, 0, 19, 5, 10.5, "#dfdac3");
    for (const side of [-1, 1]) {
      part(-3, 5.45, side * 2.88, 20, 0.28, 6.1, roof, side * 0.22);
      for (const u of [-10, -7, -3, 2, 5])
        part(u, 2.78, side * 5.28, 1.74, 1.55, 0.18, "#263d44");
    }
    part(-0.45, 1.6, 5.31, 2.1, 3, 0.2, "#484942");
    part(-0.45, 3.4, 6.1, 3, 0.24, 2.1, "#dba551");
    for (const u of [9, 13]) {
      part(u, 1.58, -2, 3.55, 3.1, 6.6, "#928e7c");
      part(u, 3.16, -2, 3.7, 0.24, 6.7, "#c7cbc3");
      part(u, 1.66, 1.32, 2.7, 2.44, 0.1, "#465156");
    }
    for (const u of [-11, -6.5, -3, 3.5]) {
      part(u, 3.68, 5.53, 2.65, 0.13, 0.72, "#958062");
      part(u, 1.93, 5.45, 2.5, 0.16, 0.41, "#aaa699");
    }
    part(-12.55, 2.6, 2.3, 0.18, 4.6, 0.2, "#6d655b");
    for (const dx of [-1.2, 0.4]) {
      part(dx, 1.65, 5.46, 0.12, 2.73, 0.15, "#a6a293");
      part(dx, 1.6, 6.66, 0.12, 3.3, 0.12, "#868178");
    }
    if (clinic) {
      for (const side of [-1, 1]) {
        part(-6, 5.68, side * 2.32, 6, 0.16, 4.68, "#fcfaf3", side * 0.22);
        part(-6, 5.82, side * 2.32, 1.3, 0.17, 4.16, "#268caa", side * 0.22);
        part(-6, 6.18, side * 0.42, 4.2, 0.17, 0.9, "#268caa", side * 0.22);
      }
    }
  } else {
    part(0, 1, 0, 7, 3, 5, "#a59980");
    part(0, 3, 0, 6.3, 1.35, 4.8, "#203d48");
    part(0, 3.8, 0, 7.65, 0.35, 5.6, "#aaa287");
  }
  const dx = clinic || gate ? 9 : -5;
  part(dx, 5, 5, 0.19, 10, 0.19, "#433f36");
  const flag = siteFlag(z.label[0]);
  flag.position.set(dx, 8.6, 5);
  base.add(flag);
  return { base, flag: flag.material };
}

export function sawmill(w: World, b: Batch, ctx: CanvasRenderingContext2D) {
  const yard = center(valleySites.sawmill[0]),
    h = w.surface(yard);
  const log = new T.CylinderGeometry(0.36, 0.4, 9, 8).rotateZ(Math.PI / 2);
  ctx.fillStyle = "#ab926ac9";
  ctx.fillRect(yard.x - 25, yard.z - 8, 33, 17);
  b.put(yard.x - 15, h + 1.7, yard.z, 17, 4.8, 12, "#785642");
  b.put(yard.x - 15, h + 4.37, yard.z, 18, 0.6, 13, "#454c50");
  for (const side of [-1, 1])
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 5 - k; j++)
        b.put(
          yard.x + Math.sin(k + j) * 0.36,
          h + 0.45 + k * 0.68,
          yard.z + side * (1 + j * 0.83 + k * 0.42),
          1,
          1,
          1,
          k % 2 ? "#b1814b" : "#8b5d37",
          log,
        );
  const bay = center(valleySites.shelter);
  ctx.fillStyle = "#a69b80bc";
  ctx.fillRect(bay.x - 9, bay.z - 6, 24, 25);
  for (const x of [-6, 6])
    b.put(bay.x + x, w.surface(bay) + 1.7, bay.z, 0.3, 3.5, 0.3, "#715847");
  b.put(bay.x, w.surface(bay) + 3.65, bay.z, 13, 0.35, 6, "#53655d");
}
