import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 810 },
    hasTouch: true,
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const pick = (what, i) =>
    p
      .locator(
        '[data-do="' +
          what +
          '"]' +
          (i == null ? "" : '[data-i="' + i + '"]') +
          ":visible",
      )
      .first();
  const go = (what, i) => pick(what, i).click();
  const photo = async (name) => {
    await p.waitForTimeout(440);
    await p.screenshot({ path: "/tmp/rt-flow-" + name + ".jpg", quality: 94 });
    console.log(name);
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  await openCampaign(p);
  await p.waitForSelector(".stage");
  await photo("home");
  await p.locator(".mapPoint").nth(1).tap();
  assert.equal(await p.locator(".stage.selected").getAttribute("data-i"), "1");
  await size(390, 844);
  await photo("homePhone");
  await size(844, 390);
  await photo("homeWide");
  await size(1366, 810);
  await go("stage", 2);
  await go("prepare");
  await p.waitForSelector(".setup");
  await photo("brief");
  await go("atlas");
  await photo("atlas");
  await go("close");
  await go("advance");
  await go("plus", 0);
  await photo("formation");
  await go("advance");
  await photo("deploy");
  await go("piece", 4);
  const active = () =>
    p.locator(".deployRoster [aria-pressed=true]").innerText();
  assert.match(await active(), /追加/);
  const before = await active();
  await pick("locate").tap();
  const after = await active();
  assert.notEqual(before, after);
  await size(390, 844);
  await photo("placed");
  await go("brief", 0);
  await photo("phone");
  await size(844, 390);
  await photo("wide");
  await go("brief", 2);
  await photo("widePlace");
  await size(1280, 800);
  await p.clock.install();
  await go("start");
  await p.clock.fastForward(310000);
  await p.waitForSelector("dialog.debrief[open]");
  assert.match(await p.innerText(".verdict"), /敗北|辛勝|勝利|大勝/);
  await photo("results");
  await go("retry");
  await p.waitForSelector(".setup");
  await go("brief", 2);
  await go("piece", 4);
  assert.equal(await active(), after);
  await go("autoPlace");
  assert.equal(await active(), before);
  await go("menu");
  for (const i of [0, 1, 3]) {
    await go("stage", i);
    await go("prepare");
    await p.waitForSelector(".setup");
    await photo("brief" + i);
    await go("advance");
    await go("plus", i === 1 ? 2 : 0);
    await go("brief", 2);
    await go("area", 0);
    await photo("deploy" + i);
    await pick("locate").tap();
    await go("start");
    await go("pause");
    await go("menu");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
