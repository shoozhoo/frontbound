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
  assert.equal(await page.locator("[data-do=mode],.modeTabs").count(), 0);
  assert.deepEqual(await page.locator(".stage em").allTextContents(), [
    "拠点制圧",
    "輸送車護衛",
    "司令部防衛",
  ]);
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
  for (const [i, name] of ["control", "escort", "defend"].entries()) {
    await page.reload();
    await page.click('.stage[data-i="' + i + '"]');
    if (!i) await shot("mission-menu");
    await click("prepare");
    await page.waitForSelector(".setup");
    await shot(name + "-brief");
    await click("start");
    await click("pause");
    assert.equal(
      await page.locator("#objectives [data-do=objective]").count(),
      [3, 2, 1][i],
    );
    if (i === 1) {
      await click("transport");
      assert.match(await page.innerText("#chosen"), /輸送車/);
      await click("range");
      await click("range");
      await shot("transport");
    }
    await click("briefing");
    assert.match(await page.innerText("dialog"), /副任務/);
    await click("close");
    await click("objective");
    await page.keyboard.press("Home");
    await shot(name + "-map");
    await click("resume");
    await page.setViewportSize({ width: 844, height: 390 });
    await shot(name + "-mobile");
    await page.setViewportSize({ width: 1366, height: 768 });
    console.log(name, "OK");
  }
  await page.reload();
  await page.click('.stage[data-i="0"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await page.clock.install();
  await click("start");
  await page.clock.fastForward(135000);
  assert.equal(
    await page.locator("#objectives [data-do=objective]").count(),
    3,
  );
  assert.ok(
    Number(await page.locator("#missionStatus b").last().innerText()) > 0,
  );
  await page.keyboard.press("Home");
  await shot("conquest");
  await page.clock.fastForward(240000);
  await page.waitForSelector("dialog[open]");
  assert.match(await page.innerText("dialog"), /制圧点/);
  assert.deepEqual(errors, []);
  console.log("control scoring OK");
} finally {
  await browser.close();
}
