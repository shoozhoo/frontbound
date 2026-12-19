import data from "./battles.json" with { type: "json" };
import { maps } from "../../src/world.ts";

// Simulation fixtures only. Never register these missions in the campaign.
Object.assign(maps, data.maps);
export const trials = data.stages;
export const routes = [
  {
    arrows: [
      [
        [27, 11],
        [10, 26],
      ],
      [
        [30, 11],
        [22, 28],
      ],
      [
        [32, 11],
        [37, 26],
      ],
    ],
  },
  {
    arrows: [
      [
        [54, 11],
        [46, 27],
      ],
      [
        [57, 11],
        [56, 24],
        [51, 32],
        [35, 32],
      ],
    ],
  },
  {
    arrows: [
      [
        [28, 11],
        [15, 30],
        [14, 40],
      ],
      [
        [30, 11],
        [37, 39],
        [21, 46],
      ],
    ],
  },
];
