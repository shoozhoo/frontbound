import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const stage of [7, 10]) {
    const p = await browser.newPage({
      viewport: { width: 1366, height: 820 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(30000);
    const button = (action, i) =>
      p
        .locator(
          `[data-do="${action}"]${i === undefined ? "" : '[data-i="' + i + '"]'}:visible`,
        )
        .first();
    const tap = (action, i) => button(action, i).tap();
    const photo = (name) =>
      p.screenshot({
        path: `/tmp/ridge-deploy-${stage}-${name}.jpg`,
        quality: 90,
      });
    await p.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
    await tap("stage", stage - 1);
    await tap("prepare");
    await p.waitForSelector(".inStory");
    await tap("brief", 0);
    await p.waitForSelector("#situation:visible");
    await photo("map");
    await tap("brief", 2);
    const names = stage === 7 ? ["西隊", "東隊"] : ["北隊", "南隊"];
    const first = p.locator(".deployRoster [data-i='0'] em");
    const pins = p.locator("#deployGrid .occupied, #deployGrid .chosenPin");
    for (const [width, height] of [
      [1366, 820],
      [390, 844],
      [844, 390],
      [320, 568],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(250);
      await photo(width);
      assert.ok((await first.innerText()).includes(names[0]));
      assert.equal(await pins.count(), stage - 1);
      await tap("area", 1);
      assert.equal(await p.locator("#deployGrid .chosenPin").count(), 0);
      const cells = p.locator("#deployGrid .vacant");
      assert.ok(await cells.count());
      await cells.first().tap();
      assert.ok((await first.innerText()).includes(names[1]));
      assert.equal(await pins.count(), stage);
      await p.locator(".deployRoster [data-i='2']").tap();
      assert.equal(
        await button("area", 0).getAttribute("aria-pressed"),
        "true",
      );
      await tap("autoPlace");
      await p.locator(".deployRoster [data-i='0']").tap();
    }
    await tap("area", 1);
    await tap("locate");
    await tap("start");
    await tap("pause");
    await tap(stage === 7 ? "bank" : "division", 1);
    await photo("battle");
    assert.deepEqual(errors, []);
    console.log(stage, "two areas, touch placement, reset and sortie OK");
    await p.close();
  }
} finally {
  await browser.close();
}
