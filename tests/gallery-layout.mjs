import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.click("nav [data-do=inspect]");
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [320, 640],
    [844, 390],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    const results = await page.evaluate(() => {
      const readings = [];
      const dialog = document.querySelector("dialog"),
        specs = document.querySelector(".specs");
      dialog.scrollTop = dialog.scrollHeight;
      specs.scrollTop = specs.scrollHeight;
      const geometry = () =>
        ["dialog", ".turntable", ".rating", ".armament", ".carousel"].map(
          (sel) => {
            const { x, y, width, height } = document
              .querySelector(sel)
              .getBoundingClientRect();
            return [x, y, width, height];
          },
        );
      readings.push(geometry());
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        document.querySelector('.carousel [data-i="' + i + '"]').click();
        for (const value of ["-1", "1", "6", "7", "8", "9", "10", "11"]) {
          const select = document.querySelector("#opponent");
          select.value = value;
          select.dispatchEvent(new Event("change"));
          if (
            dialog.scrollWidth > dialog.clientWidth ||
            specs.scrollWidth > specs.clientWidth
          )
            throw new Error(
              "Weapon table overflow " + i + "/" + value + " at " + innerWidth,
            );
          readings.push(geometry());
        }
      }
      return readings;
    });
    console.log(width, height, "dialog heights", [
      ...new Set(results.map((r) => r[0][3])),
    ]);
    for (const r of results) assert.deepEqual(r, results[0]);
  }
} finally {
  await browser.close();
}
