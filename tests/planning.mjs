import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await click("brief");
  await page.clock.install();
  await click("start");
  await page.keyboard.press("Space");
  await page.waitForSelector("#planning:visible");
  const time = () => page.locator("#timer").innerText();
  const before = await time();
  const speed = page.locator("[data-do=fast]");
  assert.equal(await speed.count(), 1);
  await speed.tap();
  assert.equal(await speed.getAttribute("aria-pressed"), "true");
  assert.equal(await speed.innerText(), "等速へ");
  const stop = page.locator('.tools [data-do="stop"]');
  assert.ok(await stop.isDisabled());
  await click("all");
  assert.match(await page.locator("#chosen").innerText(), /4機選択中/);
  await page.mouse.click(340, 382, { button: "right" });
  await page.keyboard.down("Shift");
  await page.mouse.click(211, 212, { button: "right" });
  await page.keyboard.up("Shift");
  assert.ok(await stop.isEnabled());
  await page.keyboard.press("h");
  assert.ok(await stop.isDisabled());
  assert.match(await page.innerText("#chosen"), /4機選択中/);
  assert.equal(await speed.getAttribute("aria-pressed"), "true");
  await page.clock.fastForward(12000);
  assert.equal(await time(), before);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ridgeline.battle")),
  );
  assert.ok(saved.units.filter((u) => !u.side).every((u) => !u.path.length));
  await page.mouse.click(340, 382, { button: "right" });
  assert.ok(await stop.isEnabled());
  await speed.tap();
  assert.equal(await speed.innerText(), "4倍速");
  await page.screenshot({ path: "/tmp/planning.jpg", quality: 95 });
  await click("settings");
  await click("close");
  await click("fit");
  await page.clock.fastForward(3000);
  assert.equal(await time(), before);
  await click("resume");
  await page.clock.fastForward(5000);
  assert.notEqual(await time(), before);
  assert.ok(await stop.isEnabled());
  await stop.tap();
  assert.ok(await stop.isDisabled());
  assert.ok(await page.locator("#planning").isHidden());
  const stoppedAt = await time();
  await page.clock.fastForward(2000);
  assert.notEqual(await time(), stoppedAt);
  await page.setViewportSize({ width: 844, height: 390 });
  await click("pause");
  await click("clear");
  await click("all");
  await page.touchscreen.tap(407, 206);
  await page.screenshot({ path: "/tmp/planning-mobile.jpg", quality: 94 });
  await page.keyboard.press("Space");
  assert.ok(await page.locator("#planning").isHidden());
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [951, 720],
    [1024, 768],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    const stopBounds = await stop.boundingBox();
    assert.ok(stopBounds.width >= 34 && stopBounds.height >= 36);
    const toggle = page.locator("#pauseToggle");
    const position = await toggle.boundingBox();
    assert.ok(
      position.x < 30 &&
        position.y + position.height >= height - 16 &&
        position.width >= 48 &&
        position.height >= 48,
    );
    await toggle.tap();
    assert.equal(await toggle.innerText(), "再開");
    assert.deepEqual(await toggle.boundingBox(), position);
    const layout = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      const p = rect("#pauseToggle"),
        f = rect("#fastToggle"),
        bar = rect(".commands"),
        map = rect(".mini");
      return {
        rows: new Set(
          [...document.querySelectorAll(".tools button")].map(
            (b) => b.getBoundingClientRect().top,
          ),
        ).size,
        separate:
          f.width >= 44 &&
          f.height >= 44 &&
          f.top >= 0 &&
          (p.right <= f.left || f.bottom <= p.top) &&
          f.right <= bar.left &&
          p.right <= bar.left &&
          (bar.right <= map.left || bar.top >= map.bottom),
        inside: [...document.querySelectorAll(".tools button")].every(
          (b) => b.getBoundingClientRect().right <= bar.right + 1,
        ),
      };
    });
    console.log(width, height, layout);
    assert.ok(layout.separate && layout.inside);
    assert.equal(layout.rows, width <= 760 ? 2 : 1);
    if ([390, 768, 844].includes(width))
      await page.screenshot({
        path: "/tmp/pause-" + width + ".jpg",
        quality: 92,
      });
    await toggle.tap();
    assert.equal(await toggle.innerText(), "一時停止");
    assert.ok(await page.locator("#planning").isHidden());
  }
  assert.deepEqual(errors, []);
  console.log("Planning, camera, settings, touch and resume OK");
} finally {
  await browser.close();
}
