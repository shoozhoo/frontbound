import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const url = new URL("../dist/Frontbound.html", import.meta.url).href;
  await page.goto(url);
  await page.waitForSelector(".stage");
  const t = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: t });
  await page.clock.pauseAt(new Date(+t + 60000));
  const loader = page.locator("#loading");
  const prepare = page.locator("[data-do=prepare]");
  const pos = await prepare.boundingBox();
  await prepare.tap();
  await page.tap(".chronicle .leaveEnding");
  await page.touchscreen.tap(pos.x + 10, pos.y + 12);
  assert.ok(await loader.isVisible());
  assert.match(await loader.innerText(), /途絶えた通信/);
  assert.match(await loader.innerText(), /地形を生成/);
  assert.ok(await page.locator("main").evaluate((el) => el.inert));
  await page.screenshot({ path: "/tmp/loading.jpg", quality: 94 });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.screenshot({ path: "/tmp/loading-mobile.jpg", quality: 94 });
  assert.ok(await loader.evaluate((el) => el.scrollWidth <= el.clientWidth));
  for (let i = 0; i < 5 && (await loader.isVisible()); i++) {
    await page.clock.runFor(16);
    if ((await loader.innerText()).includes("戦場を描画")) break;
  }
  assert.ok(await loader.isVisible());
  assert.match(await loader.innerText(), /戦場を描画/);
  await page.clock.runFor(80);
  assert.ok(await loader.isHidden());
  assert.ok(await page.locator(".setup").isVisible());
  assert.equal(await page.locator("#scene canvas").count(), 2);
  assert.equal(await page.locator("main").evaluate((el) => el.inert), false);
  await page.clock.resume();
  await page.click("[data-do=menu]");
  await prepare.tap();
  await page.waitForSelector(".setup");
  await page.tap("[data-do=start]");
  await page.waitForSelector("#pauseToggle");
  assert.ok(await loader.isHidden());
  assert.deepEqual(errors, []);
  console.log("Loading phases, repeated taps, reopening and battle OK");
} finally {
  await browser.close();
}
