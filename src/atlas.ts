import { noise } from "./roadbed";

// A single fictional geography at both scales. All map coordinates use the
// 760 x 590 viewBox, including the HTML hit targets in stage selection.
const frontier =
  "M100 163 124 144 148 146 170 112 207 111 246 76 272 81 300 55 341 77 365 66 397 86 448 71 474 93 502 85 537 111 570 118 605 146";
const border =
  frontier +
  " 598 167 625 188 637 176 671 204 696 204 679 221 632 222 601 240 567 240 535 255 584 253 610 268 638 265 655 279 633 297 655 310 650 329 618 357 592 351 562 373 551 393 566 403 555 431 537 426 504 459 501 478 471 488 451 515 416 516 394 536 360 521 332 532 311 513 281 508 251 487 202 473 186 439 158 434 142 408 116 389 121 356 94 328 102 295 79 278 95 254 65 228 80 211 77 177Z";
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
let reliefImage = "";
function shadedRelief() {
  if (reliefImage) return reliefImage;
  const c = document.createElement("canvas");
  c.width = 1140;
  c.height = 885;
  const ctx = c.getContext("2d")!,
    img = ctx.createImageData(c.width, c.height);
  const above = new Float32Array(c.width);
  for (let j = 0, k = 0; j < c.height; j++) {
    let left = 0;
    for (let i = 0; i < c.width; i++) {
      const x = i / 1.5,
        y = j / 1.5;
      const band = (a: number) => Math.exp(-a * a);
      const ridge =
        band((y - 349 + 0.21 * (x - 365) + Math.sin(x / 42) * 17) / 45) +
        0.63 * band((y - 128 + 0.17 * x + 34 * Math.cos(x / 58)) / 66) +
        0.55 * band((x - 115 - y * 0.09) / 65);
      let n = 0;
      for (let r = 57, g = 1; r > 0.65; r *= 0.49, g *= 0.58)
        n += Math.abs(noise((x + y * 0.45) / r, (y - x * 0.22) / r) - 0.5) * g;
      const h = (1 - n) * (0.22 + ridge);
      const light = (h - left) * 118 + (h - above[i]) * 305;
      left = above[i] = h;
      const snow = Math.min(1, Math.max(0, (h - 0.39) * 2.2));
      const tone =
        22 * noise(x / 24, y / 24) +
        light +
        snow * 92 +
        (noise(i, j) - 0.5) * 12;
      img.data[k++] = 37 + tone + snow * 31;
      img.data[k++] = 77 + tone;
      img.data[k++] = 76 + tone + snow * 2;
      img.data[k++] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  reliefImage = c.toDataURL("image/jpeg", 0.91);
  return reliefImage;
}
export function atlas(index: number, names: string[], interactive = false) {
  const id = interactive ? "atlas" : "inset";
  return `<div class="country ${interactive ? "large" : "inset"}">
    <svg viewBox="0 0 760 590" role="img" aria-label="エルディア共和国全図　作戦地点は${names[index]}">
    <defs>
      <clipPath id="${id}-land"><path d="${border}"/></clipPath>
      <pattern id="${id}-grid" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M54 0H0V54" stroke="#b7ece4" opacity=".14" fill="none"/></pattern>
      <pattern id="${id}-hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#ea907a" opacity=".24"/></pattern>
    </defs>
    <rect width="760" height="590" fill="#0c2534"/>
    <path d="${border}" fill="none" stroke="#3a787f" stroke-width="28" opacity=".13"/>
    <path d="${frontier} L740 -12H-2V174Z" fill="#512e34"/>
    <path d="${frontier} L740 -12H-2V174Z" fill="url(#${id}-hatch)"/>
    <image href="${shadedRelief()}" width="760" height="590" clip-path="url(#${id}-land)"/>
    <path d="${border}" stroke="#96c1b7" fill="none" stroke-width="1.8"/>
    <path d="${frontier}" stroke="#ff9686" fill="none" stroke-width="3" stroke-dasharray="7 4"/>
    <g fill="none" stroke="#65bed2" stroke-width="3" opacity=".85">
      <path d="M222 112 Q280 128 295 151 T377 204 Q408 224 439 213 T498 239 L545 250"/>
      <path d="M453 115 Q480 149 457 164 T439 213 M302 366 Q375 398 383 436 T484 482"/>
      <path d="M385 266 Q407 242 402 217 M267 257Q216 311 105 299"/>
    </g>
    <g stroke="#d8d0aa" stroke-width="1.5" opacity=".64" fill="none">
      <path d="M174 116 197 180 258 197 302 146 372 130 415 166 482 155 516 201 528 247 576 310 523 375 415 426 377 449 273 432 220 388 179 303 132 251 197 180M179 303 242 271 301 252 392 233 462 257 528 247 M377 449 362 373 336 333 301 252 258 197 M392 233 415 166M220 388 319 392 362 373 469 380 523 375"/>
    </g>
    <path d="M${sites.map((p) => p.join(" ")).join(" L")}" fill="none" stroke="#f3d995" stroke-dasharray="7 6" stroke-width="2.7"/>
    <rect width="760" height="590" fill="url(#${id}-grid)"/>
    <g class="mapText" fill="#b9d5d9" font-size="15">
    <text x="360" y="31" fill="#ffb3ab" text-anchor="middle" letter-spacing="5">ドラヴェン国</text>
    <text x="238" y="252" text-anchor="middle" fill="#e2f3e7" letter-spacing="4" font-size="21">エルディア共和国</text>
    <text x="681" y="414" text-anchor="middle" fill="#74a8bb" letter-spacing="4">ラゼル海</text>
    <text x="131" y="397" transform="rotate(-13 131 397)" letter-spacing="4" paint-order="stroke" stroke="#13242a" stroke-width="3">ノルン山脈</text>
    <text x="396" y="455">首都 レイナ</text>
    <g fill="#e9f2e6">${[
      [197, 180],
      [258, 197],
      [415, 166],
      [179, 303],
      [220, 388],
      [362, 373],
      [523, 375],
      [576, 310],
      [392, 233],
      [469, 380],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4"/>`)
      .join("")}</g>
    <path d="M377 440l9 9-9 9-9-9Z" stroke="#fff4c8" stroke-width="2" fill="#17262c"/>
    <path d="M700 63l-9 30 9-6 9 6Z" fill="#dcebe5"/><text x="700" y="54" text-anchor="middle">N</text>
    <path d="M37 533v6h96v-6" stroke="#cfdfd8" fill="none" stroke-width="2"/><text x="37" y="559">0</text><text x="95" y="559">50 km</text>
    </g>
    ${sites.map(([x, y], i) => `<g transform="translate(${x},${y})" class="site ${index === i ? "current" : ""}"><circle r="23"/><circle r="16"/><text y="5" text-anchor="middle">${stageCode(i)}</text><text class="mapText" x="${i === 0 || i === 2 || i === 8 || i === 9 ? -27 : 27}" text-anchor="${i === 0 || i === 2 || i === 8 || i === 9 ? "end" : "start"}" y="${i === 3 ? 21 : i === 7 ? 17 : 5}">${names[i]}</text></g>`).join("")}
    </svg>
    ${interactive ? sites.map(([x, y], i) => `<button class="mapPoint" aria-label="${names[i]}" data-do="stage" data-i="${i}" style="left:${(100 * x) / 760}%;top:${(100 * y) / 590}%"></button>`).join("") : ""}
  </div>`;
}
