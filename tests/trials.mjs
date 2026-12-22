import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { units, campaign: allStages } = JSON.parse(
  readFileSync(new URL("../src/data.json", import.meta.url)),
);
const campaign = allStages.filter((s) => s.mission !== "finale");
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
    errors.push(e);
    console.log(e.message);
  });
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  const shot = async (name) => {
    await p.waitForTimeout(350);
    await p.screenshot({ path: "/tmp/rt-" + name + ".jpg", quality: 92 });
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  p.setDefaultTimeout(14000);
  await openCampaign(p);
  await p.waitForSelector(".stage");
  assert.equal(await p.locator(".stage:enabled").count(), campaign.length);
  await shot("home");
  await click("inspect");
  assert.equal(await p.locator(".carousel button").count(), 11);
  for (const [i, u] of units.entries()) {
    await p.click('.carousel button[data-i="' + i + '"]');
    assert.match(await p.innerText(".modelName"), new RegExp(u.name));
    assert.ok(!/NaN|Infinity|undefined/.test(await p.innerText(".specs")));
    if (!u.guns.length)
      assert.equal(await p.locator("#opponent").isDisabled(), true);
    await shot("model" + i);
  }
  await click("compare");
  assert.equal(await p.locator(".comparison tbody tr").count(), 11);
  await shot("compare");
  await click("close");
  for (const [i, s] of campaign.entries()) {
    await p.click('.stage[data-i="' + i + '"]');
    await click("prepare");
    await p.waitForSelector(".setup");
    const cost = s.preset.reduce((a, b) => a + units[b].cost, 0);
    const remaining = async () => Number(await p.innerText("#remaining"));
    assert.equal(await remaining(), s.budget - cost);
    assert.equal(await p.locator("article").count(), s.available.length);
    await shot("prep" + i);
    await click("advance");
    for (const j of s.available) {
      const minus = p.locator('[data-do=minus][data-i="' + j + '"]'),
        plus = p.locator('[data-do=plus][data-i="' + j + '"]');
      assert.ok(await minus.isDisabled());
      await plus.click();
      assert.equal(await remaining(), s.budget - cost - units[j].cost);
      await minus.click();
      assert.ok(await minus.isDisabled());
    }
    const extra = s.available.find((j) => units[j].cost <= s.budget - cost);
    const plus = p.locator('[data-do=plus][data-i="' + extra + '"]');
    let left = s.budget - cost;
    while (left >= units[extra].cost) {
      await plus.click();
      left -= units[extra].cost;
      assert.equal(await remaining(), left);
    }
    assert.ok(await plus.isDisabled());
    for (const j of s.available) {
      assert.equal(
        await p.locator('[data-do=plus][data-i="' + j + '"]').isEnabled(),
        units[j].cost <= left,
      );
    }
    if (i === 0) {
      await size(390, 844);
      await shot("phone");
      await size(844, 390);
      await shot("touch");
      await size(1366, 810);
    }
    await click("start");
    await click("pause");
    await click("roster");
    await shot("battle" + i);
    await click("unit");
    await click("all");
    await click("objective");
    await p.mouse.click(680, 405, { button: "right" });
    await click("resume");
    await p.waitForTimeout(450);
    await click("pause");
    await click("menu");
    console.log(s.name, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
