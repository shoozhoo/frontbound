import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  const click = (key) => page.click('[data-do="' + key + '"]');
  await click("prepare");
  await page.click(".chronicle .leaveEnding");
  await page.waitForSelector(".setup");
  await page.clock.install();
  await click("start");
  const read = () => page.locator("#score strong").allTextContents();
  assert.deepEqual(await read(), ["800.0", "550.0"]);
  await page.click("[data-do=objective]");
  await page.click("[data-do=all]");
  await page.mouse.click(683, 384, { button: "right" });
  await page.click("[data-do=clear]");
  await page.clock.fastForward(50000);
  await page.waitForFunction(
    () => Number(document.querySelector("#enemy-score").textContent) < 550,
  );
  const current = (await read()).map(Number);
  assert.ok(
    current[0] < 800 && current[1] < 550 && current.every((n) => n > 0),
  );
  console.log(current);
  await page.screenshot({ path: "/tmp/scores.jpg", quality: 94 });
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(
      await page
        .locator(".top")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().right <= innerWidth &&
            el.scrollWidth <= el.clientWidth,
        ),
    );
    await page
      .locator(".top")
      .screenshot({ path: "/tmp/score-" + width + ".png" });
  }
  await click("pause");
  const frozen = await read();
  await page.clock.fastForward(2000);
  assert.deepEqual(await read(), frozen);
  await click("resume");
  await page.clock.fastForward(300000);
  await page.waitForSelector("dialog[open]");
  assert.match(await page.locator("dialog").innerText(), /敵軍 0\.0/);
  assert.deepEqual(errors, []);
  console.log("Live scores, pause, result and narrow layouts OK");
} finally {
  await browser.close();
}
