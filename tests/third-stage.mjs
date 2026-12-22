import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 820 },
    hasTouch: true,
  });
  await p.addInitScript(() => {
    let seed = 121;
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
    await p.screenshot({ path: "/tmp/crossroads/" + n + ".jpg", quality: 94 });
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  await openCampaign(p, 2);
  await p.waitForSelector(".storyStage.selected");
  await p.locator(".mapPoint[data-i='2']").click();
  assert.match(await p.innerText(".storyStage.selected"), /麦畑の交差点/);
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
  await click("brief", 0);
  await photo("brief");
  await click("advance");
  await click("plus", 1);
  await photo("roster");
  await click("advance");
  assert.equal(await p.locator(".deployRoster button").count(), 5);
  await p.clock.install();
  const skip = async (n) => {
    await p.clock.fastForward(n * 1000);
    await p.clock.fastForward(200);
  };
  await click("start");
  await photo("battle");
  await size(390, 844);
  await skip(0.2);
  await photo("battle-mobile");
  await size(844, 390);
  await skip(0.2);
  await photo("battle-wide");
  await size(1366, 820);
  await click("pause");
  await click("all");
  await click("siteOrder", 1);
  await click("detach");
  await click("siteOrder", 0);
  await click("resume");
  await click("fast");
  await skip(4);
  assert.equal(await p.getAttribute("[data-do=fast]", "aria-pressed"), "true");
  await skip(7);
  assert.equal(await p.getAttribute("[data-do=fast]", "aria-pressed"), "false");
  await click("objective", 1);
  await skip(9);
  await photo("mill");
  await skip(22);
  await photo("score");
  assert.match(await p.innerText("#income"), /自軍 \+[1-6]\/秒/);
  await click("objective", 0);
  await skip(29);
  await photo("hill");
  await skip(15);
  await photo("defense");
  await skip(87);
  await photo("reserve");
  await skip(120);
  await photo("outcome");
  await p.waitForSelector("#departure");
  await skip(2);
  await photo("ambulance");
  await click("debrief");
  await p.waitForSelector(".debrief[open]");
  await photo("result");
  assert.match(await p.innerText(".epilogue"), /救急車/);
  assert.match(await p.innerText(".debrief"), /制圧点/);
  await click("retry");
  await p.waitForSelector(".setup");
  await click("advance");
  await click("minus", 1);
  await click("plus", 2);
  await click("plus", 0);
  await click("start");
  await click("pause");
  await click("all");
  await click("siteOrder", 2);
  await click("detach");
  await click("siteOrder", 0);
  await click("resume");
  await skip(298);
  await p.waitForSelector("#departure");
  assert.match(await p.innerText("#departure"), /南の農道/);
  await skip(3);
  await photo("bypass");
  await skip(4);
  await p.waitForSelector(".debrief[open]");
  assert.match(await p.innerText(".epilogue"), /裏道/);
  await click("retry");
  await p.waitForSelector(".setup");
  await click("start");
  await skip(301);
  await skip(3);
  await p.waitForSelector(".debrief[open]");
  assert.match(await p.innerText(".verdict"), /敗北/);
  await click("menu");
  await p.reload();
  await p.waitForSelector(".storyStage.selected");
  assert.ok((await p.locator(".stage[data-i='2'] .stars .gold").count()) > 0);
  assert.equal(await p.locator(".stage[data-i='1'] .stars .gold").count(), 2);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
