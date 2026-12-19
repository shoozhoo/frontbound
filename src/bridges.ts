import * as T from "three";
import { crossings } from "./pavement";
import type { Batch } from "./terrain";
import type { World } from "./world";

// Project a shared, tiled stone texture in metres rather than stretching
// one copy of the image over every beam, bolt plate and concrete panel.
function weathered(texture: T.Texture) {
  const mat = new T.MeshLambertMaterial({ map: texture });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      vec3 bridgePoint=(instanceMatrix*vec4(position,1.)).xyz;
      vMapUv=(bridgePoint.xz+bridgePoint.y*vec2(.65,.87))*.19;`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec3 stain=texture2D(map,vMapUv).rgb;
      diffuseColor.rgb*=clamp(.62+stain.g*1.28+texture2D(map,vMapUv*4.1).r*.36,.65,1.38);
    `,
    );
  };
  return mat;
}
let finish: T.MeshLambertMaterial;

export function bridges(
  w: World,
  b: Batch,
  c: CanvasRenderingContext2D,
  stone: T.Texture,
) {
  finish ??= weathered(stone);
  for (const { vertical, axis, start, end } of crossings(w)) {
    const length = end - start;
    const at = (x: number, z: number) =>
      vertical ? { x: axis - z, z: x } : { x, z: axis + z };
    const steel = w.map.winter
      ? "#526975"
      : w.map.estuary
        ? "#ac7038"
        : "#8c4735";
    const highlight = w.map.winter
      ? "#92a4a6"
      : w.map.estuary
        ? "#d19d58"
        : "#b36b4e";
    const dark = "#354149";
    // Locate the rails and structural members on the same triangular
    // surface as the pavement, even where the approach is on a slope.
    function part(
      x: number,
      z: number,
      h: number,
      l: number,
      t: number,
      d: number,
      col: string,
      rise = 0,
    ) {
      const p = at(x, z);
      const m = b.put(p.x, 0, p.z, 1, 1, 1, col, undefined, 0, finish);
      const left = w.surface(at(x - l / 2, z)),
        right = w.surface(at(x + l / 2, z));
      const grade = right - left + rise;
      m.makeRotationZ(Math.atan2(grade, l));
      if (vertical) m.premultiply(new T.Matrix4().makeRotationY(-Math.PI / 2));
      m.scale(new T.Vector3(Math.hypot(l, grade), t, d));
      m.setPosition(p.x, (left + right) * 0.5 + 0.15 + h, p.z);
    }
    c.save();
    if (vertical) {
      c.translate(axis, 0);
      c.rotate(Math.PI / 2);
    } else c.translate(0, axis);
    const edge = vertical ? 6.75 : 7.65;
    const bays = Math.max(3, Math.round(length / (vertical ? 14 : 17))),
      span = length / bays;
    const top = vertical ? 1.35 : 6.3;
    // The underside darkens the river on the downstream side of the deck.
    const cast = c.createLinearGradient(0, -edge, 0, -edge - 4.5);
    cast.addColorStop(0, "#0a171fd4");
    cast.addColorStop(0.72, "#0a171f83");
    cast.addColorStop(1, "#0a171f00");
    c.fillStyle = cast;
    c.fillRect(start + 6, -edge - 4.5, length - 9, 4.6);
    // Baked contact shadows stay on the deck when the camera turns.
    function shadow(a: number, u: number, x: number, v: number, size: number) {
      c.beginPath();
      c.moveTo(a, u);
      c.lineTo(x, v);
      c.strokeStyle = "#10192225";
      c.lineWidth = size + 1;
      c.stroke();
      c.strokeStyle = "#10192250";
      c.lineWidth = size;
      c.stroke();
    }
    for (const side of [-1, 1]) {
      const z = side * edge;
      c.fillStyle = "#09212f66";
      c.fillRect(start, z - 0.85, length, 1.7);
      c.fillStyle = "#15233355";
      c.fillRect(start, z - side * 0.65, length, -side * 2.25);
      shadow(
        start + top * 0.5,
        z - top * 0.375,
        end + top * 0.5,
        z - top * 0.375,
        0.44,
      );
      const panels = Math.ceil(length / 3.7);
      for (let i = 0; i < panels; i++) {
        const run = length / panels,
          x = start + (i + 0.5) * run;
        // Cast walkway with a bevelled curb, a narrow drain and a pipe rail.
        part(
          x,
          z - (side * (edge - 5.18)) / 2,
          -0.11,
          run - 0.035,
          0.55,
          edge - 5.18,
          i % 3 ? "#988f7f" : "#a0988c",
        );
        part(x, side * 5.23, 0.12, run - 0.035, 0.29, 0.22, "#c1bca8");
        part(x, z, 0.23, run, 0.69, 0.61, "#797d79");
        part(x, z, 0.99, run + 0.02, 0.13, 0.13, "#515f60");
        part(x, z, 1.32, run + 0.02, 0.1, 0.14, "#b2b4ad");
        part(x - run / 2, z, 0.9, 0.16, 1.04, 0.17, dark);
        if (i % 3 === 1) {
          part(x, side * 5.5, 0.18, 0.8, 0.035, 0.28, dark);
          for (let k = -2; k <= 2; k++)
            part(x + k * 0.14, side * 5.5, 0.21, 0.05, 0.04, 0.29, "#8d9088");
        }
      }
      for (let i = 0; i <= bays; i++) {
        const x = start + i * span;
        part(x, z, 0.55, 1.35, 1.26, 1.08, "#777d79");
        part(x, z, 1.21, 1.42, 0.12, 1.14, "#a8aba3");
        if (vertical) continue;
        part(x, z, (top + 1) / 2, 0.45, top - 1, 0.5, steel);
        part(x, z - side * 0.27, (top + 1) / 2, 0.56, top - 1, 0.08, highlight);
        shadow(x + 0.45, z - 0.34, x + top * 0.5, z - top * 0.375, 0.45);
        for (const y of [1.48, top - 0.3]) {
          part(x, z, y, 1.05, 0.74, 0.65, steel);
          for (const dx of [-0.32, 0.32])
            part(x + dx, z + side * 0.35, y, 0.094, 0.1, 0.11, dark);
        }
        if (i === bays) continue;
        const mid = x + span / 2;
        part(mid, z, top, span + 0.04, 0.52, 0.52, steel);
        part(
          mid,
          z,
          top + 0.28,
          span,
          0.085,
          0.82,
          w.map.winter ? "#c5d3d4" : highlight,
        );
        part(mid, z, top - 0.28, span, 0.09, 0.76, dark);
        for (const sign of [-1, 1]) {
          const foot = mid + (sign * span) / 2;
          const a = (foot + mid) / 2,
            y = (1.33 + top) / 2;
          part(a, z, y, span / 2, 0.42, 0.41, steel, -sign * (top - 1.33));
          part(
            a,
            z,
            y + 0.23,
            span / 2,
            0.075,
            0.55,
            highlight,
            -sign * (top - 1.33),
          );
          shadow(foot + 0.665, z - 0.5, mid + top * 0.5, z - top * 0.375, 0.4);
        }
        part(mid, z, top - 0.38, 1.37, 0.7, 0.65, steel);
      }
      for (const sign of [-1, 1]) {
        const x = sign < 0 ? start : end;
        part(x, z, 0.47, 2.45, 2.55, 1.72, "#918d80");
        part(x, z, 1.8, 2.62, 0.18, 1.84, "#c4bdac");
        for (let i = 0; i < 3; i++) {
          const p = x + sign * (1.65 + i * 2.5);
          part(p, z, 0.43, 0.17, 1.16, 0.22, dark);
          part(p, z, 1.06, 0.2, 0.19, 0.25, "#edc364");
          part(p + sign * 1.18, z, 0.69, 2.55, 0.32, 0.16, "#818e93");
          part(p + sign * 1.18, z, 0.88, 2.55, 0.065, 0.21, "#bcc5bf");
        }
        // Alternating enamel panels mark the narrowed entrance.
        for (let i = 0; i < 5; i++)
          part(
            x + sign * 1.26,
            z,
            0.41 + 0.24 * i,
            0.09,
            0.24,
            1.32,
            i % 2 ? "#363632" : "#f6bd4d",
          );
      }
    }
    for (const x of [start, end]) {
      c.fillStyle = "#27282ce0";
      c.fillRect(x - 0.26, -5.2, 0.52, 10.4);
      c.fillStyle = "#acaba584";
      c.fillRect(x + 0.27, -5.2, 0.35, 10.4);
    }
    c.restore();
  }
}
