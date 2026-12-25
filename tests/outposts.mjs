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
  for (const i of [2, 0, 1]) {
    await page.reload();
    await page.click('.stage[data-i="' + i + '"]');
    await click("prepare");
    await page.waitForSelector(".setup");
    await click("start");
    await click("pause");
    const focus = async (j) =>
      page.click('[data-do=objective][data-i="' + j + '"]');
    await focus(0);
    await shot("station-" + i + "-default");
    await page.mouse.move(683, 384);
    await page.mouse.wheel(0, i === 2 ? -720 : -940);
    if (i === 2) {
      await shot("headquarters");
      await page.setViewportSize({ width: 844, height: 390 });
      await focus(0);
      await shot("headquarters-mobile");
      await page.setViewportSize({ width: 1366, height: 768 });
      console.log("Headquarters OK");
      continue;
    }
    for (const j of i === 0 ? [1, 0, 2] : [0]) {
      await focus(j);
      await shot(i === 0 ? "station-0-" + "ABC"[j] : "station-bridge");
    }
    console.log(i, "OK");
  }
  await page.reload();
  await page.click('.stage[data-i="0"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await page.clock.install();
  await click("start");
  await click("pause");
  await click("objective");
  await click("all");
  await page.mouse.click(683, 384, { button: "right" });
  await click("clear");
  await click("resume");
  await page.clock.fastForward(60000);
  await click("pause");
  await page.mouse.move(683, 384);
  await page.mouse.wheel(0, -815);
  // The backdrop contains terrain and stations, excluding the HUD and units.
  async function flagPixels(ally) {
    return page
      .locator("#scene canvas")
      .first()
      .evaluate((el, ally) => {
        const { data } = el
          .getContext("2d")
          .getImageData(0, 0, el.width, el.height);
        let n = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i],
            g = data[i + 1],
            b = data[i + 2];
          if (
            ally ? r < 130 && g > 225 && b > 190 : r > 230 && g < 140 && b < 130
          )
            n++;
        }
        return n;
      }, ally);
  }
  await shot("station-ally");
  assert.ok((await flagPixels(true)) > 100);
  await page.click('[data-do=objective][data-i="2"]');
  await shot("station-enemy");
  assert.ok((await flagPixels(false)) > 100);
  console.log(await page.innerText("#missionStatus"));
} finally {
  await browser.close();
}
