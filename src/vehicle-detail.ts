import * as T from "three";
import { Parts, finish, sides } from "./model-parts.ts";

const rubber = finish(0x21221f, 0, 0.91),
  lug = finish(0x302f29, 0.17, 0.81),
  black = finish(0x181a18),
  steel = finish(0x474940, 0.49, 0.54),
  rim = finish(0x878375, 0.58, 0.43),
  olive = finish(0x5e6247),
  plate = finish(0x737257),
  strap = finish(0x383829),
  canvas = finish(0x69644c, 0, 0.94),
  sand = finish(0x92846b, 0, 0.96),
  red = finish(0x93371f),
  light = finish(0xffdea1),
  glass = finish(0x253438, 0.59, 0.17),
  brass = finish(0xa48750),
  grey = finish(0x848984),
  orange = finish(0xba6d2e);
light.emissive.set(0x8f6937);
const tau = Math.PI * 2;
function roll(p: Parts, x: number, y: number, z: number, w: number, r: number) {
  p.rod(canvas, [x - w / 2, y, z], [x + w / 2, y, z], r, r * 0.97, 18);
  for (const s of sides) {
    const a = x + s * w * 0.32;
    p.rod(
      strap,
      [a - 0.036, y, z],
      [a + 0.036, y, z],
      r * 1.035,
      r * 1.035,
      20,
    );
    p.box(steel, [a, y + r, 0.01 + z], [0.089, 0.036, 0.075], 0.008);
    for (let i = 0; i < 4; i++)
      p.rod(
        i % 2 ? sand : strap,
        [x + s * (w * 0.5 + i * 0.008), y, z],
        [x + s * (w * 0.5 + (i + 1) * 0.008), y, z],
        r * (0.86 - i * 0.19),
      );
  }
  p.box(
    canvas,
    [x, y + 0.61 * r, z - 0.7 * r],
    [w * 0.98, r * 0.14, r * 0.65],
    0.02,
    [0.61, 0, 0],
  );
}
function camera(p: Parts, x: number, y: number, z: number, r: number) {
  for (const [d, f, m] of [
    [0, 1, black],
    [0.23, 0.94, steel],
    [0.34, 0.82, black],
    [0.39, 0.69, glass],
  ] as const)
    p.rod(m, [x, y, z + d * r], [x, y, z + (d + 0.12) * r], r * f, r * f, 20);
}
function grab(p: Parts, x: number, y: number, z: number, w: number) {
  p.cord(
    steel,
    0.017,
    [x - w / 2, y, z],
    [x - w * 0.43, y + 0.09, z],
    [x + w * 0.43, y + 0.09, z],
    [x + w / 2, y, z],
  );
}
// The same racks and window frames are present on a close-up battlefield
// model. Small hardware, panel seams and the wheel relief are studio-only.
function windscreen(
  p: Parts,
  z: number,
  y: number,
  w: number,
  h: number,
  detail: boolean,
) {
  for (const i of [-1, 0, 1])
    p.rod(
      steel,
      [i * w * 0.394, y, z],
      [i * w * 0.267, y + h, z - 0.54],
      0.042,
    );
  for (const s of sides) {
    p.rod(
      steel,
      [s * w * 0.49, y, z - 0.31],
      [s * w * 0.357, y + h, z - 0.81],
      0.055,
    );
    if (detail) {
      p.rod(
        black,
        [s * w * 0.24, y + 0.03, z + 0.02],
        [s * w * 0.18, y + h * 0.43, z - 0.23],
        0.017,
      );
      p.rod(
        rubber,
        [s * w * 0.075, y + h * 0.43, z - 0.21],
        [s * w * 0.31, y + h * 0.43, z - 0.21],
        0.024,
      );
    }
  }
}
function wheel(
  p: Parts,
  x: number,
  y: number,
  z: number,
  s: number,
  r: number,
  width: number,
) {
  const face = x + s * width * 0.5;
  for (let i = 0; i < 26; i++) {
    const a = (tau * i) / 26;
    p.pose([x, y, z], [-a, 0, 0], () => {
      for (const k of sides)
        p.box(
          lug,
          [width * 0.25 * k, r, 0.017 * k],
          [width * 0.54, 0.076, 0.108],
          0,
          [0, 0.27 * k, 0],
        );
    });
  }
  for (const [d, f, t, m] of [
    [0.033, 0.84, 0.022, rubber],
    [0.064, 0.71, 0.041, steel],
    [0.092, 0.64, 0.023, olive],
    [0.119, 0.48, 0.022, strap],
    [0.14, 0.33, 0.036, plate],
    [0.17, 0.21, 0.032, steel],
  ] as const)
    p.rod(
      m,
      [face + s * (d - t), y, z],
      [face + s * d, y, z],
      r * f,
      r * f,
      24,
    );
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10;
    for (const [d, f, m] of [
      [0.096, 0.543, black],
      [0.15, 0.265, rim],
    ] as const) {
      const q = y + r * f * Math.sin(a),
        v = z + r * f * Math.cos(a);
      p.rod(
        m,
        [face + s * (d - 0.012), q, v],
        [face + s * d, q, v],
        f > 0.4 ? 0.039 : 0.019,
        undefined,
        7,
      );
    }
  }
}
function runningGear(p: Parts, s: number) {
  for (let i = 0; i < 7; i++) {
    const z = (i - 3) * 0.836;
    for (const [x, r, c] of [
      [2.042, 0.338, steel],
      [2.078, 0.295, olive],
      [2.09, 0.224, strap],
      [2.12, 0.156, plate],
      [2.155, 0.094, steel],
    ] as const)
      p.rod(c, [s * (x - 0.048), 0.56, z], [s * x, 0.56, z], r, r, 20);
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      p.rod(
        rim,
        [s * 2.08, 0.56 + 0.192 * Math.cos(a), z + 0.192 * Math.sin(a)],
        [s * 2.115, 0.56 + 0.192 * Math.cos(a), z + 0.192 * Math.sin(a)],
        0.021,
        undefined,
        6,
      );
    }
  }
  // Distinct shoes run around the idlers and wrap under the hull.
  const track = [
    [-3.34, 0.99],
    [-3.34, 0.57],
    [-2.76, 0.06],
    [2.64, 0.06],
    [3.37, 0.58],
    [3.37, 1.03],
  ];
  for (let i = 1; i < track.length; i++) {
    const [z, y] = track[i - 1],
      dy = track[i][1] - y,
      dz = track[i][0] - z;
    const length = Math.hypot(dy, dz),
      count = Math.round(length / 0.205);
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      p.pose(
        [1.56 * s, y + t * dy, z + t * dz],
        [-Math.atan2(dy, dz), 0, 0],
        () => {
          p.box(steel, [0, 0, 0], [0.93, 0.103, (length / count) * 0.91]);
          for (const q of sides)
            p.box(
              rubber,
              [q * 0.185, -0.066, 0],
              [0.32, 0.052, (length / count) * 0.72],
            );
          p.rod(rim, [s * 0.462, 0, 0], [s * 0.484, 0, 0], 0.031, undefined, 7);
        },
      );
    }
  }
  for (let j = 0; j < 6; j++) {
    const z = (j - 2.5) * 1.05;
    p.box(olive, [s * 2.102, 1.126, z], [0.022, 0.26, 0.93], 0.008);
    for (const k of sides)
      p.box(
        steel,
        [s * 2.127, 1.45, z + k * 0.278],
        [0.053, 0.093, 0.206],
        0.018,
      );
  }
}
function armor(p: Parts, model: string, detail: boolean) {
  const tracked = model === "Atlas" || model === "Mesa",
    lynx = model === "Lynx";
  const front = tracked ? 3.55 : lynx ? 2.99 : 3.19;
  const wide = tracked ? 1.42 : lynx ? 0.91 : 0.84;
  if (lynx) {
    windscreen(p, 1.7, 1.97, 2.46, 0.68, detail);
    roll(p, 0, 2.1, -2.19, 1.88, 0.24);
    p.box(steel, [0, 1.37, 2.938], [1.08, 0.314, 0.043]);
  }
  for (const s of sides) {
    const x = wide * s;
    if (tracked) {
      if (detail) runningGear(p, s);
      p.box(
        steel,
        [s * 1.65, 1.63, 3.13],
        [0.72, 0.126, 0.53],
        0.024,
        [0.29, 0, 0],
      );
      p.box(olive, [s * 1.67, 1.4, -3.184], [0.74, 0.458, 0.198], 0.021);
    } else if (detail) {
      for (const z of lynx ? [-1.88, -0.37, 1.79] : [-2.16, -0.81, 0.7, 2.03])
        wheel(
          p,
          (lynx ? 1.38 : 1.37) * s,
          lynx ? 0.697 : 0.59,
          z,
          s,
          lynx ? 0.696 : 0.59,
          lynx ? 0.61 : 0.51,
        );
      if (lynx) {
        // Armoured door frames and external hinges.
        p.box(olive, [s * 1.444, 1.389, 0.64], [0.134, 0.932, 0.735], 0.032);
        p.box(steel, [s * 1.52, 1.61, 0.62], [0.032, 0.086, 0.29], 0.012);
        for (const h of [1.147, 1.588])
          p.box(rim, [s * 1.53, h, 0.949], [0.054, 0.104, 0.125], 0.014);
        p.rod(steel, [s * 1.04, 1.998, 1.376], [s * 1.51, 2.24, 1.12], 0.029);
      } else {
        p.box(steel, [s * 1.382, 1.797, -0.285], [0.095, 0.36, 4.13], 0.02);
        for (let j = 0; j < 5; j++) {
          const z = j * 0.799 - 1.9;
          p.box(
            j % 2 ? olive : plate,
            [s * 1.449, 1.79, z],
            [0.116, 0.329, 0.766],
            0.023,
            [0, 0, 0.27 * s],
          );
          for (const k of sides)
            p.rod(
              steel,
              [1.486 * s, 1.84, z + 0.293 * k],
              [1.526 * s, 1.84, z + 0.293 * k],
              0.026,
              undefined,
              6,
            );
        }
        grab(p, s * 0.55, 2.052, -2.51, 0.51);
        p.box(black, [s * 0.55, 1.51, -3.071], [0.244, 0.07, 0.052]);
      }
    }
    if (!detail) continue;
    const h = tracked ? 1.4 : 1.325;
    p.box(steel, [x, h, front - 0.133], [0.49, 0.246, 0.213], 0.04);
    for (const j of sides) {
      p.rod(
        black,
        [x + j * 0.108, h, front - 0.051],
        [x + j * 0.108, h, front],
        0.096,
      );
      p.rod(
        j === s ? brass : light,
        [x + j * 0.108, h, front],
        [x + j * 0.108, h, front + 0.018],
        0.073,
      );
    }
    p.cord(
      steel,
      0.019,
      [x - 0.222, h - 0.12, front + 0.023],
      [x - 0.225, h + 0.137, front + 0.026],
      [x + 0.225, h + 0.137, front + 0.026],
      [x + 0.22, h - 0.12, front + 0.023],
    );
    p.cord(
      steel,
      0.039,
      [x * 0.74, h - 0.31, front - 0.166],
      [x * 0.74, h - 0.411, front + 0.042],
      [x * 0.74, h - 0.51, front - 0.131],
    );
    const rear = tracked ? -3.34 : lynx ? -2.81 : -3.016;
    p.box(steel, [x, 1.183, rear], [0.345, 0.198, 0.153], 0.02);
    p.box(red, [x, 1.188, rear - 0.085], [0.242, 0.099, 0.028], 0.009);
  }
  if (!detail) return;
  if (lynx) {
    for (let j = 0; j < 6; j++)
      p.box(black, [0, 1.248 + j * 0.047, 2.972], [0.962, 0.026, 0.03]);
    camera(p, 0, 2.982, -0.842, 0.131);
    grab(p, -0.45, 1.898, 2.125, 0.37);
    for (const s of sides) {
      p.box(olive, [s * 0.93, 1.577, -2.796], [0.467, 0.533, 0.18], 0.025);
      p.rod(steel, [s * 0.746, 1.365, -2.89], [s * 1.1, 1.782, -2.89], 0.018);
      p.rod(steel, [s * 1.1, 1.365, -2.89], [s * 0.746, 1.782, -2.89], 0.018);
    }
  }
  if (tracked) {
    for (let i = 0; i < 6; i++)
      p.box(
        steel,
        [(i - 2.5) * 0.321, 1.113, 3.393],
        [0.3, 0.222, 0.14],
        0.017,
        [0.35, 0, 0],
      );
    for (const s of sides) {
      p.box(
        olive,
        [0.68 * s, 1.739, 2.737],
        [1.25, 0.072, 0.693],
        0.026,
        [0.298, 0, 0],
      );
      for (const k of sides)
        p.rod(
          steel,
          [0.68 * s + 0.405 * k, 1.76, 2.81],
          [0.68 * s + 0.405 * k, 1.85, 2.81],
          0.027,
        );
    }
  }
}
function turret(p: Parts, model: string, detail: boolean) {
  if (model === "Atlas") {
    roll(p, 0, 2.612, -1.981, 2.258, 0.294);
    for (const s of sides) {
      p.box(steel, [s * 0.805, 2.456, -1.866], [1.172, 0.148, 0.892], 0.031);
      p.box(olive, [s * 1.523, 2.445, 0.441], [0.352, 0.648, 1.862], 0.063, [
        0,
        0.06 * s,
        0.42 * s,
      ]);
      if (!detail) continue;
      for (let j = 0; j < 4; j++) {
        const z = -0.228 + j * 0.451;
        p.box(
          j % 2 ? olive : plate,
          [s * 1.59, 2.515, z],
          [0.352, 0.638, 0.431],
          0.028,
          [0, 0.06 * s, 0.42 * s],
        );
        p.rod(
          steel,
          [s * 1.758, 2.53, z],
          [s * 1.806, 2.558, z],
          0.036,
          undefined,
          6,
        );
        const x = s * (0.858 + j * 0.164);
        p.rod(
          steel,
          [x, 2.359, 1.471 - j * 0.028],
          [x * 1.08, 2.704, 1.864 - j * 0.028],
          0.079,
        );
        p.rod(
          black,
          [x * 1.08, 2.704, 1.864 - j * 0.028],
          [x * 1.085, 2.72, 1.89 - j * 0.028],
          0.061,
        );
      }
      p.cord(
        steel,
        0.028,
        [1.62 * s, 2.826, -1.653],
        [1.81 * s, 2.934, -1.595],
        [1.898 * s, 2.931, -0.649],
        [1.73 * s, 2.765, -0.508],
      );
      for (const z of [-1.422, -0.934, -0.591])
        p.box(strap, [s * 1.632, 2.877, z], [0.534, 0.025, 0.07]);
      grab(p, 0.88 * s, 2.962, 0.758, 0.338);
    }
    if (detail) {
      for (let j = 0; j < 9; j++)
        p.rod(
          steel,
          [0, 2.49, 2.181 + j * 0.074],
          [0, 2.49, 2.209 + j * 0.074],
          0.309 - j * 0.004,
        );
      camera(p, 0.46, 3.14, 0.519, 0.106);
      for (let j = 0; j < 10; j++) {
        const a = (tau * j) / 10;
        p.box(
          steel,
          [-0.45 + 0.442 * Math.cos(a), 3.079, -0.42 + 0.442 * Math.sin(a)],
          [0.081, 0.077, 0.122],
          0.01,
          [0, -a, 0],
        );
      }
      grab(p, -0.45, 3.149, -0.473, 0.27);
    }
  } else if (model === "Mesa") {
    roll(p, 0, 2.675, -2.057, 1.874, 0.211);
    for (const s of sides) {
      grab(p, 1.397 * s, 3.32, -0.27, 0.344);
      for (let j = 0; j < 3; j++)
        p.box(
          olive,
          [s * 1.618, 2.382, 0.514 + j * 0.285],
          [0.171, 0.427, 0.261],
          0.018,
        );
    }
  } else if (model === "Bison") {
    roll(p, 0, 2.57, -1.106, 1.297, 0.202);
    camera(p, -0.44, 3.057, 0.277, 0.118);
    for (const s of sides)
      for (let j = 0; j < 3; j++)
        p.rod(
          steel,
          [s * 0.826, 2.421, 0.32 + j * 0.17],
          [s * 1.049, 2.651, 0.43 + j * 0.17],
          0.066,
        );
  } else if (model === "Guardian") {
    for (const s of sides)
      for (const z of [-1.512, -0.845, -0.043]) {
        p.box(steel, [s * 1.116, 2.775, z], [0.972, 1.112, 0.067], 0.029);
        for (const h of [2.42, 3.123])
          p.box(plate, [s * 1.611, h, z], [0.051, 0.102, 0.131]);
      }
    for (let i = 0; i < 11; i++)
      p.box(steel, [(i - 5) * 0.143, 4, -0.94], [0.023, 0.64, 0.038]);
    camera(p, 0, 3.321, 0.651, 0.129);
  }
}

