import * as T from "three";
import type { Batch } from "./terrain";
import type { World } from "./world";
import { point } from "./north";

// All three sites use the same world coordinates as the navigation grid.
export function northernScenery(
  w: World,
  b: Batch,
  ctx: CanvasRenderingContext2D,
) {
  function tower(col: number, row: number) {
    const p = point(col, row),
      { x, z } = p,
      h = w.surface(p);
    for (const side of [-1, 1]) {
      for (const dz of [-2, 2]) {
        b.put(x + side * 2, h + 3, z + dz, 0.35, 11, 0.35, "#534237");
        b.beam(x + side * 2, h + 1, x - side * 2, h + 7, z + dz, "#776147");
      }
      b.put(x + side * 2, h + 9.2, z, 0.24, 3.5, 0.24, "#7c674d");
      b.put(x + side * 2, h + 8.1, z, 0.12, 1, 4, "#b08856");
      b.put(x, h + 8.1, z + side * 2, 4, 1, 0.12, "#b08856");
    }
    b.put(x, h + 7.4, z, 5, 0.42, 5, "#71513a");
    b.put(x, h + 11, z, 5.7, 0.45, 5.7, w.map.winter ? "#eef3f9" : "#4b6865");
  }
  if (w.map.id === 10) {
    const log = new T.CylinderGeometry(0.35, 0.35, 1, 9).rotateZ(Math.PI / 2);
    // Cut timber stacked in alternating rows with lighter sawn ends.
    for (const [a, c] of [
      [28, 55],
      [28, 57],
      [29, 57],
      [28, 58],
      [33, 53],
      [33, 54],
      [33, 55],
      [12, 23],
      [49, 32],
      [50, 33],
      [25, 46],
    ]) {
      const p = point(a, c),
        y = w.surface(p);
      ctx.fillStyle = "#ad8b5d99";
      ctx.fillRect(p.x - 7, p.z - 5, 14, 10);
      for (let k = 0; k < 5; k++)
        for (let i = k; i < 10; i++) {
          const z = p.z + (i - 4.5 - k * 0.5) * 0.72,
            h = y + 0.42 + k * 0.62;
          b.put(p.x, h, z, 12, 1, 1, i % 2 ? "#724f35" : "#8c623b", log);
          for (const side of [-1, 1])
            b.put(p.x + side * 6, h, z, 0.1, 0.94, 0.94, "#ddb680", log);
        }
    }
    tower(43, 36);
  } else if (w.map.id === 11) {
    // Planks span both streams at the same level as the foot route.
    for (const col of [26, 36]) {
      const p = point(col, 30);
      for (let offset = -32; offset < 32; offset += 0.5) {
        const x = p.x + offset,
          h = w.surface({ x, z: p.z });
        b.put(
          x,
          h + 0.1,
          p.z,
          0.48,
          0.23,
          3.8,
          offset % 2 ? "#987452" : "#ac8b65",
        );
        if (offset % 4 === 0)
          for (const side of [-1, 1]) {
            b.put(x, h + 0.25, p.z + side * 1.8, 0.24, 2.6, 0.24, "#473e35");
            b.put(
              x + 2,
              h + 1.25,
              p.z + side * 1.8,
              4.1,
              0.16,
              0.16,
              "#bea680",
            );
          }
      }
    }
    for (const path of w.footpaths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          c = path[i],
          dx = c.x - a.x,
          dz = c.z - a.z;
        if (Math.abs(w.surface(a) - w.surface(c)) < 2.5) continue;
        const count = Math.ceil(Math.hypot(dx, dz) / 0.72);
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count,
            x = a.x + t * dx,
            z = a.z + t * dz;
          b.put(
            x,
            w.surface({ x, z }) + 0.06,
            z,
            2,
            0.27,
            0.55,
            j % 3 ? "#987051" : "#aa8b6d",
            undefined,
            Math.atan2(dx, dz),
          );
        }
      }
    }
  } else if (w.map.id === 12) {
    tower(21, 26);
    // Shallow landing on the eastern bank, outside the boat channel.
    const p = point(40, 61);
    for (let i = 0; i < 21; i++)
      b.put(
        p.x + i - 4,
        5.25,
        p.z,
        0.95,
        0.5,
        5.4,
        i % 2 ? "#736556" : "#937961",
      );
    for (const side of [-1, 1])
      for (let i = 0; i < 21; i += 5)
        b.put(p.x + i - 4, 5.5, p.z + side * 2.55, 0.54, 2.5, 0.54, "#514338");
  }
}
