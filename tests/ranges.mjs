import { startFixedBattle } from "./fixed-battle.mjs";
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
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  const chosen = () => page.innerText("#chosen");
  const shot = async (name) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: "/tmp/" + name + ".jpg", quality: 95 });
  };
  const colors = async (selector) =>
    page.locator(selector).evaluate((el) => {
      const pixels = el
        .getContext("2d")
        .getImageData(0, 0, el.width, el.height).data;
      const counts = { main: 0, secondary: 0, sight: 0, target: 0 };
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2];
        if (r === 255 && g === 184 && b === 77) counts.main++;
        if (r === 255 && g === 240 && b === 181) counts.secondary++;
        if (r === 255 && g === 189 && b === 86) counts.target++;
        if (r === 115 && g === 236 && b === 255) counts.sight++;
      }
      return counts;
    });
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await click("prepare");
  await page.click(".chronicle .leaveEnding");
  await page.waitForSelector(".setup");
  await page.clock.install();
  await startFixedBattle(page);
  await click("pause");
  const original = await colors("#overlay");
  await click("roster");
  await click("unit");
  assert.match(await chosen(), /中型戦車.*216m.*164m/);
  await page.mouse.move(683, 384);
  await page.mouse.wheel(0, 1600);
  await page.clock.runFor(250);
  await shot("range");
  const a = await colors("#overlay"),
    mini = await colors("#map");
  console.log({ original, a, mini });
  assert.ok(
    a.main > original.main + 200 && a.secondary > original.secondary + 100,
  );
  assert.ok(mini.main > 0 && mini.secondary > 0);
  await click("range");
  assert.match(await chosen(), /索敵 139m/);
  await page.waitForTimeout(400);
  const b = await colors("#overlay");
  assert.ok(
    b.sight > 200 &&
      b.main === original.main &&
      b.secondary === original.secondary,
  );
  await click("range");
  await page.waitForTimeout(350);
  assert.deepEqual(await colors("#overlay"), original);
  await click("range");
  await click("clear");
  await page.waitForTimeout(350);
  assert.deepEqual(await colors("#overlay"), original);
  await click("all");
  await click("objective");
  await page.mouse.click(683, 384, { button: "right" });
  await click("resume");
  await page.clock.fastForward(70500);
  await click("pause");
  await click("roster");
  await click("unit");
  await page.mouse.move(683, 384);
  await page.mouse.wheel(0, 1580);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(465, 360);
  await page.mouse.up({ button: "middle" });
  await shot("range-contact");
  assert.ok((await colors("#overlay")).target > 20);
  // The marked tank is the only visible enemy on this approach.
  assert.match(
    await chosen(),
    /戦車砲 216m → 中型戦車（威力58・命中率[0-9]+%(?:［(?:自機−16(?: 敵−8)?|敵−8)］)?）/,
  );
  const [x, y] = await page.locator("#overlay").evaluate((el) => {
    const { width, height } = el;
    const px = el.getContext("2d").getImageData(0, 0, width, height).data;
    let sx = 0,
      sy = 0,
      n = 0;
    for (let i = 0; i < px.length; i += 4)
      if (px[i] === 255 && px[i + 1] === 189 && px[i + 2] === 86) {
        sx += (i / 4) % width;
        sy += Math.floor(i / 4 / width);
        n++;
      }
    return [sx / n, sy / n];
  });
  await page.mouse.click(x, y, { button: "right" });
  await page.clock.runFor(200);
  await shot("range-priority");
  assert.match(
    await chosen(),
    /優先 中型戦車.*命中率[0-9]+%.*戦車砲 216m.*威力58.*ダメージ52/,
  );
  assert.match(await chosen(), /命中率[0-9]+%［(?:自機−16 )?敵−8］/);
  const focused = await colors("#map");
  assert.ok(focused.main > 0 && focused.secondary === 0);
  await page.setViewportSize({ width: 844, height: 390 });
  await shot("range-mobile");
  await page.locator("[data-do=range]").tap();
  assert.match(await chosen(), /索敵/);
  assert.deepEqual(errors, []);
  console.log("Attack, sight, off, deselection, minimap and touch OK");
} finally {
  await browser.close();
}
