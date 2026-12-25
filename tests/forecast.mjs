import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const button = (name, i) =>
    page
      .locator(
        '[data-do="' +
          name +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]') +
          ":visible",
      )
      .first();
  const shot = async (name) =>
    page.screenshot({ path: "/tmp/approach-" + name + ".jpg", quality: 96 });
  const layer = page.locator("#forecast");
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await button("stage", 0).click();
  await button("prepare").click();
  await page.click(".chronicle .leaveEnding");
  await page.waitForSelector(".inStory .episode");
  await shot("tower");
  await button("brief", 0).click();
  await layer.waitFor();
  assert.equal(await layer.locator(".flow").count(), 4);
  assert.ok(await layer.locator(".march").first().isHidden());
  await shot("still");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const arrow = layer.locator(".march").first();
  await arrow.waitFor();
  const pos = async () =>
    arrow.evaluate((el) => {
      const { e, f } = el.getCTM();
      return [e, f];
    });
  const [x, y] = await pos();
  await shot("map");
  await page.waitForTimeout(400);
  const [u, v] = await pos();
  console.log("movement", [x, y], [u, v]);
  assert.ok(Math.hypot(x - u, y - v) > 6);
  await shot("next");
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1366, 820],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      (w) => document.querySelector("#forecast")?.viewBox.baseVal.width === w,
      width,
    );
    assert.equal(await layer.count(), 1);
    await shot(width);
  }
  await button("advance").click();
  await layer.waitFor();
  await button("advance").click();
  assert.equal(await layer.count(), 0);
  await button("brief", 0).click();
  await button("replay").click();
  assert.equal(await layer.count(), 0);
  await page.keyboard.press("Escape");
  await button("start").click();
  await button("pause").click();
  assert.equal(await layer.count(), 0);
  await button("objective", 1).click();
  await page.mouse.move(675, 410);
  await page.mouse.wheel(0, -1040);
  await page.waitForTimeout(700);
  await shot("overhead");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
