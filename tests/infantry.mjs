import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  await p.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  await p.click('.stage[data-i="0"]');
  await click("prepare");
  await p.click(".chronicle .leaveEnding");
  await p.waitForSelector(".setup");
  await p.screenshot({ path: "/tmp/rt-prep0.jpg", quality: 94 });
  await p.clock.install();
  await click("start");
  await click("pause");
  await p.waitForTimeout(180);
  assert.match(await p.innerText("#metreRule"), /m/);
  await p.screenshot({ path: "/tmp/rt-units.jpg", quality: 95 });
  await click("all");
  await click("objective");
  await p.mouse.click(640, 400, { button: "right" });
  assert.match(await p.innerText("#chosen"), /隊形移動/);
  await click("resume");
  await p.clock.fastForward(3000);
  await click("pause");
  await p.screenshot({ path: "/tmp/rt-formation.jpg", quality: 95 });
  await click("roster");
  await click("unit");
  console.log(await p.innerText("#chosen"));
  assert.match(await p.innerText("#chosen"), /乗車中/);
  await p.screenshot({ path: "/tmp/rt-carrier.jpg", quality: 94 });
  await click("objective");
  await click("resume");
  await p.clock.fastForward(52000);
  await click("pause");
  const label = await p.innerText("#objectives");
  console.log(label);
  assert.doesNotMatch(await p.innerText("#chosen"), /乗車中/);
  await p.screenshot({ path: "/tmp/rt-garrison.jpg", quality: 94 });
  assert.match(label, /A \+2/);
  assert.match(await p.innerText("#chosen"), /守備 ＋2点/);
  const oldRule = await p.innerText("#metreRule");
  await p.mouse.move(640, 400);
  await p.mouse.wheel(0, -1800);
  await p.waitForTimeout(500);
  assert.notEqual(await p.innerText("#metreRule"), oldRule);
  await p.screenshot({ path: "/tmp/rt-zoomscale.jpg", quality: 95 });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
