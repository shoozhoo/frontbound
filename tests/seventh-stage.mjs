import { openCampaign } from "./fixtures/campaign.mjs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
await mkdir("/tmp/lake07", { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 820 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  await p.addInitScript(() => {
    let seed = 300;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  p.setDefaultTimeout(18000);
  const click = (id, i) =>
    p
      .locator(
        '[data-do="' +
          id +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]'),
      )
      .first()
      .click();
  const photo = async (n) => {
    console.log(
      n,
      await p
        .locator("#timer,#missionStatus,#income,#radioGuide p,.verdict")
        .allInnerTexts(),
    );
    await p.screenshot({ path: "/tmp/lake07/" + n + ".jpg", quality: 94 });
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  await openCampaign(p, 6);
  await p.waitForSelector(".storyStage.selected");
  await p.locator(".mapPoint[data-i='6']").click();
  assert.match(await p.innerText(".storyStage.selected"), /堤の向こう側/);
  await photo("home");
  await size(390, 844);
  await photo("mobile");
  await size(844, 390);
  await photo("wide");
  for (const which of [".stage[data-i='0']", "[data-do=prepare]"]) {
    const box = await p.locator(which).boundingBox();
    assert.ok(box.y >= 50 && box.y + box.height <= 390);
  }
  await size(1366, 820);
  await click("prepare");
  await p.waitForSelector(".setup");
  await p.waitForSelector(".inStory");
  await p.waitForTimeout(750);
  await photo("summary");
  await click("nextLine");
  await p.waitForTimeout(750);
  await photo("story");
  await click("nextLine");
  await photo("sluice");
  await click("nextLine");
  await photo("walk");
  await click("brief", 0);
  await p.waitForTimeout(320);
  await photo("brief");
  await click("advance");
  await click("plus", 1);
  assert.equal(await p.innerText("#remaining"), "70");
  await photo("roster");
  await click("advance");
  assert.equal(await p.locator(".deployRoster button").count(), 13);
  await photo("deploy");
  const t = new Date("2026-01-01T00:00:00Z");
  await p.clock.install({ time: t });
  await p.clock.pauseAt(new Date(+t + 60000));
  const skip = async (n) => {
    await p.clock.fastForward(n * 1000);
    await p.clock.fastForward(200);
  };
  await click("start");
  await p.clock.fastForward(32);
  await photo("battle");
  await size(390, 844);
  await skip(0.2);
  await photo("battle-mobile");
  await size(844, 390);
  await skip(0.2);
  await photo("battle-wide");
  await size(1366, 820);
  await click("pause");
  await click("bank", 0);
  await click("siteOrder", 0);
  await click("bank", 1);
  await click("siteOrder", 1);
  await click("resume");
  await skip(55);
  await photo("pump");
  await skip(42);
  await p.keyboard.press("Home");
  await skip(0.2);
  await photo("defense");
  await click("pause");
  await p.clock.resume();
  await p.reload();
  await p.waitForSelector(".polderGuide");
  assert.ok(await p.locator("#planning").isVisible());
  assert.match(await p.innerText("#missionStatus"), /300/);
  await click("bank", 1);
  await click("siteOrder", 2);
  await click("resume");
  await skip(750);
  await p.waitForSelector(".verdict");
  await photo("result");
  assert.match(await p.innerText(".epilogue"), /第2旅団/);
  assert.equal(await p.locator("[data-do=next]").count(), 1);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
