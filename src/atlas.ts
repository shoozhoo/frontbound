/// <reference types="vite/client" />
import { tr } from "./i18n.ts";
import "../docs/atlas.js";
import "../docs/atlas.css";
import relief from "../docs/eldoria-relief.webp?inline";
import finales from "./scenarios.ts";
import { operations } from "./operation.ts";

// The standalone game embeds the same relief the guide loads from disk.
Object.assign(customElements.get("frontbound-atlas")!, {
  texture: relief,
  translate: tr,
});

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
  ...finales.map((d) => d.xy),
];
export const stageCode = (i: number) =>
  finales[i - 10]?.code ?? String(i + 1).padStart(2, "0");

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
  mode: "menu" | "detail" | "preview",
  unlocked: (i: number) => boolean,
) {
  const points = sites.flatMap((xy, i) => {
    if (!unlocked(i)) return [];
    if (
      i >= 10 &&
      (index < 10 || stageCode(i).at(-1) !== stageCode(index).at(-1))
    )
      return [];
    // Returning to the border and valley, separate the pins at the same site.
    const offset = mode !== "preview" && index >= 15 && (i === 18 || i === 19);
    return [
      {
        index: i,
        origin: offset ? xy : undefined,
        id: stageCode(i),
        name: names[i],
        place: operations[i].location.split(tr("・"))[0],
        xy: offset ? [xy[0] + 23, xy[1] - 22] : xy,
      },
    ];
  });
  return `<frontbound-atlas class="country ${mode === "menu" ? "large" : mode === "preview" ? "passageMap" : "detailMap"}" data-mode="${mode}" data-stages="${encodeURIComponent(JSON.stringify(points))}" data-selected="${stageCode(index)}"></frontbound-atlas>`;
}
