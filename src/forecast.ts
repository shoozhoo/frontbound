function pathData(points: number[][]) {
  const [x, y] = points[0];
  let d = `M${x},${y}`;
  for (let k = 1; k < points.length - 1; k++) {
    const [a, b] = points[k],
      [u, v] = points[k + 1];
    d += ` Q${a},${b} ${(a + u) / 2},${(b + v) / 2}`;
  }
  d += " L" + points.at(-1)!.join(",");
  return d;
}

// Keep route motion below objective labels and independent of the 3D renderer.
// The coordinates here are briefing estimates projected into HUD pixels.
export function showForecast(
  hud: HTMLCanvasElement,
  routes: number[][][],
  span: number,
) {
  // Keep the live SVG and animation clocks during drags. Regenerate the
  // arrows only when a large scale change calls for new spacing and speed.
  const current = document.getElementById("forecast");
  if (current) {
    const ratio = Number(current.dataset.span) / span;
    if (ratio >= 0.65 && ratio <= 1.6) {
      routes.forEach((points, i) => {
        current
          .querySelector("#approach-" + i)!
          .setAttribute("d", pathData(points));
        current
          .querySelector("#origin-" + i)!
          .setAttribute("transform", "translate(" + points[0].join(",") + ")");
      });
      return;
    }
    current.remove();
  }
  const ns = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(ns, "svg");
  layer.id = "forecast";
  layer.dataset.span = String(span);
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("viewBox", `0 0 ${hud.width} ${hud.height}`);
  const compact = Math.min(hud.width, hud.height) < 550;
  const size = compact ? 0.78 : 1;
  // Several patrols can share the same lane. Keep both origins and tips, but
  // avoid sending two sets of chevrons down the same stretch of road.
  const seen = new Set<string>();
  const paths = routes.map((points, i) => {
    const keys = points.map((p) => p.join(","));
    const shared = keys.filter((key) => seen.has(key)).length > keys.length / 2;
    for (const key of keys) seen.add(key);
    const [x, y] = points[0];
    const d = pathData(points);
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength();
    const count = Math.min(32, Math.max(1, Math.round(length / (115 * size))));
    const seconds = length / (54 * size);
    const id = "approach-" + i;
    const movers =
      shared || length < 32 * size
        ? ""
        : Array.from(
            { length: count },
            (_, k) =>
              `<g class="march"><animateMotion dur="${seconds}s" begin="-${(seconds * (k + 0.35)) / count}s" repeatCount="indefinite" rotate="auto"><mpath href="#${id}"/></animateMotion>
        <path transform="scale(${size})" d="M-7 -6 L2 0 -7 6" stroke="#481119" stroke-width="7"/>
        <path transform="scale(${size})" d="M-7 -6 L2 0 -7 6" stroke="#fff2ce" stroke-width="3.6"/>
      </g>`,
          ).join("");
    return {
      road: `<defs><path id="${id}" d="${d}"/></defs><use href="#${id}" stroke="#3e1018" stroke-width="${7 * size}" opacity=".87"/>
        <use href="#${id}" stroke="#ec5b51" stroke-width="${4 * size}"/>
        <use href="#${id}" class="flow" stroke="#ffb699" stroke-width="${2.4 * size}" stroke-dasharray="7 11"/>`,
      marks: `<use href="#${id}" marker-end="url(#advanceHead)"/>
        <g id="origin-${i}" transform="translate(${x},${y})"><g transform="scale(${length < 32 * size ? size * 0.68 : size})">
          <path d="M0 -7 L7 0 0 7 -7 0 Z" fill="#e33732" stroke="#3c121a" stroke-width="4"/>
          <path d="M0 -7 L7 0 0 7 -7 0 Z" stroke="#ffd4af" stroke-width="1.6"/>
        </g></g>${movers}`,
    };
  });
  layer.innerHTML = `<defs><marker id="advanceHead" markerUnits="userSpaceOnUse" orient="auto" viewBox="-14 -10 24 20" refX="0" refY="0" markerWidth="${24 * size}" markerHeight="${20 * size}">
    <path d="M7 0 -11 -8 -7 0 -11 8 Z" fill="#ff7763" stroke="#461421" stroke-width="2" stroke-linejoin="round"/>
  </marker></defs>
  <g fill="none" stroke-linejoin="round" stroke-linecap="round">
    ${paths.map((p) => p.road).join("")}
    ${paths.map((p) => p.marks).join("")}
  </g>`;
  hud.before(layer);
}
