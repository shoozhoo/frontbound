import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await openCampaign(page, 2);
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await click("brief");
  await page.clock.install();
  await click("start");
  await page.keyboard.press("Space");
  await page.waitForSelector("#planning:visible");
  assert.equal(await page.locator("[data-do=fit]").count(), 0);
  assert.equal(await page.locator("#roster .on").count(), 0);
  assert.equal(await page.innerText("#chosen"), "自軍の機体を選択");
  const tip = page.getByRole("tooltip");
  const keys = {
    resume: "Space",
    fast: "F",
    all: "Ctrl+A",
    box: "B",
    clear: "Esc",
    stop: "H",
    range: "R",
    register: "G",
    elevation: "E",
    map: "M",
  };
  for (const [action, key] of Object.entries(keys)) {
    const button = page.locator(`[data-do="${action}"]`).first();
    await button.hover();
    assert.equal(await tip.locator("kbd").innerText(), key);
    const box = await tip.boundingBox();
    assert.ok(
      box.x >= 0 &&
        box.x + box.width <= 1366 &&
        box.y >= 0 &&
        box.y + box.height <
          (await page.locator(".commands").boundingBox()).y &&
        box.y + box.height < (await button.boundingBox()).y,
    );
    if (action === "fast")
      await page.screenshot({ path: "/tmp/rl-speed-tip.png" });
  }
  for (const n of [1, 2, 3]) {
    await page
      .locator("[data-do=group]")
      .nth(n - 1)
      .hover();
    assert.deepEqual(await tip.locator("kbd").allInnerTexts(), [
      String(n),
      "Ctrl+" + n,
    ]);
  }
  await page.mouse.move(650, 450);
  assert.ok(await tip.isHidden());
  const press = (key) => page.keyboard.press(key);
  await press("Control+a");
  assert.equal(await page.locator("#roster .on").count(), 4);
  await press("g");
  await press("2");
  await press("Escape");
  assert.equal(await page.locator("#roster .on").count(), 0);
  await press("2");
  assert.equal(await page.locator("#roster .on").count(), 4);
  await press("Control+3");
  await press("Escape");
  await press("3");
  assert.equal(await page.locator("#roster .on").count(), 4);
  await press("b");
  assert.equal(await page.locator(".tools [data-do=box].on").count(), 1);
  await press("Escape");
  assert.equal(await page.locator(".tools [data-do=box].on").count(), 0);
  for (const label of ["索敵圏", "表示OFF", "攻撃圏"]) {
    await press("r");
    assert.equal(await page.innerText("[data-do=range]"), label);
  }
  await press("e");
  assert.equal(
    await page.getAttribute("[data-do=elevation]", "aria-pressed"),
    "true",
  );
  await press("e");
  await press("m");
  assert.ok(await page.locator("#map").isHidden());
  await press("m");
  assert.ok(await page.locator("#map").isVisible());
  const time = () => page.locator("#timer").innerText();
  const before = await time();
  const speed = page.locator("[data-do=fast]");
  assert.equal(await speed.count(), 1);
  await press("f");
  assert.equal(await speed.innerText(), "等速へ");
  await press("f");
  await speed.tap();
  assert.ok(await tip.isHidden());
  assert.equal(await speed.getAttribute("aria-pressed"), "true");
  assert.equal(await speed.innerText(), "等速へ");
  const stop = page.locator('.tools [data-do="stop"]');
  assert.ok(await stop.isDisabled());
  await click("all");
  assert.match(await page.locator("#chosen").innerText(), /4機選択中/);
  await page.locator("[data-do=register]").tap();
  await page.locator("[data-do=group]").first().tap();
  await click("clear");
  assert.equal(await page.locator("#roster .on").count(), 0);
  await page.locator("[data-do=group]").first().tap();
  assert.equal(await page.locator("#roster .on").count(), 4);
  await page.mouse.click(340, 382, { button: "right" });
  await page.keyboard.down("Shift");
  await page.mouse.click(211, 212, { button: "right" });
  await page.keyboard.up("Shift");
  assert.ok(await stop.isEnabled());
  await page.keyboard.press("h");
  assert.ok(await stop.isDisabled());
  assert.match(await page.innerText("#chosen"), /4機選択中/);
  assert.equal(await speed.getAttribute("aria-pressed"), "true");
  await page.clock.fastForward(12000);
  assert.equal(await time(), before);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ridgeline.battle")),
  );
  assert.ok(saved.units.filter((u) => !u.side).every((u) => !u.path.length));
  await page.mouse.click(340, 382, { button: "right" });
  assert.ok(await stop.isEnabled());
  await speed.tap();
  assert.equal(await speed.innerText(), "4倍速");
  await page.screenshot({ path: "/tmp/planning.jpg", quality: 95 });
  await click("settings");
  await click("close");
  await page.keyboard.press("Home");
  await page.clock.fastForward(3000);
  assert.equal(await time(), before);
  await click("resume");
  await page.clock.fastForward(5000);
  assert.notEqual(await time(), before);
  assert.ok(await stop.isEnabled());
  await stop.tap();
  assert.ok(await stop.isDisabled());
  assert.ok(await page.locator("#planning").isHidden());
  const stoppedAt = await time();
  await page.clock.fastForward(2000);
  assert.notEqual(await time(), stoppedAt);
  await page.setViewportSize({ width: 844, height: 390 });
  await click("pause");
  await click("clear");
  await click("all");
  await page.touchscreen.tap(407, 206);
  await page.screenshot({ path: "/tmp/planning-mobile.jpg", quality: 94 });
  await page.keyboard.press("Space");
  assert.ok(await page.locator("#planning").isHidden());
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [650, 900],
    [568, 320],
    [667, 375],
    [844, 390],
    [768, 1024],
    [834, 1060],
    [951, 720],
    [1024, 768],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () => document.querySelector("main").clientHeight === innerHeight,
      null,
      { timeout: 5000 },
    );
    const toggle = page.locator("#pauseToggle");
    const position = await toggle.boundingBox();
    assert.ok(
      position.x < 30 &&
        position.y + position.height >= height - 16 &&
        position.width >= 48 &&
        position.height >= 48,
    );
    await toggle.tap();
    assert.equal(await toggle.innerText(), "再開");
    assert.deepEqual(await toggle.boundingBox(), position);
    const layout = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      const p = rect("#pauseToggle"),
        f = rect("#fastToggle"),
        bar = rect(".commands"),
        orders = rect(".orderPanel"),
        groups = rect(".groupPanel"),
        map = rect(".mini");
      const keys = [...document.querySelectorAll(".commands button")];
      return {
        rows: new Set(keys.map((b) => b.getBoundingClientRect().top)).size,
        separate:
          f.width >= 44 &&
          f.height >= 44 &&
          f.top >= 0 &&
          (p.right <= f.left || f.bottom <= p.top) &&
          f.right <= bar.left &&
          p.right <= bar.left &&
          (orders.right + 8 <= groups.left ||
            orders.bottom + 8 <= groups.top) &&
          (bar.right <= map.left || bar.top >= map.bottom),
        inside:
          keys.length === 9 &&
          keys.every((b) => {
            const r = b.getBoundingClientRect();
            const target = document.elementFromPoint(
              r.x + r.width / 2,
              r.y + r.height / 2,
            );
            return (
              r.width >= 44 &&
              r.height >= 48 &&
              r.right <= bar.right + 1 &&
              b.scrollWidth <= b.clientWidth &&
              target?.closest("button") === b
            );
          }),
      };
    });
    console.log(width, height, layout);
    assert.ok(layout.separate && layout.inside);
    assert.equal(layout.rows, [320, 390, 568, 667].includes(width) ? 2 : 1);
    if ([320, 390, 568, 768, 834, 844].includes(width))
      await page.screenshot({
        path: "/tmp/pause-" + width + ".jpg",
        quality: 92,
      });
    await toggle.tap();
    assert.equal(await toggle.innerText(), "一時停止");
    assert.ok(await page.locator("#planning").isHidden());
  }
  assert.deepEqual(errors, []);
  console.log("Planning, camera, settings, touch and resume OK");
} finally {
  await browser.close();
}
