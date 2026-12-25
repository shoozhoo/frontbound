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
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.waitForSelector(".stage");
  // Unlock only in this disposable browser context.
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const q = indexedDB.open("ridgeline");
        q.onsuccess = () => {
          const tx = q.result.transaction("data", "readwrite");
          tx.objectStore("data").put({ stars: [3, 3, 3] }, "profile");
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        };
        q.onerror = () => reject(q.error);
      }),
  );
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: "/tmp/" + name + ".jpg", quality: 94 });
    assert.deepEqual(errors, []);
  };
  await page.reload();
  await page.click('.stage[data-i="1"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await page.clock.install();
  await click("start");
  await click("pause");
  // Advance to the bridge while the artillery sets up behind the column.
  const order = () => page.mouse.click(683, 384, { button: "right" });
  await click("all");
  await click("objective");
  await order();
  await click("transport");
  await order();
  const gun = async () => {
    await click("roster");
    await page
      .locator("[data-do=unit]")
      .filter({ hasText: "移動式砲台" })
      .click();
  };
  await gun();
  const status = () => page.innerText("#chosen");
  console.log(await status());
  const rect = await page.locator("#map").boundingBox();
  await page.mouse.click(
    rect.x + 2 + (664 * (rect.width - 4)) / 1024,
    rect.y + 2 + (632 * (rect.height - 4)) / 1024,
  );
  await order();
  await click("resume");
  await page.clock.fastForward(12000);
  await click("pause");
  console.log(await status());
  assert.match(await status(), /移動中/);
  await click("resume");
  await page.clock.fastForward(35200);
  await click("pause");
  console.log(await status());
  await gun();
  await page.mouse.move(683, 384);
  await page.mouse.wheel(0, 1050);
  await shot("artillery-fire");
  assert.match(await status(), /次弾まで.*365m/);
  const frozen = await status();
  await page.clock.fastForward(5000);
  assert.equal(await status(), frozen);
  await click("resume");
  await page.clock.fastForward(3600);
  await click("pause");
  console.log(await status());
  assert.match(await status(), /次弾まで/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
