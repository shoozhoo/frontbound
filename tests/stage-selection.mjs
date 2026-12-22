import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
  const cards = page.locator(".cards"),
    front = page.locator(".coursePanel.front");
  const selected = page.locator(".stage.selected");
  const action = page.locator('[data-do="prepare"]');
  const header = page.locator(".back .courseHandle");
  const atEnd = async () =>
    cards.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const photo = async (name) =>
    page.screenshot({ path: "/tmp/stagelist-" + name + ".png" });
  await selected.waitFor();
  assert.equal(await page.locator(".routes").count(), 0);
  assert.equal(await cards.locator(".stage").count(), 15);
  await photo("start");
  const area = await cards.boundingBox();
  const session = await page.context().newCDPSession(page);
  const touch = (type, f) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: f ? [{ x: area.x + 100, y: area.y + area.height * f }] : [],
    });
  await touch("touchStart", 0.92);
  for (let n = 8; n > 1; n--) await touch("touchMove", n / 10);
  await touch("touchEnd");
  await page.waitForFunction(
    () => document.querySelector(".cards").scrollTop > 50,
  );
  assert.equal(await page.evaluate(() => scrollY), 0);
  await atEnd();
  await photo("locked");
  await header.tap();
  assert.equal(await front.getAttribute("data-course"), "B");
  assert.ok(await action.isDisabled());
  assert.equal(await cards.locator(".stage:enabled").count(), 10);
  await photo("lockedB");
  await page.locator('.stage[data-i="9"]').tap();
  assert.ok(await action.isEnabled());

  async function profile(stars) {
    await page.evaluate(
      (campaignStars) =>
        new Promise((resolve, reject) => {
          const q = indexedDB.open("ridgeline");
          q.onsuccess = () => {
            const tx = q.result.transaction("data", "readwrite");
            tx.objectStore("data").put(
              {
                campaignStars,
                secondaryWins: ["11A", "12A", "13A", "13B", "14B"],
                seenEndings: ["A1", "B1"],
              },
              "profile",
            );
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
          };
        }),
      stars,
    );
    await page.reload();
    await selected.waitFor();
  }
  await profile(Array(10).fill(2));
  await atEnd();
  assert.equal(await front.getAttribute("data-course"), "A");
  assert.equal(await front.locator(".stage:enabled").count(), 1);
  await header.tap();
  assert.ok(await action.isDisabled());
  await header.tap();
  assert.equal(await selected.getAttribute("data-i"), "10");
  await profile(Array(20).fill(3));
  await atEnd();
  assert.equal(await front.getAttribute("data-course"), "B");
  await page.locator('.stage[data-i="17"]').tap();
  await header.tap();
  assert.equal(await selected.getAttribute("data-i"), "12");
  assert.equal(
    await page.locator(".site.current .mapText").textContent(),
    "砲声の谷",
  );
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [320, 568],
    [768, 1024],
    [844, 390],
    [568, 320],
    [820, 1180],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await atEnd();
    await photo(width);
    const layout = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect(),
        map = rect(".country"),
        list = rect(".cards"),
        btn = rect('[data-do="prepare"]');
      const rows = [...document.querySelectorAll(".stage")].map((s) =>
        s.getBoundingClientRect(),
      );
      return {
        fits:
          btn.bottom <= innerHeight + 1 &&
          list.top >= rect("header").bottom - 1 &&
          (map.bottom <= list.top + 1 || map.left >= list.right - 1),
        stacked: rows.every(
          (r, i) => r.height >= 44 && (!i || rows[i - 1].bottom <= r.top + 1),
        ),
        overflow: [
          ...document.querySelectorAll(
            ".stage,.cards,.courseHandle,.campaign .primary",
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.innerText),
        scrollY,
      };
    });
    console.log(width, layout);
    assert.deepEqual(layout, {
      fits: true,
      stacked: true,
      overflow: [],
      scrollY: 0,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await atEnd();
  await page.locator(".stage[data-i='14']").tap();
  const prev = await cards.evaluate((el) => el.scrollTop);
  const rail = await page.locator(".back .courseRail").boundingBox();
  await page.touchscreen.tap(rail.x + rail.width / 2, rail.y + rail.height / 2);
  assert.equal(await selected.getAttribute("data-i"), "19");
  assert.equal(await cards.evaluate((el) => el.scrollTop), prev);
  assert.equal(
    await page.locator(".site.current .mapText").textContent(),
    "国境の夜明け",
  );
  await action.tap();
  await page.waitForSelector(".inStory");
  await page.locator('[data-do="menu"]:visible').first().tap();
  await selected.waitFor();
  assert.equal(await selected.getAttribute("data-i"), "19");
  assert.ok(
    await selected.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        document.querySelector(".cards").getBoundingClientRect().bottom + 1,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
