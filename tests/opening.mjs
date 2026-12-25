import { chromium } from "playwright";
import assert from "node:assert/strict";
import { opening } from "../src/chronicle.ts";
import { loadProgress } from "./fixtures/campaign.mjs";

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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(r.url().slice(0, 100)));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  const start = page.locator("[data-do=prepare]");
  const replay = page.locator("[data-do=opening]");
  const reader = page.locator("dialog.chronicle[open]");
  const forward = reader.locator(".nextEnding");
  const heading = reader.locator("h1");
  await start.waitFor();
  assert.match(await start.innerText(), /オープニングへ/);
  assert.equal(await replay.count(), 0);
  await start.tap();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  assert.ok(await reader.locator(".previousEnding").isDisabled());
  assert.equal(new Set(opening.map((scene) => scene.image)).size, 5);
  const clipped = [];
  for (const [i, scene] of opening.entries()) {
    assert.equal(await heading.innerText(), scene.heading);
    assert.equal(await reader.locator("p").textContent(), scene.text);
    const still = reader.locator("img.current");
    await still.evaluate((el) => el.decode());
    assert.equal(await still.getAttribute("alt"), scene.alt);
    assert.equal(await page.locator(".setup").count(), 0);
    for (const [width, height] of [
      [1366, 768],
      [768, 1024],
      [390, 844],
      [320, 568],
      [568, 320],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await reader.evaluate((el) =>
        [
          ...el.querySelectorAll(
            ".endingTop, .endingText, h1, p, .endingNav, button",
          ),
        ]
          .filter(
            (node) =>
              node.scrollWidth > node.clientWidth + 1 ||
              node.scrollHeight > node.clientHeight + 1,
          )
          .map((node) => [
            node.className || node.tagName,
            node.scrollWidth - node.clientWidth,
            node.scrollHeight - node.clientHeight,
          ]),
      );
      if (overflow.length) clipped.push([scene.image, width, overflow]);
      if ([1366, 390, 568].includes(width))
        await page.screenshot({
          path: "/tmp/opening-" + i + "-" + width + ".png",
        });
    }
    if (i === opening.length - 1)
      assert.match(await forward.innerText(), /第1戦へ/);
    await forward.tap();
  }
  await page.locator(".inStory .setup").waitFor({ timeout: 45000 });
  assert.match(await page.innerText(".episode"), /途絶えた通信/);
  await page.locator("[data-do=menu]:visible").first().tap();
  await page.reload();
  await replay.waitFor();
  assert.match(await start.innerText(), /ブリーフィングへ/);
  assert.equal(await page.locator(".stage").count(), 1);
  await replay.tap();
  assert.equal(await heading.innerText(), opening[0].heading);
  await page.keyboard.press("Escape");
  assert.ok(await reader.isHidden());
  await loadProgress(page, [1, 3]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.stage[data-i="2"]').tap();
  await page.screenshot({ path: "/tmp/opening-menu.png" });
  await replay.tap();
  for (const _ of opening) await forward.tap();
  assert.equal(
    await page.locator(".stage.selected").getAttribute("data-i"),
    "2",
  );
  assert.equal(await page.locator(".gold").count(), 4);
  assert.deepEqual(errors, []);
  assert.deepEqual(clipped, []);
  console.log(
    "Opening, five illustrations, six sizes, briefing, progress and replay OK",
  );
} finally {
  await browser.close();
}
