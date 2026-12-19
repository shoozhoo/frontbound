import { assembly, type Part } from "./assembly";
import * as T from "three";
import type { Batch } from "./terrain";
import { step, clamp, width, type World } from "./world";
import { finalPush, type Railway } from "./railway";

export function fields(c: CanvasRenderingContext2D) {
  // Cultivated plots stop at the farm road and the shelter belts.
  for (const [x, z, w, h, angle] of [
    [2, 24, 7, 12, 0.09],
    [2, 38, 11, 6, -0.06],
    [15, 34, 6, 8, -0.18],
    [32, 16, 8, 4, -0.12],
    [41, 15, 7, 4, -0.14],
    [54, 17, 8, 8, 0.06],
    [52, 31, 10, 3, -0.05],
    [55, 40, 7, 11, 0],
    [45, 41, 4, 6, 0.14],
    [29, 50, 7, 5, -0.07],
    [14, 50, 10, 3, 0],
    [34, 47, 3, 6, 0],
  ]) {
    c.save();
    c.translate(x * step, z * step);
    c.rotate(angle);
    c.fillStyle =
      x % 3 === 0 ? "#7c8d4f5e" : x % 3 === 1 ? "#cfa8646b" : "#a0885866";
    c.fillRect(0, 0, w * step, h * step);
    c.fillStyle = "#412f1d38";
    for (let i = 1; i < w * step; i += 2.7) c.fillRect(i, 0, 0.62, h * step);
    c.strokeStyle = "#70603955";
    c.lineWidth = 1.2;
    c.strokeRect(0, 0, w * step, h * step);
    c.restore();
  }
}

