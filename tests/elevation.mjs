import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
  });
  const failures = [];
  p.on("pageerror", (e) => failures.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") failures.push(e.text());
  });
  const button = (name) =>
    p.locator('[data-do="' + name + '"]:visible').first();
  const click = async (name) => button(name).click();
  const shot = async (name) => {
    await p.waitForTimeout(650);
    await p.screenshot({ path: "/tmp/rt-elev-" + name + ".jpg", quality: 94 });
  };
  const focus = async (x, z) => {
    const box = await p.locator("#map").boundingBox();
    await p.mouse.click(
      box.x + 2 + ((box.width - 4) * x) / 1024,
      box.y + 2 + ((box.height - 4) * z) / 1024,
    );
    await p.mouse.move(600, 360);
    await p.waitForTimeout(450);
  };
  await openCampaign(p, 2);
  await p.click('.stage[data-i="0"]');
  await click("prepare");
  await p.waitForSelector(".setup");
  await click("start");
  await click("pause");
  await click("roster");
  await click("unit");
  assert.match(await p.innerText("#chosen"), /標高/);
  await p.mouse.move(640, 400);
  await p.mouse.wheel(0, 1250);
  await click("range");
  await shot("sight");
  await button("elevation").tap();
  assert.equal(await button("elevation").getAttribute("aria-pressed"), "true");
  await focus(400, 213);
  await shot("hill");
  const high = await p.innerText("#probe span");
  console.log(high);
  assert.match(high, /標高 \d+m/);
  await focus(402, 696);
  const low = await p.innerText("#probe span");
  assert.notEqual(high, low);
  await p.keyboard.press("Home");
  await shot("map");
  await p.setViewportSize({ width: 844, height: 390 });
  await focus(190, 680);
  await shot("phone");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("portrait");
  await button("elevation").tap();
  assert.ok(await p.locator("#probe").isHidden());
  await p.setViewportSize({ width: 1180, height: 768 });
  for (const i of [1, 2]) {
    await p.reload();
    await p.click('.stage[data-i="' + i + '"]');
    await click("prepare");
    await p.waitForSelector(".setup");
    await click("start");
    await click("pause");
    await click("elevation");
    await p.keyboard.press("Home");
    await shot("stage" + (i + 1));
    assert.ok(await p.locator("#reliefKey").isVisible());
    await click("all");
    await click("range");
    await click("range");
    assert.equal(await button("range").getAttribute("data-range"), "off");
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
