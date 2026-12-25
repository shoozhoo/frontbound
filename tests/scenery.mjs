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
  for (const [i, name] of ["valley", "port", "snow"].entries()) {
    await page.reload();
    await page.click('.stage[data-i="' + i + '"]');
    await click("prepare");
    await page.waitForSelector(".setup");
    await click("advance");
    for (const id of [3, 4, 6])
      assert.equal(
        await page
          .locator('article [data-do="plus"][data-i="' + id + '"]')
          .count(),
        i === 2 ? 1 : 0,
      );
    if (i === 2) {
      await page.click('[data-do="minus"][data-i="1"]');
      await page.click('[data-do="plus"][data-i="4"]');
      const paths = await page
        .locator("article .insignia path")
        .evaluateAll((els) => els.map((e) => e.getAttribute("d")));
      assert.equal(new Set(paths).size, 7);
    }
    await shot(name + "-prep");
    await click("start");
    await shot(name + "-spawn");
    if (i === 2) {
      assert.equal(await page.locator("#roster .insignia").count(), 7);
      await click("roster");
      await shot("unit-list");
      await page
        .locator("[data-do=unit]")
        .filter({ hasText: "攻撃ヘリ" })
        .click();
      await page.mouse.move(683, 384);
      await shot("heli-field");
      assert.match(
        await page.innerText("#chosen"),
        /対地ミサイル 232m.*機関砲 120m/,
      );
      await click("roster");
      await page
        .locator("[data-do=unit]")
        .filter({ hasText: "偵察ドローン" })
        .click();
      await shot("drone-field");
      assert.match(await page.innerText("#chosen"), /自衛機銃 110m/);
      await click("range");
      await page.waitForFunction(() =>
        document.querySelector("#chosen")?.textContent.includes("索敵 260m"),
      );
      await click("clear");
      await page.keyboard.press("Home");
    }
    const rect = await page.locator("#map").boundingBox();
    await click("pause");
    await page.mouse.click(
      rect.x + rect.width * [0.3, 0.68, 0.275][i],
      rect.y + rect.height * [0.72, 0.678, 0.59][i],
    );
    await page.mouse.move(684, 384);
    await shot(name + "-trail");
    await click("resume");
    await page.mouse.click(
      rect.x + rect.width * [0.46, 0.34, 0.66][i],
      rect.y + rect.height * [0.67, 0.49, 0.67][i],
    );
    await page.mouse.move(684, 384);
    await shot(name + "-bridge");
    if (i === 0) {
      await page.mouse.click(
        rect.x + rect.width * 0.285,
        rect.y + rect.height * 0.48,
      );
      await page.mouse.move(680, 380);
      await shot("forest");
      await click("roster");
      await click("unit");
      await page.keyboard.press("Home");
      // West fork via the bridge road, then turn northeast around the ridge.
      await page.mouse.click(478, 514, { button: "right" });
      await page.keyboard.down("Shift");
      await page.mouse.click(341, 375, { button: "right" });
      await page.mouse.click(599, 271, { button: "right" });
      await page.keyboard.up("Shift");
      await shot("waypoints");
    }
    console.log(name, "OK");
  }
} finally {
  await browser.close();
}
