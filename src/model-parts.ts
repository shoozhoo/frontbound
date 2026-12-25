import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type XYZ = [number, number, number];
const up = new T.Vector3(0, 1, 0);
const zero: XYZ = [0, 0, 0];
export const sides = [-1, 1];

// X across the hull, Y up, Z forward. Bake the fixed parts of a model into
// one indexed mesh per finish, including local transforms.
export class Parts {
  private pieces = new Map<T.Material, T.BufferGeometry[]>();
  private frame = new T.Matrix4();
  pose(at: XYZ, turn: XYZ, draw: () => void) {
    const prev = this.frame;
    this.frame = prev
      .clone()
      .multiply(
        new T.Matrix4()
          .makeRotationFromEuler(new T.Euler(...turn))
          .setPosition(...at),
      );
    draw();
    this.frame = prev;
  }
  private add(
    shape: T.BufferGeometry,
    mat: T.Material,
    at: XYZ,
    turn: XYZ | T.Quaternion,
  ) {
    const q =
      turn instanceof T.Quaternion
        ? turn
        : new T.Quaternion().setFromEuler(new T.Euler(...turn));
    shape.applyMatrix4(
      new T.Matrix4()
        .makeRotationFromQuaternion(q)
        .setPosition(...at)
        .premultiply(this.frame),
    );
    shape.deleteAttribute("uv");
    if (!shape.index)
      shape.setIndex(
        Array.from({ length: shape.attributes.position.count }, (_, i) => i),
      );
    if (!this.pieces.has(mat)) this.pieces.set(mat, []);
    this.pieces.get(mat)!.push(shape);
  }
  box(m: T.Material, at: XYZ, dim: XYZ, r = 0, turn: XYZ = zero) {
    this.add(
      r ? new RoundedBoxGeometry(...dim, 1, r) : new T.BoxGeometry(...dim),
      m,
      at,
      turn,
    );
  }
  oval(m: T.Material, at: XYZ, radii: XYZ, turn: XYZ = zero, n = 16) {
    this.add(
      new T.SphereGeometry(1, n, Math.max(6, n / 2)).scale(...radii),
      m,
      at,
      turn,
    );
  }
  ring(m: T.Material, at: XYZ, r: number, section: number, turn: XYZ) {
    this.add(new T.TorusGeometry(r, section, 8, 28), m, at, turn);
  }
  rod(m: T.Material, a: XYZ, b: XYZ, r: number, end = r, n = 10) {
    const start = new T.Vector3(...a),
      axis = new T.Vector3(...b).sub(start);
    const mid = start.addScaledVector(axis, 0.5);
    this.add(
      new T.CylinderGeometry(end, r, axis.length(), n),
      m,
      [mid.x, mid.y, mid.z],
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
    );
  }
  cord(m: T.Material, r: number, ...points: XYZ[]) {
    this.add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
        points.length * 3,
        r,
        6,
      ),
      m,
      zero,
      zero,
    );
  }
  // Horizontal sections [height, half width, half depth, centre Z, centre X].
  // Vary their centres to model a shift of weight through the hips and knees.
  form(
    m: T.Material,
    sections: [number, number, number, number?, number?][],
    power = 1,
    wrinkle = 0,
    n = 20,
  ) {
    const vertices: number[] = [],
      indices: number[] = [];
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), power);
    sections.forEach(([y, w, d, z = 0, x = 0], i) => {
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n;
        const f =
          1 +
          wrinkle *
            (0.5 * Math.sin(5 * a + i * 0.5) + 0.5 * Math.cos(7 * a - i * 0.7));
        vertices.push(
          x + w * curve(Math.sin(a)) * f,
          y + wrinkle * w * Math.sin(a * 2 + i),
          z + d * curve(Math.cos(a)) * f,
        );
        if (i) {
          const a = n * (i - 1) + j,
            b = n * (i - 1) + ((j + 1) % n);
          indices.push(a, b, a + n, b, b + n, a + n);
        }
      }
    });
    const top = (sections.length - 1) * n;
    for (let j = 1; j < n - 1; j++)
      indices.push(0, j + 1, j, top, top + j, top + j + 1);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.add(g, m, zero, zero);
  }
  finish() {
    const group = new T.Group();
    for (const [mat, geos] of this.pieces) {
      const mesh = new T.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.pieces.clear();
    return group;
  }
}
export function finish(color: number, metalness = 0.12, roughness = 0.76) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}
