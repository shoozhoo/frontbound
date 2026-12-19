import * as T from "three";
import type { Batch } from "./terrain";
import { footpathCurve, noise } from "./roadbed";
import { step, width, dist, type World, type Point } from "./world";

// Low morning light from across the ridge. Bake the horizon at four metre
// intervals once, rather than rendering shadows every frame on phones.
export function passShade(w: World) {
  const n = width / 4,
    shade = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = 4 * i + 2,
        z = 4 * j + 2,
        y = w.surface({ x, z });
      let horizon = 0;
      for (let d = 5; d < 320; d *= 1.19) {
        const p = { x: x - 0.78 * d, z: z - 0.63 * d };
        if (p.x < 0 || p.z < 0) break;
        horizon = Math.max(horizon, (w.height(p) - y) / d);
      }
      shade[i + j * n] = Math.min(1, Math.max(0, (horizon - 0.32) * 1.7));
    }
  return (x: number, z: number) => {
    const a = Math.max(0, x / 4 - 0.5),
      b = Math.max(0, z / 4 - 0.5);
    const i = Math.min(n - 2, Math.floor(a)),
      j = Math.min(n - 2, Math.floor(b));
    const u = Math.min(1, a - i),
      v = Math.min(1, b - j),
      k = i + n * j;
    return (
      (1 - v) * ((1 - u) * shade[k] + u * shade[k + 1]) +
      v * ((1 - u) * shade[k + n] + u * shade[k + n + 1])
    );
  };
}

// On a steep grade, sample the rock by elevation so its bedding runs across
// the slope. The tread itself is drawn afterwards by the shared road shader.
export const passRock = `
  vec3 pos=vec3(metres.x,groundHeight,metres.y);
  vec3 face=normalize(cross(dFdx(pos),dFdy(pos)));
  float incline=1.-abs(face.y);
  vec2 strataUV=vec2(metres.x+.26*metres.y,groundHeight+.11*metres.x);
  vec3 shale=texture2D(granite,strataUV*.026+rock.rg*.08).rgb;
  float ledges=sin(strataUV.y*1.16+shale.g*4.+mask.b*7.);
  float slopeMask=smoothstep(.08,.30,incline+rock.g*.05);
  vec3 stone=mix(shale,rock,.2)*vec3(1.22,1.12,1.02)*(.96+.21*ledges+.28*rock.g+.33*face.x);
  castShade*=1.-.78*slopeMask;
  land=mix(land,stone,slopeMask);
  land*=mix(vec3(.96,1.,1.),vec3(1.18,1.09,.91),smoothstep(55.,123.,groundHeight));
`;

export function passWorks(w: World, b: Batch) {
  const up = new T.Vector3(0, 1, 0);
  function beam(
    a: Point,
    h: number,
    q: Point,
    k: number,
    thick: number,
    col: string,
  ) {
    const start = new T.Vector3(a.x, w.surface(a) + h, a.z);
    const end = new T.Vector3(q.x, w.surface(q) + k, q.z);
    const v = end.clone().sub(start);
    const size = new T.Vector3(thick, v.length() + 0.05, thick);
    const matrix = b.put(0, 0, 0, 1, 1, 1, col);
    matrix.compose(
      start.lerp(end, 0.5),
      new T.Quaternion().setFromUnitVectors(up, v.normalize()),
      size,
    );
  }
  // Short timber stair flights alternate with gravel landings. Use the same
  // ground samples as the visible footpath, including its small bends.
  const path = w.footpaths.flatMap((line, i) =>
    footpathCurve(line).slice(i ? 1 : 0),
  );
  let prev: Point | undefined;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      p = path[i],
      drop = w.surface(a) - w.surface(p);
    if (drop < 0.22 || p.z < 515 || p.z > 703) {
      prev = undefined;
      continue;
    }
    const dx = (p.x - a.x) / dist(p, a),
      dz = (p.z - a.z) / dist(p, a);
    const side = (u: Point, d: number) => ({
      x: u.x + dz * d,
      z: u.z - dx * d,
    });
    const steps = Math.ceil(drop / 0.23);
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        mid = { x: a.x + (p.x - a.x) * t, z: a.z + (p.z - a.z) * t };
      const wide = 1.85 + noise(mid.x, mid.z) * 0.3;
      b.put(
        mid.x,
        w.surface(mid) + 0.06,
        mid.z,
        wide,
        0.24,
        dist(a, p) / steps + 0.03,
        j % 2 ? "#92704a" : "#ae8756",
        undefined,
        Math.atan2(dx, dz),
      );
    }
    if (i % 3 === 0) {
      const post = side(p, 1.18);
      beam(post, -0.28, post, 1.05, 0.15, "#684f39");
      if (prev) beam(prev, 0.91, post, 0.91, 0.09, "#d0b994");
      prev = post;
    }
  }
  // Guard rail on the drop side of the asphalt and two warning signs at the apex.
  let prevRail: Point | undefined;
  for (let i = 2; i < w.paved.length; i += 2) {
    const [x, z] = w.paved[i],
      [u, v] = w.paved[i - 2];
    if (z < 29.4 || z > 43.2 || x > 27) {
      prevRail = undefined;
      continue;
    }
    const len = Math.hypot(x - u, z - v);
    const post = {
      x: (x + 0.5) * step + ((z - v) / len) * 6.2,
      z: (z + 0.5) * step - ((x - u) / len) * 6.2,
    };
    beam(post, -0.3, post, 0.95, 0.18, "#505452");
    if (prevRail) beam(prevRail, 0.85, post, 0.85, 0.33, "#b9b5a3");
    prevRail = post;
  }
  for (const z of [578, 604]) {
    const p = { x: 159, z };
    beam(p, -0.2, p, 2.5, 0.14, "#636967");
    b.put(
      p.x,
      w.surface(p) + 2.4,
      z,
      1.9,
      1.8,
      0.18,
      "#ebbd59",
      undefined,
      -0.55,
    );
    for (const side of [-1, 1])
      b.beam(
        p.x - 0.52,
        w.surface(p) + 2.4 + side * 0.52,
        p.x + 0.35,
        w.surface(p) + 2.4,
        z + 0.24,
        "#392915",
      );
  }
}
