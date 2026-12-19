import { clamp, flying } from "./world.ts";

// Ground units use the same 4 m sight offset, which cancels in a difference.
// Air contacts keep their own engagement profiles and geometric line of sight.
export function heightDelta(
  source: string,
  from: number,
  to: number,
  target = "ground",
) {
  return flying(source) || flying(target) ? 0 : clamp(from - to, -30, 30);
}

export const sightFactor = (delta: number) =>
  1 + delta / (delta < 0 ? 150 : 100);
export function directFactor(delta: number) {
  // Linear interpolation between the 0, 15 and 30 m design points.
  return (
    1 +
    (delta >= 0
      ? delta / 300
      : delta >= -15
        ? delta / 500
        : -0.03 + (delta + 15) / 750)
  );
}
export function aimPoints(delta: number) {
  return Math.round(
    delta < 0
      ? (delta * 2) / 15
      : delta <= 15
        ? delta / 5
        : 3 + ((delta - 15) * 2) / 15,
  );
}
export function shotDelta(
  source: string,
  from: number,
  to: number,
  target?: string,
) {
  return source === "deploy" ? 0 : heightDelta(source, from, to, target);
}

export function underLedge(drop: number, distance: number) {
  return drop >= 8 && distance < drop * 2;
}
