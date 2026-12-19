import * as T from "three";

// Metres in local axes (width, height, length). Measure the assembled model,
// including child transforms. Near and distant meshes share the same envelope.
const scales = new Map<string, T.Vector3>();
export function sizeModel(body: T.Object3D, key: string, dimensions: number[]) {
  let factor = scales.get(key);
  if (!factor) {
    const extent = new T.Box3()
      .setFromObject(body, true)
      .getSize(new T.Vector3());
    factor = new T.Vector3().fromArray(dimensions).divide(extent);
    scales.set(key, factor);
  }
  body.scale.copy(factor);
}