export function yard(
  w: World,
  c: CanvasRenderingContext2D,
  b: Batch,
  routes: Uint8Array,
) {
  const block = (
    x: number,
    z: number,
    y: number,
    a: number,
    d: number,
    h: number,
    col: string,
    angle = 0,
  ) => b.put(x, w.surface({ x, z }) + y, z, a, h, d, col, undefined, angle);
  // Ballast and sleeper shadows use the same centreline as the moving cars.
  c.save();
  // Work behind the asphalt so the ballast stops at the paved crossing.
  c.globalCompositeOperation = "destination-over";
  for (const line of w.rails) {
    c.beginPath();
    for (const [x, z] of line) c.lineTo((x + 0.5) * step, (z + 0.5) * step);
    c.setLineDash([0.36, 0.58]);
    c.lineWidth = 2.9;
    c.lineCap = "butt";
    c.strokeStyle = "#42382e";
    c.stroke();
    c.setLineDash([]);
    c.lineCap = "round";
    for (const [size, col] of [
      [3.5, "#918677"],
      [4.6, "#68615c"],
      [7, "#866b51a8"],
    ] as const) {
      c.strokeStyle = col;
      c.lineWidth = size;
      c.stroke();
    }
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [u, v] = line[i],
        dx = (u - x) * step,
        dz = (v - z) * step;
      if (x < -0.5 || u > 63.5) continue;
      const angle = Math.atan2(-dz, dx);
      // Inset crossing panels carry the road across both tracks.
      const mx = (x + 0.5) * step + dx / 2,
        mz = (z + 0.5) * step + dz / 2,
        scale = c.canvas.width / width,
        pixel =
          Math.floor(mz * scale) * c.canvas.width + Math.floor(mx * scale);
      if (routes[pixel * 4 + 2] < 7 * 24) {
        block(
          mx,
          mz,
          0.19,
          Math.hypot(dx, dz) - 0.035,
          3.9,
          0.19,
          "#656362",
          angle,
        );
      }
      for (const side of [-0.78, 0.78]) {
        const a = (x + 0.5) * step + dx / 2 + side * Math.sin(angle),
          d = (z + 0.5) * step + dz / 2 + side * Math.cos(angle);
        block(
          a,
          d,
          0.31,
          Math.hypot(dx, dz) + 0.06,
          0.19,
          0.26,
          "#adb0ab",
          angle,
        );
      }
    }
  }
  c.restore();
  // The station road ends at the gravel forecourt, clear of the building.
  c.fillStyle = "#a59473ac";
  c.fillRect(130, 777, 64, 39);
  c.fillStyle = "#30271748";
  c.fillRect(144, 784, 34, 16);
  c.fillStyle = "#51443786";
  c.fillRect(83, 766, 110, 8);
  for (const x of [120, 125, 129, 183, 188]) {
    block(x, 783, 0.65, 3.5, 1.9, 1.32, "#826444");
    block(x, 783, 1.34, 3.6, 2, 0.14, "#ac925c");
  }
  for (const x of [87, 109, 171, 189]) {
    const z = 774 - (x - 138) * 0.077;
    block(x, z, 3.4, 0.21, 0.21, 6.4, "#3d403d");
    block(x, z, 6.6, 0.16, 2.2, 0.22, "#414850");
    block(x, z - 1, 6.45, 0.63, 0.36, 0.36, "#ffe7a6");
  }
  // Platform, timber canopy, freight station and the signalman's cabin.
  block(138, 771, 0.6, 108, 7, 1.1, "#9c9280", 0.077);
  block(138, 768, 1.17, 108, 0.25, 0.06, "#f5c661", 0.077);
  for (let k = -4; k <= 4; k++)
    block(135 + k * 8, 771 - k * 0.62, 2.6, 0.24, 0.24, 3.6, "#554536");
  block(135, 771, 4.45, 69, 5, 0.3, "#50646a", 0.077);
  for (const [x, z, len, depth, h] of [
    [160, 792, 29, 11, 6],
    [776, 568, 11, 9, 7],
    [552, 344, 14, 10, 5],
    [824, 280, 12, 9, 6],
  ]) {
    block(x, z, 0.46, len + 2, depth + 2, 1.2, "#78736b");
    block(x, z, h / 2 + 0.8, len, depth, h, "#d9c6a2");
    for (let i = -len / 2 + 2; i < len / 2; i += 3) {
      for (const side of [-1, 1])
        block(
          x + i,
          z + (side * depth) / 2,
          h - 0.65,
          1.85,
          0.18,
          1.68,
          "#24404a",
        );
    }
    block(x, z, h + 1, len + 1.1, depth + 1.1, 0.5, "#703f30");
    block(x, z, h + 1.5, len + 0.3, depth * 0.68, 0.55, "#a95f43");
    block(x, z, h + 2, len, 0.75, 0.48, "#704639");
    block(x - 2, z + depth / 2, 2.3, 1.6, 0.28, 2.7, "#544334");
  }
  for (const [x, z] of [
    [517, 587],
    [789, 580],
    [184, 767],
  ]) {
    block(x, z, 2.8, 0.33, 0.33, 5.6, "#303636");
    block(x, z, 5.3, 1.25, 0.9, 2.45, "#181f23");
    block(x, z, 4.4, 0.95, 1.5, 0.18, "#565557");
  }
  // Point motor and the red-and-white level crossing barriers.
  block(513, 610, 0.69, 2.1, 1.5, 1.3, "#d59938");
  for (const [x, z] of [
    [507, 603],
    [524, 592],
    [517, 607],
  ]) {
    block(x, z, 1.3, 0.5, 0.55, 2.6, "#494238");
    for (let j = 0; j < 7; j++)
      block(x, z, 2 + j * 0.68, 0.22, 0.3, 0.7, j % 2 ? "#c44631" : "#fff2db");
  }
}

