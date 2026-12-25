import { tr } from "./i18n.ts";
// Shared 24 × 20 silhouettes for the roster, the hangar and the map.
// Class colours identify equipment. Borders and health bars identify sides.
export const identity: Record<
  string,
  { label: string; color: string; path: string }
> = {
  cargo: {
    label: tr("輸送車"),
    color: "#ffd270",
    path: "M1 3H15V14H1Z M16 6H20L24 11V14H16Z M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  },
  wheel: {
    label: tr("偵察"),
    color: "#ffda69",
    path: "M1 14L2 9L7 8L10 4H17L21 9H23V14H21A4 4 0 0 0 13 14H11A4 4 0 0 0 3 14Z M9 8H14V6H11Z M4 15a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M14 15a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
  },
  track: {
    label: tr("戦車"),
    color: "#e1f0ce",
    path: "M2 10L5 8H7L8 4H16L17 6H24V8H17L22 10Z M4 11H20A3 3 0 0 1 20 18H4A3 3 0 0 1 4 11Z M5 14V15H19V14Z",
  },
  armor: {
    label: tr("装甲"),
    color: "#78c4ff",
    path: "M1 13V8L5 6H9V3H15V5H23V7H17L23 11V13Z M2 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M7 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M12 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M17 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  },
  foot: {
    label: tr("歩兵"),
    color: "#cddd85",
    path: "M8 5a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M4 19V14L8 10H16L20 14V19Z M0 12V8H6V10L2 14Z M18 8H24V14L18 10Z",
  },
  strike: {
    label: tr("突入"),
    color: "#ff9b87",
    path: "M1 5L10 9L12 0L14 9L23 5L21 11L15 14L17 19L12 16L7 19L9 14L3 11Z",
  },
  aa: {
    label: tr("防空"),
    color: "#8fafff",
    path: "M1 19V14H23V19Z M4 12L9 3L8 2L14 0L14 6L12 5L8 12Z M13 12L18 3L17 2L23 0V6L21 5L17 12Z",
  },
  ew: {
    label: tr("電子戦"),
    color: "#eaaaef",
    path: "M2 18H22V14H14V10H10V14H2Z M10 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M7 1Q2 6 7 11L9 9Q6 6 9 3Z M17 1Q22 6 17 11L15 9Q18 6 15 3Z M4 1Q0 6 4 11H2Q-2 6 2 1Z M20 1Q24 6 20 11H22Q26 6 22 1Z",
  },
  air: {
    label: tr("監視"),
    color: "#d8a5ff",
    path: "M4 0a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M20 0a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M4 12a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M20 12a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M5 7L8 4L12 8L16 4L19 7L15 10L19 13L16 16L12 12L8 16L5 13L9 10Z",
  },
  boat: {
    label: tr("水上艇"),
    color: "#79ebe6",
    path: "M1 10L12 6L23 10L19 16H5Z M6 6V3H10V0H14V3H18V6L12 4Z M2 18H22V20H2Z",
  },
  deploy: {
    label: tr("迫撃"),
    color: "#ffb375",
    path: "M3 14V9L8 6L12 8L21 0L24 3L14 11V14Z M1 16H20V19H1Z",
  },
  heli: {
    label: tr("ヘリ"),
    color: "#ffb2d8",
    path: "M5 1H24V3H16V5H19L24 10V13L20 15H11L7 11L2 9L0 4H3L5 7H9L11 5H14V3H5Z M16 7V10H21L18 7Z M11 15H13V17H19V15H21V17H23V19H8V17H11Z",
  },
};
export function insignia(mode: string) {
  const { color, path } = identity[mode];
  return `<svg class="insignia" aria-hidden="true" viewBox="0 0 24 20" style="color:${color}"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`;
}
