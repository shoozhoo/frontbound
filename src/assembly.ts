import * as T from "three";
export type Part = [number, number, number, number, number, number, string];
export function assembly(parts: Part[]) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    parts.length,
  );
  parts.forEach(([x, y, z, a, h, d, color], i) => {
    mesh.setMatrixAt(
      i,
      new T.Matrix4().makeScale(a, h, d).setPosition(x, y, z),
    );
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}
