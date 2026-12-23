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
      await p.locator("#timer,#radioGuide p,.verdict").allInnerTexts(),
    );
    await p.screenshot({ path: "/tmp/rail/" + n + ".jpg", quality: 94 });
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  const checkResult = async () => {
    const result = p.locator("dialog.debrief[open]");
    await result.waitFor();
    await p.clock.fastForward(200);
    const state = await result.evaluate((el) => {
      const panel = el.getBoundingClientRect();
      const grade = el.querySelector(".verdict").getBoundingClientRect();
      return {
        scrollable: el.scrollHeight > el.clientHeight,
        top: el.scrollTop,
        visible: grade.top >= panel.top && grade.bottom <= panel.bottom,
        focus: document.activeElement === el.querySelector("h2"),
      };
    });
    assert.deepEqual(state, {
      scrollable: true,
      top: 0,
      visible: true,
      focus: true,
    });
  };
  await openCampaign(p, 1);
  await p.waitForSelector(".storyStage.selected");
  await p.locator(".mapPoint[data-i='1']").click();
  assert.match(await p.innerText(".storyStage.selected"), /二度鳴る汽笛/);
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
  const summary = await p.innerText("#message");
  assert.match(summary, /ベルナ駅/);
  assert.match(summary, /北部の住民.*南.*避難列車/);
  assert.match(summary, /二度目の汽笛.*3分間.*線路の分岐/);
  await photo("summary");
  await click("nextLine");
  assert.equal(await p.innerText("#shotName"), "ベルナ駅");
  await photo("story");
  await click("brief", 0);
  assert.match(await p.innerText(".orderLead"), /駅を出ても.*分岐を守れ/);
  assert.match(await p.textContent(".mapOrders"), /残り1分で自動発車/);
  assert.match(await p.textContent(".optionalOrders"), /二度目の汽笛.*信号所/);
  await photo("brief");
  await click("advance");
  await click("plus", 2);
  await photo("roster");
  await click("advance");
  assert.equal(await p.locator(".deployRoster button").count(), 4);
  // Keep screenshot and viewport changes from advancing past the first whistle.
  const t = new Date("2026-01-01T00:00:00Z");
  await p.clock.install({ time: t });
  await p.clock.pauseAt(new Date(+t + 60000));
  const skip = async (n) => {
    await p.clock.fastForward(n * 1000);
    await p.clock.fastForward(200);
  };
  await click("start");
  await p.clock.fastForward(32);
  assert.match(await p.innerText("#radioGuide"), /ベルナ駅.*住民/);
  await photo("battle");
  await size(390, 844);
  await skip(0.2);
  await photo("battle-mobile");
  await size(844, 390);
  await skip(0.2);
  await photo("battle-wide");
  await size(1366, 820);
  await click("pause");
  assert.ok(await p.locator("[data-do=railOrder]").first().isDisabled());
  await click("all");
  await click("railOrder", 0);
  await click("resume");
  await skip(29);
  await photo("contact");
  await skip(12);
  await photo("west");
  await click("fast");
  await skip(1);
  assert.equal(await p.getAttribute("[data-do=fast]", "aria-pressed"), "true");
  await click("fast");
  await click("train");
  await skip(1);
  await photo("station");
  await click("roster");
  await click("unit", 3);
  await click("railOrder", 1);
  const until = async (left) => {
    let [m, s] = (await p.innerText("#timer")).split(":").map(Number);
    const diff = m * 60 + s - left;
    if (diff > 0) await skip(diff);
  };
  await click("fast");
  await skip(6);
  assert.equal(await p.getAttribute("[data-do=fast]", "aria-pressed"), "false");
  await photo("whistle");
  assert.match(await p.innerText("#radioGuide"), /一度目/);
  await p.clock.resume();
  await until(88);
  await photo("signal");
  await click("objective", 0);
  await until(55);
  await photo("final");
  await until(0);
  await p.waitForSelector("#departure");
  assert.match(await p.innerText("#departure"), /ベルナ駅/);
  await skip(3);
  await photo("departure");
  await size(844, 390);
  await skip(7);
  await checkResult();
  await photo("result");
  assert.match(
    await p.innerText(".epilogue"),
    /住民.*避難列車がベルナ駅.*分岐を通過/,
  );
  assert.match(await p.innerText(".epilogue"), /北部病院.*救急車/);
  await click("next");
  await size(1366, 820);
  assert.equal(await p.innerText(".chronicle h1"), "列車の去った駅");
  await p.click(".leaveEnding");
  await p.waitForSelector(".setup");
  assert.match(await p.innerText(".operationTitle"), /麦畑の交差点/);
  await click("menu");
  await p.locator(".storyStage[data-i='1']").click();
  await click("prepare");
  await p.waitForSelector(".setup");
  await click("advance");
  await click("plus", 2);
  await p.waitForSelector(".setup");
  await click("start");
  await skip(43);
  await photo("intrusion");
  assert.match(await p.innerText("#missionStatus"), /侵入 [1-9]/);
  await size(844, 390);
  await skip(27);
  await checkResult();
  assert.match(await p.innerText(".verdict"), /敗北/);
  await click("menu");
  await p.reload();
  await p.waitForSelector(".storyStage.selected");
  assert.ok((await p.locator(".stage[data-i='1'] .stars .gold").count()) > 0);
  assert.equal(await p.locator(".stage[data-i='0'] .stars .gold").count(), 2);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
