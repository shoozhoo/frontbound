// Interpolating cubic splines in grid space. A shared knot stays on every
// branch, so a smoothed corner cannot pull the through road off its junction.
export type Knot = number[];
export function sampleTrails(paths: Knot[][]) {
  const tangent = (a: Knot, b: Knot) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  return paths.map((path) => {
    const samples: Knot[] = [path[0]];
    const directions = path.map((p, i) => {
      const prev = path[i - 1] ?? p,
        next = path[i + 1] ?? p;
      const d = tangent(prev, next);
      if (prev !== p && next !== p) return d;
      for (const road of paths) {
        const k = road.findIndex(([x, z]) => x === p[0] && z === p[1]);
        if (k <= 0 || k === road.length - 1) continue;
        const [x, z] = tangent(road[k - 1], road[k + 1]);
        const sign = d[0] * x + d[1] * z > 0 ? 1 : -1;
        return tangent(
          [0, 0],
          [x * sign + 0.45 * d[0], z * sign + 0.45 * d[1]],
        );
      }
      return d;
    });
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.ceil(5 * length);
      for (let j = 1; j <= n; j++) {
        const t = j / n,
          u = 1 - t;
        samples.push(
          a.map(
            (v, k) =>
              v * u * u * (1 + 2 * t) +
              b[k] * t * t * (1 + 2 * u) +
              Math.min(length, 6) *
                u *
                t *
                (u * directions[i - 1][k] - t * directions[i][k]),
          ),
        );
      }
    }
    return samples;
  });
}

export function corridor(paths: Knot[][], grid: number, rows = grid) {
  const mask = new Uint8Array(grid * rows);
  for (const path of paths)
    for (const [a, b] of path) {
      for (
        let z = Math.max(0, Math.ceil(b - 1.25));
        z <= Math.min(rows - 1, b + 1.25);
        z++
      )
        for (
          let x = Math.max(0, Math.ceil(a - 1.25));
          x <= Math.min(grid - 1, a + 1.25);
          x++
        )
          if ((x - a) ** 2 + (z - b) ** 2 <= 1.25 ** 2) mask[z * grid + x] = 1;
    }
  return mask;
}
