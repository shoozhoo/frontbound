import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 600 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  const click = (action) =>
    page
      .locator('[data-do="' + action + '"]:visible')
      .first()
      .click();
  const wait = (ms) => page.waitForTimeout(ms);
  await openCampaign(page, 2);
  // The camera centres on the terrain surface. Use the flat fields, since
  // the high ridge on stage 1 shifts the minimap outline toward the north.
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await click("start");
  // Keep all four sides of the camera outline within the minimap.
  await click("clear");
  await page.mouse.move(480, 300);
  await page.mouse.wheel(0, -750);
  await wait(350);
  const map = page.locator("#map");
  const r = await map.boundingBox();
  const mx = r.x + r.width / 2,
    my = r.y + r.height / 2;
  // Read the light viewport outline drawn on the minimap.
  async function center() {
    await wait(320);
    return map.evaluate((el) => {
      const pixels = el.getContext("2d").getImageData(0, 0, 192, 192).data;
      // Count bright pixels along each axis so isolated light terrain
      // and objective labels cannot be mistaken for the camera bounds.
      const columns = new Uint8Array(192),
        rows = new Uint8Array(192);
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 135 && pixels[i + 1] > 135 && pixels[i + 2] > 135) {
          columns[(i / 4) % 192]++;
          rows[Math.floor(i / 768)]++;
        }
      }
      return [columns, rows].map((counts) => {
        const edge = (n) => n > 18;
        const first = counts.findIndex(edge);
        if (first < 0) throw Error("Missing map outline");
        return (first + counts.findLastIndex(edge)) / 2;
      });
    });
  }
  const mouse = page.mouse;
  const reset = async () => {
    await mouse.click(mx, my);
    await mouse.move(480, 300);
  };
  await reset();
  const origin = await center();
  assert.ok(Math.abs(origin[0] - 96) < 3 && Math.abs(origin[1] - 96) < 4);
  for (const [x, y, dx, dy] of [
    [25, 300, -1, 0],
    [40, 300, 0, 0],
    [1, 300, -1, 0],
    [959, 300, 1, 0],
    [480, 1, 0, -1],
    [480, 599, 0, 1],
    [959, 1, 1, -1],
  ]) {
    await reset();
    await mouse.move(x, y);
    // Edge speed tapers toward the inner boundary. Sample until the
    // minimap registers movement, including on software-rendered Chrome.
    for (let n = 0; n < 8; n++) {
      const current = await center();
      if (!dx && !dy) {
        assert.deepEqual(current, origin);
        continue;
      }
      if (
        (!dx || (current[0] - origin[0]) * dx > 2) &&
        (!dy || (current[1] - origin[1]) * dy > 2)
      )
        break;
    }
    await mouse.move(480, 300);
    const after = await center();
    console.log(x, y, after);
    for (const [i, d] of [dx, dy].entries()) {
      const diff = after[i] - origin[i];
      assert.ok(d ? diff * d > 2 : Math.abs(diff) < 2);
    }
    assert.deepEqual(await center(), after);
  }
  await reset();
  await mouse.down();
  await mouse.move(958, 300);
  await wait(400);
  await mouse.up();
  await mouse.move(480, 300);
  assert.deepEqual(await center(), origin);
  await page.keyboard.down("ArrowLeft");
  // Wait for the minimap to repaint before releasing, as in the edge tests.
  for (let n = 0; n < 8; n++) {
    if ((await center())[0] < origin[0] - 2) break;
  }
  await page.keyboard.up("ArrowLeft");
  assert.ok((await center())[0] < origin[0] - 2);
  await mouse.move(mx, my);
  await mouse.down();
  await mouse.move(mx + 25, my - 25);
  await mouse.up();
  const drag = await center();
  assert.ok(drag[0] > 110 && drag[1] < 80);
  await page.touchscreen.tap(mx, my);
  assert.deepEqual(await center(), origin);
  await click("pause");
  await click("settings");
  await page.uncheck("#edgeScroll");
  await page.locator("#speed").focus();
  await page.keyboard.press("End");
  await click("close");
  await click("resume");
  await mouse.move(959, 300);
  await wait(500);
  assert.deepEqual(await center(), origin);
  // Grabbing the terrain works even with automatic edge scrolling disabled.
  await mouse.move(480, 300);
  await mouse.down({ button: "middle" });
  await mouse.move(620, 215, { steps: 4 });
  await mouse.up({ button: "middle" });
  const grabbed = await center();
  assert.ok(grabbed[0] < origin[0] - 5 && grabbed[1] > origin[1] + 5);
  await mouse.move(480, 300);
  assert.deepEqual(await center(), grabbed);
  await page.reload();
  await click("settings");
  assert.equal(await page.isChecked("#edgeScroll"), false);
  assert.equal(await page.inputValue("#speed"), "200");
  assert.deepEqual(errors, []);
  console.log("Scroll controls and settings OK");
} finally {
  await browser.close();
}
