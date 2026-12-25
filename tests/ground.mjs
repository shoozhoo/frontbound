import { loadProgress } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const tag = process.argv[2] || "after";
const url = process.argv[3]
  ? pathToFileURL(process.argv[3]).href
  : new URL("../dist/Frontbound.html", import.meta.url).href;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const shots = [
  [
    ["meadow", 450, 873],
    ["trail", 360, 824],
    ["road", 300, 696],
    ["foot", 310, 632],
    ["pine", 264, 488],
  ],
  [
    ["mud", 696, 712],
    ["grove", 840, 568],
  ],
  [
    ["snow", 330, 856],
    ["ice", 295, 744],
    ["hike", 312, 136],
  ],
];
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  for (const [i, locations] of shots.entries()) {
    await p.goto(url + "?stage=" + i);
    if (i === 0) await loadProgress(p, [2, 2]);
    await p.click('.stage[data-i="' + i + '"]');
    await click("prepare");
    await p.waitForSelector(".setup");
    await click("start");
    await click("pause");
    const rule = await p.innerText("#metreRule");
    await p.mouse.move(640, 400);
    await p.mouse.wheel(0, -3200);
    await p.waitForTimeout(550);
    assert.notEqual(await p.innerText("#metreRule"), rule);
    for (const [name, x, z] of locations) {
      const pos = await p.locator("#map").evaluate(
        (c, [x, z]) => {
          const r = c.getBoundingClientRect();
          return [
            r.left + c.clientLeft + (c.clientWidth * x) / 1024,
            r.top + c.clientTop + (c.clientHeight * z) / 1024,
          ];
        },
        [x, z],
      );
      await p.mouse.click(...pos);
      await p.mouse.move(640, 400);
      await p.waitForTimeout(550);
      const src = await p
        .locator("#scene canvas")
        .first()
        .evaluate((c) => c.toDataURL("image/jpeg", 0.975));
      assert.ok(src.length > 50000, name);
      writeFileSync(
        "/tmp/rt-" + tag + "-" + name + ".jpg",
        Buffer.from(src.split(",")[1], "base64"),
      );
      console.log(name, await p.innerText("#metreRule"));
    }
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
