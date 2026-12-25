// Run after npm run build. Replay all four unlocked endings without touching a player profile.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { endings } from "../src/ending.ts";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(r.url().slice(0, 100)));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.waitForSelector(".stage.selected");
  await page.evaluate(
    (ids) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("ridgeline");
        req.onsuccess = () => {
          const tx = req.result.transaction("data", "readwrite");
          tx.objectStore("data").put(
            { campaignStars: Array(20).fill(3), seenEndings: ids },
            "profile",
          );
          tx.oncomplete = () => resolve();
          tx.onerror = reject;
        };
      }),
    Object.keys(endings),
  );
  await page.reload();
  await page.locator("[data-do=endings]").tap();
  const archive = page.locator(".endingList button");
  assert.equal(await archive.count(), 4);
  const photo = (name) =>
    page.screenshot({
      path: "/tmp/ridge-ending-" + name + ".jpg",
      quality: 89,
    });
  await photo("archive");
  for (const [id, { title, scenes }] of Object.entries(endings)) {
    await page.locator(`[data-ending="${id}"]`).tap();
    assert.equal(await page.innerText(".ending h1"), title);
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.ok(await page.locator(".previousEnding").isDisabled());
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.innerText(".ending h1"), scenes[1].place);
    await page.keyboard.press("ArrowLeft");
    const images = new Set();
    for (const [n, scene] of scenes.entries()) {
      assert.equal(await page.innerText(".endingText p"), scene.text);
      const image = page.locator(".stills img.current");
      images.add(
        await image.evaluate(async (img) => {
          await img.decode();
          return img.src.slice(-180);
        }),
      );
      assert.equal(await page.locator(".folio .read").count(), n + 1);
      assert.equal(
        await page.locator(".folio b").count(),
        Number(n + 1 === scenes.length),
      );
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [568, 320],
        [844, 390],
        [768, 1024],
        [1366, 768],
      ]) {
        await page.setViewportSize({ width, height });
        const layout = await page.evaluate(() => {
          const caption = document.querySelector(".endingText");
          const fits = Array.from(
            document.querySelectorAll(
              ".ending button, .ending h1, .ending p, .folio, .endingTop>span",
            ),
          ).every((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.x >= 0 &&
              r.y >= 0 &&
              r.right <= innerWidth + 1 &&
              r.bottom <= innerHeight + 1
            );
          });
          return {
            fits,
            overflowX: caption.scrollWidth - caption.clientWidth,
            overflowY: caption.scrollHeight - caption.clientHeight,
          };
        });
        if (
          !layout.fits ||
          width === 1366 ||
          width === 390 ||
          (id === "B2" && (width === 320 || width === 568))
        )
          await photo(id + "-" + n + "-" + width);
        assert.ok(
          layout.fits && layout.overflowX <= 1 && layout.overflowY <= 1,
          JSON.stringify({ id, n, width, layout }),
        );
      }
      await page.locator(".nextEnding").tap();
    }
    assert.equal(images.size, scenes.length);
    await page.locator(".endingList").waitFor();
    console.log(id, title, scenes.length, "scenes OK");
  }
  await page.locator("[data-do=close]").tap();
  assert.ok(await page.locator(".stage.selected").isVisible());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
