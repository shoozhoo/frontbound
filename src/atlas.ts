/// <reference types="vite/client" />
import "../docs/atlas.js";
import "../docs/atlas.css";
import relief from "../docs/eldoria-relief.webp?inline";
import { operations } from "./operation.ts";

// The standalone game embeds the same relief the guide loads from disk.
Object.assign(customElements.get("ridgeline-atlas")!, { texture: relief });

const sites = [
  [295, 103],
  [328, 136],
  [280, 180],
  [366, 207],
  [436, 179],
  [523, 248],
  [487, 281],
  [432, 304],
  [389, 280],
  [337, 335],
];
export const stageCode = (i: number) => String(i + 1).padStart(2, "0");

export interface NationalMap extends HTMLElement {
  camera: {
    x: number;
    y: number;
    angle: number;
    zoom: number;
    labels: boolean;
  };
  restore(camera?: NationalMap["camera"], follow?: boolean): void;
}

export function atlas(
  index: number,
  names: string[],
  mode: "menu" | "detail" | "preview" = "preview",
) {
  const points = sites.map((xy, i) => ({
    id: stageCode(i),
    name: names[i],
    place: operations[i].location.split("・")[0],
    xy,
  }));
  return `<ridgeline-atlas class="country ${mode === "menu" ? "large" : mode === "preview" ? "inset" : "detailMap"}" data-mode="${mode}" data-stages="${encodeURIComponent(JSON.stringify(points))}" data-selected="${stageCode(index)}"></ridgeline-atlas>`;
}