function aircraft(p: Parts, model: string) {
  if (model === "Kestrel") {
    for (const s of sides) {
      // Door surround, steps, riveted engine access covers and rotor linkages.
      p.cord(
        steel,
        0.029,
        [s * 0.658, 1.784, 1.123],
        [s * 0.697, 1.779, 1.994],
        [s * 0.604, 1.578, 3.414],
        [s * 0.32, 1.443, 4.262],
      );
      p.cord(
        steel,
        0.031,
        [s * 0.716, 1.013, 2.032],
        [s * 0.982, 0.986, 2.154],
        [s * 0.927, 0.939, 3.042],
        [s * 0.612, 0.948, 3.071],
      );
      for (const z of [1.361, 2.824])
        p.box(
          black,
          [s * (z > 2 ? 0.628 : 0.706), 1.721, z],
          [0.063, 0.052, 0.247],
          0.012,
        );
      for (let i = 0; i < 7; i++) {
        p.rod(
          rim,
          [s * 1.385, 2.315, -1.254 + i * 0.199],
          [s * 1.429, 2.315, -1.254 + i * 0.199],
          0.023,
          undefined,
          6,
        );
        p.box(
          steel,
          [s * 1.494, 1.479, 0.841 - i * 0.133],
          [0.709, 0.022, 0.035],
        );
      }
      p.rod(
        steel,
        [s * 0.734, 2.394, -0.44],
        [s * 0.193, 3.057, -0.291],
        0.064,
      );
      p.rod(rim, [s * 0.329, 2.706, -0.176], [s * 0.329, 3.404, -0.438], 0.035);
      p.rod(black, [s * 0.623, 1.745, 1.256], [s * 1.41, 1.712, 1.379], 0.026);
      p.box(steel, [s * 0.314, 1.175, 4.31], [0.189, 0.279, 0.36], 0.042);
    }
    camera(p, -0.14, 1.233, 4.985, 0.134);
    p.rod(steel, [0, 1.579, -2.86], [0, 0.977, -2.994], 0.024);
    p.rod(black, [0, 1.996, -5.883], [0, 2.637, -6.005], 0.02);
    p.rod(black, [0, 0.443, 5.136], [0, 0.443, 5.164], 0.083);
    return;
  }
  const kite = model === "Kite";
  for (const s of sides)
    for (const k of sides) {
      const x = s * (kite ? 2.18 : 1.55),
        z = k * (kite ? 1.91 : 1.34);
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        p.rod(
          steel,
          [x + 0.261 * Math.cos(a), 0.69, z + 0.261 * Math.sin(a)],
          [x + 0.261 * Math.cos(a), 0.96, z + 0.261 * Math.sin(a)],
          0.023,
        );
        if (kite && i % 3 === 0)
          p.box(
            steel,
            [x + 1.415 * Math.cos(a), 1.138, z + 1.415 * Math.sin(a)],
            [0.193, 0.04, 0.123],
            0.018,
            [0, -a, 0],
          );
      }
      p.cord(
        black,
        0.033,
        [0.413 * s, 0.777, 0.623 * k],
        [0.982 * s, 0.719, 0.897 * k],
        [x, 0.676, z],
      );
      p.rod(steel, [x, 0.51, z], [x, 0.573, z], 0.241);
      if (!kite) p.rod(black, [x, 0.522, z], [x, 0.389, z], 0.139, 0.09);
    }
  camera(p, 0, kite ? 0.59 : 0.681, kite ? 1.982 : 1.716, 0.148);
  for (const s of sides) {
    const y = kite ? 1.433 : 1.137;
    p.rod(
      steel,
      [s * 0.329, y - 0.09, -0.94],
      [s * 0.372, y + 0.37, -1.188],
      0.023,
    );
    for (let i = 0; i < 5; i++)
      p.box(
        lug,
        [s * (kite ? 0.665 : 0.474), y - 0.159, 0.11 + i * 0.128],
        [0.092, 0.12, 0.051],
        0.012,
      );
    if (!kite)
      for (const z of [0.363, -0.897])
        p.rod(steel, [s * 0.46, 0.54, z], [s * 0.46, 0.54, z + 0.114], 0.265);
  }
}
function launch(p: Parts) {
  windscreen(p, 0.998, 2.457, 2.55, 0.736, true);
  for (const s of sides) {
    p.cord(
      rim,
      0.031,
      [s * 1.59, 1.83, 2.23],
      [s * 1.327, 1.83, 3.02],
      [s * 0.389, 1.837, 4.716],
      [0, 1.837, 4.954],
    );
    for (const [x, z] of [
      [1.325, 3.02],
      [0.814, 3.992],
      [0.389, 4.716],
    ])
      p.rod(rim, [s * x, 1.404, z], [s * x, 1.832, z], 0.025);
    for (const z of [-3.292, -1.66, 0.061, 1.89]) {
      p.rod(rubber, [s * 1.812, 0.755, z], [s * 1.819, 1.326, z], 0.13);
      p.rod(steel, [s * 1.819, 1.326, z], [s * 1.59, 1.69, z], 0.017);
    }
    p.rod(steel, [0, 4.293, -1.115], [s * 0.671, 3.357, -1.157], 0.043);
    for (const z of [-1.081, -0.327, 0.327])
      p.rod(steel, [s * 1.23, 2.414, z], [s * 0.91, 3.238, z - 0.22], 0.046);
    p.rod(grey, [s * 0.916, 3.411, -0.847], [s * 0.916, 3.818, -0.847], 0.085);
    p.rod(
      s === 1 ? red : olive,
      [s * 0.916, 3.819, -0.847],
      [s * 0.916, 3.937, -0.847],
      0.091,
    );
  }
  camera(p, 0, 1.76, 2.933, 0.147);
  p.rod(grey, [0, 3.983, -1.115], [0, 4.274, -1.115], 0.308);
  for (let i = 0; i < 5; i++)
    p.rod(
      steel,
      [-0.289, 1.606, -2.183 - i * 0.188],
      [0.289, 1.606, -2.183 - i * 0.188],
      0.034,
    );
  for (const s of sides) {
    p.ring(orange, [s * 1.361, 2.034, -1.279], 0.261, 0.065, [
      0,
      Math.PI / 2,
      0,
    ]);
    // White bindings on the lifebuoy.
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4;
      p.pose([s * 1.361, 2.034, -1.279], [a, 0, 0], () =>
        p.box(grey, [0, 0.261, 0], [0.139, 0.139, 0.083], 0.03),
      );
    }
  }
}
function electronics(p: Parts) {
  for (const s of sides) {
    for (const z of [-1.76, -0.9, -0.04]) {
      for (let j = 0; j < 6; j++)
        p.box(steel, [s * 1.265, 2.272 + 0.047 * j, z], [0.046, 0.022, 0.462]);
      for (const k of sides)
        p.box(steel, [s * 1.266, 2.72, z + 0.276 * k], [0.04, 0.167, 0.057]);
    }
    for (const z of [-1.84, 0.27]) {
      p.rod(plate, [s * 0.93, 3.166, z], [s * 0.93, 3.593, z], 0.188, 0.159);
      p.rod(steel, [s * 0.93, 4.4, z], [s * 0.93, 4.798, z], 0.023, 0.011);
    }
    p.rod(steel, [s * 0.755, 3.047, -0.774], [0, 3.795, -0.774], 0.057);
  }
  for (let i = 0; i < 18; i++) {
    const a = (tau * i) / 18;
    p.box(
      steel,
      [1.338 * Math.cos(a), 4, -0.77 + 1.338 * Math.sin(a)],
      [0.124, 0.166, 0.062],
      0.018,
      [0, -a, 0],
    );
  }
}
const armorTypes = ["Lynx", "Atlas", "Bison", "Echo", "Guardian", "Mesa"];
export function fittings(body: T.Object3D, name: string, detail: boolean) {
  const p = new Parts();
  if (armorTypes.includes(name)) {
    armor(p, name, detail);
    if (detail && name === "Echo") electronics(p);
    const crown = body.getObjectByName(name + "_Crown");
    if (
      crown &&
      (detail || name === "Atlas" || name === "Mesa" || name === "Bison")
    ) {
      const top = new Parts();
      turret(top, name, detail);
      const group = top.finish();
      group.position.copy(crown.position).negate();
      crown.add(group);
    }
  } else if (detail) {
    if (name === "Skiff") launch(p);
    else aircraft(p, name);
  }
  const parts = p.finish();
  if (parts.children.length) body.add(parts);
}
