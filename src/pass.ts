// Heights in metres. The two shelves meet at the western hairpin. Farther
// east the same contours close up into a rock face, broken by one wooded spur.
type Pass = { rise: number; bend: number; crest: number; foot: number };
const sat = (t: number) => Math.max(0, Math.min(t, 1));
const smooth = (t: number) => sat(t) ** 2 * (3 - 2 * sat(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function mountainPass(
  x: number,
  z: number,
  { rise, bend, crest, foot }: Pass,
) {
  const mid = (crest + foot) / 2;
  const east = Math.max(0, x - bend);
  const cuts = smooth((east - 1) / 9);
  const brow =
    mid + cuts * (0.75 + 1.14 * Math.sin(0.52 * x) + 0.47 * Math.cos(1.4 * x));
  const split = sat((mid - z) / mix(8, 3, cuts) + 0.5);
  const shelf =
    rise * 0.5 +
    (mid - z) * 3.05 +
    Math.max(0, east - 2) * 3.25 * (2 * split - 1);
  const ramp = rise * sat(shelf / rise);
  const wall = rise * smooth((brow - z) / 5 + 0.5);
  const plateau = mix(ramp, wall, smooth((x - 20) / 7));
  // A broad enough bench around the tread keeps all diagonal neighbours
  // legal for infantry. Its sides merge with the exposed cliff faces.
  const spine = 31.5 - 0.25 * (z - mid);
  const lane = 1 - smooth((Math.abs(x - spine) - 2.1) / 2.1);
  const trail = rise * sat((foot - z) / (foot - crest));
  const y = mix(plateau, trail, lane);
  const crag =
    x >= 12 && lane === 0 && Math.abs(z - brow) < (x < 19 ? 1.95 : 2.75);
  return { y, crag };
}
