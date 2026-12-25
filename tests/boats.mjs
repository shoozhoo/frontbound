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
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await click("advance");
  await page.click('[data-do=minus][data-i="1"]');
  await page.click('[data-do=plus][data-i="4"]');
  await page.clock.install();
  await click("start");
  await click("pause");
  const boat = async () => {
    await click("roster");
    await page.locator("[data-do=unit]").filter({ hasText: "水上艇" }).click();
    await page.mouse.move(683, 384);
    await page.mouse.wheel(0, 480);
  };
  await boat();
  await shot("boat-start");
  assert.match(await page.innerText("#chosen"), /水上艇/);
  await click("objective");
  await page.mouse.click(683, 384, { button: "right" });
  assert.match(await page.innerText("#notice"), /到達できません/);
  const rect = await page.locator("#map").boundingBox();
  await page.mouse.click(
    rect.x + 2 + (376 * (rect.width - 4)) / 1024,
    rect.y + 2 + (520 * (rect.height - 4)) / 1024,
  );
  await page.mouse.click(683, 384, { button: "right" });
  await click("resume");
  await page.clock.fastForward(12100);
  await click("pause");
  await boat();
  await shot("boat-bridge");
  await click("resume");
  await page.clock.fastForward(6500);
  await click("pause");
  await boat();
  await shot("boat-river");
  const position = await page.locator("#map").evaluate((el) => {
    const data = el.getContext("2d").getImageData(0, 0, 192, 192).data;
    const north = [];
    for (let i = 0; i < data.length; i += 4) {
      if (
        data[i] === 97 &&
        data[i + 1] === 251 &&
        data[i + 2] === 226 &&
        (i / 4) % 192 > 55
      )
        north.push(Math.floor(i / 768));
    }
    return Math.min(...north);
  });
  assert.ok(position < 132 && position > 90);
  console.log("Boat rejected HQ, sailed through southern bridge OK", position);
} finally {
  await browser.close();
}
