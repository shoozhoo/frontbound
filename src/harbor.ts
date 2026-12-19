import * as T from "three";
import type { Batch } from "./terrain";
import type { Mission } from "./missions";
import { center, step, type World } from "./world";
import { siteFlag } from "./outpost";

// The quay projects into shallow water only. The navigable channel stays clear.
export function pier(w: World, b: Batch, ctx: CanvasRenderingContext2D) {
  const x = (w.river(50) + w.map.river + 0.5) * step,
    z = 50.5 * step;
  ctx.fillStyle = "#91826ccc";
  ctx.fillRect(x, z - 7, 16, 14);
  for (let i = -13; i < 11; i++)
    b.put(x + i, 5.55, z, 0.95, 0.45, 9, i % 3 === 0 ? "#907254" : "#ae926d");
  for (const side of [-1, 1]) {
    for (let k = -12; k <= 8; k += 5) {
      b.put(x + k, 5.05, z + side * 4.5, 0.56, 3, 0.56, "#483c32");
      b.put(x + k, 6.65, z + side * 4.5, 0.6, 0.22, 0.6, "#ded7be");
    }
    b.put(x - 6, 5.16, z + side * 4.4, 15, 0.6, 0.35, "#584136");
    for (let i = 0; i < 3; i++)
      b.put(
        x + 3 + i * 1.75,
        6.42,
        z + side * 2.6,
        1.6,
        1.34,
        1.6,
        i === 1 ? "#3c7175" : "#a96439",
      );
  }
  b.put(x - 11, 8.42, z - 3.8, 0.26, 5.6, 0.26, "#5a6266");
  b.put(x - 11, 11.4, z - 3.8, 0.46, 0.64, 0.46, "#ffba49");
}

export function harborSite(
  w: World,
  zone: Mission["zones"][number],
  ctx: CanvasRenderingContext2D,
  b: Batch,
) {
  const [a, c] = zone.post!.map(center),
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
  part(0, -0.9, 0, 32, 2.3, 16, "#948879");
  if (zone.z < 300) {
    // Loading shed, corrugated roof, open bays and a covered queue.
    part(-4, 3, 0, 20, 5.8, 12, "#dfd3b6");
    for (const side of [-1, 1]) {
      const roof = part(-4, 6.6, side * 3.3, 21, 0.32, 7, "#47717b");
      roof
        .makeRotationX(0.28 * side)
        .scale(new T.Vector3(21, 0.32, 7))
        .setPosition(x - 4, y + 6.6, z + side * 3.3);
    }
    for (const dx of [-10, -4, 2]) {
      part(dx, 2.4, 6.06, 4, 4.4, 0.18, "#28343a");
      part(dx, 4.7, 6.36, 4.7, 0.36, 1, "#b06143");
    }
    for (const dx of [8, 14])
      for (const dz of [-4, 4]) part(dx, 1.9, dz, 0.16, 3.6, 0.16, "#574d42");
    part(11, 3.8, 0, 7, 0.24, 9, "#ded2ad");
    for (let k = 0; k < 5; k++) part(9 + k, 0.75, 2, 0.86, 1, 1, "#946342");
  } else {
    // Gatehouse and striped arms on the inspection apron, off the bridge deck.
    part(-6, 1.45, 0, 9, 2.9, 6, "#dfcfac");
    part(-6, 3.1, 0, 9, 1.1, 6, "#244150");
    part(-6, 3.8, 0, 10, 0.38, 7, "#994f39");
    for (const dz of [-4, 4]) {
      part(2, 1, dz, 0.6, 1.8, 0.6, "#43453f");
      for (let i = 0; i < 8; i++)
        part(2 + i, 1.7, dz, 1, 0.25, 0.25, i % 2 ? "#f6dfab" : "#ad3927");
    }
  }
  part(-14, 5, 6, 0.18, 10, 0.18, "#403c39");
  const flag = siteFlag(zone.label[0]);
  flag.position.set(-14, 8.5, 6);
  base.add(flag);
  return { base, flag: flag.material };
}