function vehicle(engine: boolean) {
  const parts: Part[] = [
    [0, 0.97, 0, 19, 0.62, 2.8, "#20282b"],
    [0, 2.45, 0, 18.85, 2.55, 2.94, engine ? "#b53723" : "#145562"],
    [0, 3.15, 0, 18.9, 1.22, 3, "#f6e5bd"],
    [0, 3.88, 0, 19.12, 0.33, 3.07, engine ? "#443f3a" : "#b7c4bf"],
    [0, 4.09, 0, 18.85, 0.22, 2.42, engine ? "#853829" : "#ccd3c6"],
    [0, 1.87, 0, 18.95, 0.21, 3, "#dfa553"],
  ];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++)
      parts.push([
        -8 + 1.6 * i,
        3,
        side * 1.52,
        1.24,
        0.83,
        0.08,
        engine && i < 8 ? "#4e4138" : "#172e38",
      ]);
    for (const ax of [-7, 7])
      parts.push([ax, 0.56, side * 1.17, 3.46, 0.98, 0.3, "#1e2529"]);
    parts.push([side * 9.6, 1, 0, 0.65, 0.43, 0.6, "#352f2b"]);
  }
  for (const x of [-5, 0, 5])
    parts.push([x, 4.33, 0, 2.8, 0.36, 1.55, engine ? "#242d32" : "#7e8989"]);
  if (engine)
    parts.push(
      [9.48, 3, 0, 0.22, 1, 2.52, "#193442"],
      [9.52, 2, 0, 0.26, 0.6, 1.15, "#fff7ad"],
    );
  return assembly(parts);
}

export function rollingStock(w: World) {
  const group = new T.Group();
  const knots = w.rails[0].map(
    ([x, z]) => new T.Vector3((x + 0.5) * step, 0, (z + 0.5) * step),
  );
  const curve = new T.CatmullRomCurve3(knots);
  curve.arcLengthDivisions = 1200;
  const length = curve.getLength();
  const sample = (metres: number) =>
    curve.getPointAt(clamp(metres / length, 0, 1));
  const distanceTo = (x: number) => {
    let lo = 0,
      hi = length;
    for (let k = 0; k < 20; k++) {
      const m = (lo + hi) / 2;
      if (sample(m).x < x) lo = m;
      else hi = m;
    }
    return lo;
  };
  const start = distanceTo(184),
    junction = distanceTo(520);
  const cars = Array.from({ length: 6 }, (_, i) => vehicle(!i));
  const lamp = new T.Mesh(
    new T.SphereGeometry(0.5, 8, 6),
    new T.MeshBasicMaterial(),
  );
  lamp.position.set(789, 10.62, 580.5);
  const conductor = assembly([
    [0, 0.48, 0, 0.46, 0.9, 0.34, "#192434"],
    [0, 1.18, 0, 0.59, 0.76, 0.4, "#244052"],
    [0, 1.76, 0, 0.39, 0.4, 0.4, "#d7a47c"],
    [0, 1.98, 0, 0.56, 0.16, 0.56, "#15252c"],
    [0.65, 1.74, 0, 0.12, 1.25, 0.1, "#765944"],
    [1, 2.1, 0, 0.76, 0.53, 0.07, "#fa6231"],
  ]);
  group.add(...cars, lamp, conductor);
  const update = (r: Railway, elapsed: number) => {
    const t = clamp((elapsed - finalPush) / 60, 0, 1);
    // Accelerate from rest, clear the points as the second whistle sounds.
    const head = start + (junction - start + 20) * t * t + 13 * r.departure;
    for (const [i, car] of cars.entries()) {
      const arc = head - i * 19.75,
        p = sample(arc),
        v = sample(arc + 7).sub(sample(arc - 7));
      car.position.set(p.x, w.surface(p) + 0.48, p.z);
      car.rotation.y = Math.atan2(-v.z, v.x);
    }
    // Walk from the platform to the rear coach before the train pulls away.
    const boarding = r.saved ? clamp((elapsed - finalPush + 9) / 9, 0, 1) : 0;
    conductor.position.set(102 - 15 * boarding, 6.16, 773 - 7 * boarding);
    conductor.visible = boarding < 1;
    conductor.rotation.z = 0.18 * Math.sin(elapsed * 5);
    lamp.material.color.set(
      r.saved ? "#5fffb3" : r.signal.owner === 1 ? "#fd4625" : "#384149",
    );
    return head + boarding;
  };
  return { group, update, engine: cars[0] };
}
