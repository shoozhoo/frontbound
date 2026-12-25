import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync("dist/" + path, "utf8");
const html =
  read("index.html") + "\n<!--\n" + read("THIRD_PARTY.txt") + "\n-->";
const image = readFileSync("dist/valley.jpg").toString("base64");
const css = read(html.match(/href="([^"]+\.css)"/)[1]).replaceAll(
  "../valley.jpg",
  "data:image/jpeg;base64," + image,
);
const scenery = ["terrain.jpg", "conifers.webp"]
  .map(
    (file) => {
      const [id, ext] = file.split(".");
      const mime = ext === "jpg" ? "jpeg" : ext;
      return `<script id="${id}-data" type="application/octet-stream">data:image/${mime};base64,${readFileSync("dist/" + file).toString("base64")}</script>`;
    },
  )
  .join("");
function embedArt(folder) {
  return readdirSync("dist/" + folder)
    .filter((name) => name.endsWith(".webp"))
    .map((name) => {
      const image = readFileSync("dist/" + folder + "/" + name).toString(
        "base64",
      );
      return `<script id="${folder}-${name.slice(0, -5)}" type="application/octet-stream">data:image/webp;base64,${image}</script>`;
    })
    .join("");
}
const artwork = embedArt("endings") + embedArt("chronicle");
const js = read(html.match(/src="([^"]+\.js)"/)[1]).replace(
  /<\/script/gi,
  "<\\/script",
);
writeFileSync(
  "dist/Frontbound.html",
  html
    .replace(
      "</body>",
      () =>
        scenery +
        artwork +
        `<script id="fleet-data" type="application/octet-stream">${readFileSync("dist/fleet.glb").toString("base64")}</script></body>`,
    )
    .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>")
    .replace(
      /<script type="module".*?<\/script>/,
      () => '<script type="module">' + js + "</script>",
    ),
);

// Keep a single-file, offline edition of the campaign guide for distribution.
const guide = readFileSync("docs/campaign.html", "utf8");
const atlas = readFileSync("docs/atlas.js", "utf8");
const atlasCss = readFileSync("docs/atlas.css", "utf8");
const relief = readFileSync("docs/eldoria-relief.webp").toString("base64");
writeFileSync(
  "dist/Campaign.html",
  guide
    .replace(
      '<link rel="stylesheet" href="./atlas.css" />',
      () => `<style>${atlasCss}</style>`,
    )
    .replace(
      '<script src="./atlas.js"></script>',
      () =>
        `<script>${atlas}
      customElements.get("frontbound-atlas").texture = "data:image/webp;base64,${relief}";</script>`,
    ),
);
