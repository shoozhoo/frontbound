import { readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync("dist/" + path, "utf8");
const html =
  read("index.html") + "\n<!--\n" + read("THIRD_PARTY.txt") + "\n-->";
const image = readFileSync("dist/valley.png").toString("base64");
const css = read(html.match(/href="([^"]+\.css)"/)[1]).replaceAll(
  "../valley.png",
  "data:image/png;base64," + image,
);
const scenery = ["terrain", "conifers"]
  .map(
    (id) =>
      `<script id="${id}-data" type="application/octet-stream">${readFileSync("dist/" + id + ".png").toString("base64")}</script>`,
  )
  .join("");
const js = read(html.match(/src="([^"]+\.js)"/)[1]).replace(
  /<\/script/gi,
  "<\\/script",
);
writeFileSync(
  "dist/Ridgeline.html",
  html
    .replace(
      "</body>",
      () =>
        scenery +
        `<script id="fleet-data" type="application/octet-stream">${readFileSync("dist/fleet.glb").toString("base64")}</script></body>`,
    )
    .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>")
    .replace(
      /<script type="module".*?<\/script>/,
      () => '<script type="module">' + js + "</script>",
    ),
);
