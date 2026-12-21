import { contours } from "./contours";
import * as T from "three";
import { step, clamp, type World } from "./world.ts";
import { noise } from "./roadbed.ts";

// One connected surface per map. Build triangles only within a one-cell
// apron of blocked ground. Shared vertices remove seams between rock faces.
export function escarpment(
  w: World,
  granite: T.Texture,
  snow: T.Texture,
  topo: { value: number },
) {
  const grid = w.grid,
    subdivisions = 6,
    stride = grid * subdivisions + 1;
  const points: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const cache = new Int32Array(stride * (w.rows * subdivisions + 1)).fill(-1);
  const height = (x: number, z: number) => {
    const tile =
      w.tiles[clamp(z, 0, w.rows - 1) * grid + clamp(x, 0, grid - 1)];
    // The steep pass face is already modelled by the heightfield.
    return tile.rockFace ? 0 : tile.cliff;
  };
  function vertex(a: number, b: number) {
    const key = b * stride + a;
    if (cache[key] >= 0) return cache[key];
    const x = (a * step) / subdivisions,
      z = (b * step) / subdivisions;
    const grit = noise(x / 4, z / 4) - 0.5;
    const k = (x + (noise(z / 16, x / 12) - 0.5) * 6 + grit * 2) / step - 0.5,
      l = (z + (noise(x / 11, z / 14) - 0.5) * 6 + grit * 2) / step - 0.5;
    const i = Math.floor(k),
      j = Math.floor(l),
      u = k - i,
      v = l - j;
    let mask = 0,
      h = 0;
    for (let dx = 0; dx <= 1; dx++)
      for (let dz = 0; dz <= 1; dz++) {
        const y = height(i + dx, j + dz),
          weight = (dx ? u : 1 - u) * (dz ? v : 1 - v);
        if (y) {
          mask += weight;
          h += y * weight;
        }
      }
    const slope = clamp((mask - 0.12) / 0.76, 0, 1);
    const crest = noise(x / 29, z / 26),
      cracks = Math.abs(noise(x / 8, z / 13) - 0.45);
    const rise =
      (h / Math.max(mask, 0.01) + 9 * (crest - 0.5) + 7 * cracks + grit * 5) *
      slope *
      slope *
      (3 - 2 * slope);
    const offset = mask > 0.05 ? 0.85 : 0;
    points.push(
      x + offset * grit,
      w.surface({ x, z }) + rise - 1.2,
      z + offset * (noise(x, z) - 0.5),
    );
    const ao = 0.54 + 0.42 * slope + 0.28 * grit;
    colors.push(ao, ao, ao);
    return (cache[key] = points.length / 3 - 1);
  }
  for (const t of w.tiles) {
    let adjacent = false;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        if (height(t.x + i, t.z + j)) adjacent = true;
    if (!adjacent) continue;
    for (let i = 0; i < subdivisions; i++)
      for (let j = 0; j < subdivisions; j++) {
        const x = t.x * subdivisions + i,
          z = t.z * subdivisions + j;
        const a = vertex(x, z),
          b = vertex(x + 1, z),
          c = vertex(x, z + 1),
          d = vertex(x + 1, z + 1);
        if (
          Math.max(
            points[3 * a + 1],
            points[3 * b + 1],
            points[3 * c + 1],
            points[3 * d + 1],
          ) > 5
        )
          indices.push(a, c, b, b, c, d);
      }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      topo,
      stoneMap: { value: granite },
      snowMap: { value: snow },
      winter: { value: w.map.winter ? 1 : 0 },
    });
    const vary = "varying vec3 cliffPosition, cliffNormal;\n";
    s.vertexShader =
      vary +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
    cliffPosition=position;cliffNormal=normal;`,
      );
    s.fragmentShader =
      vary +
      contours +
      "uniform sampler2D stoneMap, snowMap; uniform float winter;\n" +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `
    vec3 q=cliffPosition*.021;
    vec3 n=normalize(cliffNormal);
    vec3 weights=pow(abs(n),vec3(4.));
    weights/=max(dot(weights,vec3(1.)),.001);
    vec3 granite=texture2D(stoneMap,q.yz).rgb*weights.x+texture2D(stoneMap,q.xz).rgb*weights.y+texture2D(stoneMap,q.xy).rgb*weights.z;
    float strata=sin(cliffPosition.y*1.34+q.x*6.+q.z*11.+granite.g*3.);
    granite*=vec3(1.08,1.,.92)*(.97+strata*.115);
    vec3 cap=texture2D(snowMap,q.xz*.7).rgb;
    float cover=smoothstep(.54,.9,n.y+granite.g*.42);
    diffuseColor.rgb=mix(granite,mix(granite*vec3(.76,.88,.62),cap,winter),cover);
    diffuseColor.rgb=reliefColour(diffuseColor.rgb,cliffPosition.y,topo);
   `,
      );
  };
  return new T.Mesh(geo, mat);
}
