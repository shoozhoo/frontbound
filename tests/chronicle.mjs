import assert from "node:assert/strict";
import { chromium } from "playwright";
import { illustrations, passages } from "../src/chronicle.ts";
import { nextStage } from "../src/ending.ts";
import { loadProgress } from "./fixtures/campaign.mjs";

const code = (i) =>
  i < 10 ? String(i + 1).padStart(2, "0") : 11 + (i % 5) + (i < 15 ? "A" : "B");
const transitions = new Map();
for (const grade of [2, 3]) {
  const stars = Array(20).fill(grade);
  for (let i = 0; i !== undefined; i = nextStage(i, stars)) {
    const to = nextStage(i, stars);
    if (to !== undefined) transitions.set(to, i);
  }
}
assert.equal(transitions.size, 19);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 768 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(r.url().slice(0, 80)));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await loadProgress(page, Array(20).fill(3));
  const tap = (selector) =>
    page.locator(selector).first().tap({ timeout: 45000 });
  const reader = page.locator("dialog.chronicle[open]");
  const clipping = [];
  for (const [i, from] of transitions) {
    const stage = '.stage[data-i="' + i + '"]';
    if (!(await page.locator(stage).count()))
      await tap(".coursePanel.back button");
    await tap(stage);
    await tap("[data-do=prepare]");
    await tap(".storyNav [data-do=brief]");
    await tap(".mapOrders summary:text('ここまでの戦況')");
    await tap("[data-do=passage]");
    const story = passages[code(i)];
    assert.ok(story);
    for (const [n, heading] of [story.title, story.destination].entries()) {
      assert.equal(await reader.locator("h1").innerText(), heading);
      const image = reader.locator("img.current");
      await image.evaluate((img) => img.decode());
      assert.equal(
        await image.getAttribute("alt"),
        illustrations[code(n ? i : from)],
      );
      assert.equal(await reader.locator(".passageMap .site").count(), n * 2);
      if (n)
        assert.equal(
          await reader.locator(".site.current .pinNumber").textContent(),
          code(i).slice(0, 2),
        );
      for (const [width, height] of [
        [390, 844],
        [320, 568],
        [568, 320],
        [1024, 768],
      ]) {
        await page.setViewportSize({ width, height });
        if (from === 0 && n === 0 && height > width) {
          const frame = await image.boundingBox();
          assert.ok(Math.abs(frame.width - width) < 1);
          assert.ok(Math.abs(frame.height - (width * 9) / 16) < 1);
        }
        const fit = await reader.evaluate((el) => {
          const elements = el.querySelectorAll(
            ".endingText, .endingTop, .endingNav, button, h1, p",
          );
          return [...elements].every(
            (node) =>
              node.scrollWidth <= node.clientWidth + 1 &&
              node.scrollHeight <= node.clientHeight + 1,
          );
        });
        if (!fit) clipping.push([i, n, width]);
        if ([1, 10, 15, 19].includes(i))
          await page.screenshot({
            path:
              "/tmp/ridge-story-" + code(i) + "-" + n + "-" + width + ".png",
          });
      }
      await tap(".nextEnding");
    }
    assert.ok(await reader.isHidden());
    if (i === 1) {
      await tap("[data-do=passage]");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowLeft");
      assert.equal(await reader.locator("h1").innerText(), story.title);
      await page.keyboard.press("Escape");
      assert.ok(await reader.isHidden());
    }
    await tap("[data-do=menu]:visible");
    assert.equal(
      await page.locator(".stage.selected").getAttribute("data-i"),
      String(i),
    );
    console.log(code(from), "→", code(i));
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(clipping, []);
} finally {
  await browser.close();
}
