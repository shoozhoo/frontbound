import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const tap = (action) =>
    page.locator(`[data-do="${action}"]:visible`).first().tap();
  const ids = (selector) =>
    page
      .locator(selector)
      .evaluateAll((els) =>
        els.map((el) => Number(el.dataset.i ?? el.value)).sort((a, b) => a - b),
      );
  const verify = async (expected) => {
    assert.deepEqual(await ids(".carousel button"), expected);
    assert.deepEqual(await ids("#opponent option"), [-1, ...expected]);
    assert.equal(
      await page.innerText(".galleryBar [data-do=compare]"),
      `全${expected.length}種を比較`,
    );
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert.ok(await page.locator(".turntable canvas").isVisible());
  };
  await openCampaign(page);
  const battles = [
    [0, 7],
    [0, 2, 7],
    [0, 1, 2, 7],
    [1, 2, 5, 7],
    [0, 1, 2, 3, 5, 7],
    [0, 1, 2, 4, 5, 7],
    [0, 1, 2, 3, 4, 5, 7],
    [0, 1, 2, 3, 5, 7],
    [1, 2, 3, 5, 7, 8, 10],
    [1, 2, 3, 5, 6, 7, 8, 9, 10],
  ];
  for (const [i, expected] of battles.entries()) {
    await page.click(`.stage[data-i="${i}"]`);
    await tap("prepare");
    if (i === 3) {
      await tap("advance");
      await page.click('article [data-do=inspect][data-i="0"]');
      await verify([0, 1, 2, 5, 7]);
      await tap("close");
    }
    await tap("start");
    if (i === 0) {
      await tap("roster");
      await page.tap("#roster [data-do=inspect]");
    } else {
      await tap("pause");
      await page.tap("#planning [data-do=inspect]");
    }
    const time = await page.innerText("#timer");
    await verify(expected);
    await page.tap('.carousel [data-i="7"]');
    await verify(expected);
    assert.ok(expected.includes(Number(await page.inputValue("#opponent"))));
    if (i === 0) {
      for (const [width, height] of [
        [320, 568],
        [844, 390],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await verify(expected);
        await page.screenshot({ path: `/tmp/frontbound-gallery-${width}.jpg` });
      }
    }
    await tap("compare");
    await page.selectOption("#sortMetric", "7");
    assert.deepEqual(await ids(".comparison button"), expected);
    await page.tap('.comparison [data-i="7"]');
    await verify(expected);
    assert.equal(await page.getAttribute(".carousel .on", "data-i"), "7");
    await tap("close");
    assert.equal(await page.innerText("#timer"), time);
    assert.ok(await page.locator("[data-do=resume]").isVisible());
    await tap("menu");
    console.log("Stage", i + 1, "OK", expected);
  }
  await tap("inspect");
  assert.equal(await page.locator(".carousel button").count(), 11);
  assert.equal(await page.locator("#opponent option").count(), 13);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
