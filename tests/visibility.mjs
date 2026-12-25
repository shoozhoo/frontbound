import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 720 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  const click = (key) => page.click('[data-do="' + key + '"]');
  await click("prepare");
  await page.click(".chronicle .leaveEnding");
  await click("start");
  await page.keyboard.press("Home");
  await page.waitForTimeout(480);
  await page.screenshot({ path: "/tmp/visibility.jpg", quality: 94 });
  const grass = () =>
    page.locator("#map").evaluate((el) => {
      const c = el.getContext("2d");
      // The former northern sample (65,65) now lies on the western fork.
      return [
        [47, 77],
        [65, 150],
      ].map(([x, z]) => Array.from(c.getImageData(x, z, 1, 1).data));
    });
  const [far, near] = await grass();
  console.log({ far, near });
  assert.ok(far[1] < near[1] * 0.85);
  await click("all");
  const [far2, near2] = await grass();
  assert.deepEqual([far2, near2], [far, near]);
  await page.mouse.move(500, 415);
  await page.keyboard.down("Alt");
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(633, 415);
  await page.mouse.up({ button: "middle" });
  await page.keyboard.up("Alt");
  await page.waitForTimeout(350);
  await page.screenshot({ path: "/tmp/visibility-turned.jpg" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
