import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 810 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.click("nav [data-do=inspect]");
  const enemy = page.locator("#opponent");
  assert.equal(await enemy.inputValue(), "1");
  assert.match(await enemy.locator("option:checked").innerText(), /敵の装甲 6/);
  assert.deepEqual(await page.locator(".damageMath strong").allTextContents(), [
    "58",
    "6",
    "52",
  ]);
  const hit = () => page.locator("#hitChance").textContent();
  assert.equal(await hit(), "84%");
  await page
    .locator("dialog")
    .screenshot({ path: "/tmp/tank-accuracy.jpg", quality: 95 });
  await page.locator("#shotDistance").press("End");
  assert.equal(await hit(), "56%");
  await page.locator("#shotDistance").press("Home");
  assert.equal(await hit(), "98%");
  await page.locator("#shotDistance").fill("100");
  const self = page.locator("#shooterMoving");
  const other = page.locator("#targetMoving");
  await self.check();
  assert.equal(await hit(), "68%");
  await other.check();
  assert.equal(await hit(), "60%");
  await page
    .locator("dialog")
    .screenshot({ path: "/tmp/motion-accuracy.jpg", quality: 95 });
  await page.locator("#shotDistance").press("End");
  assert.equal(await hit(), "32%");
  await page.locator("#shotDistance").fill("100");
  await self.uncheck();
  assert.equal(await hit(), "76%");
  await self.check();
  await page.click('.carousel [data-i="5"]');
  assert.ok(await self.isDisabled());
  assert.ok(!(await self.isChecked()) && (await other.isChecked()));
  await page.click('.carousel [data-i="6"]');
  assert.ok((await self.isChecked()) && (await other.isChecked()));
  const missile = await hit();
  await self.uncheck();
  assert.equal(await hit(), missile);
  await other.uncheck();
  assert.equal(parseInt(await hit()), parseInt(missile) + 3);
  await page.click('.carousel [data-i="1"]');
  assert.equal(await hit(), "84%");
  await enemy.selectOption("-1");
  for (const i of [1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    await page.click('.carousel [data-i="' + i + '"]');
    await page.waitForTimeout(260);
    if (i === 3 || i === 6) {
      const specs = await page.locator(".specs").innerText();
      if (i === 3) assert.match(specs, /索敵285m/);
      assert.match(specs, i === 3 ? /偵察ドローン/ : /攻撃ヘリ/);
      assert.match(specs, i === 3 ? /非武装/ : /対地ミサイル/);
      assert.match(specs, i === 3 ? /0\.0 DPS/ : /20\.7 DPS/);
    }
    await page
      .locator("dialog")
      .screenshot({ path: "/tmp/fleet" + i + ".jpg", quality: 92 });
  }
  await page.click('.carousel [data-i="1"]');
  assert.equal(await page.locator(".rating .meter").count(), 8);
  assert.deepEqual(await page.locator(".armament td").allTextContents(), [
    "58",
    "2.4 秒",
    "300 m",
    "不可",
    "10",
    "0.4 秒",
    "160 m",
    "可",
  ]);
  assert.equal(
    await page.locator(".rating strong").nth(1).textContent(),
    "25.0 DPS",
  );
  const rows = page.locator(".armament tbody tr");
  await enemy.selectOption("1");
  assert.deepEqual(await rows.nth(0).locator("th,td").allTextContents(), [
    "戦車砲",
    "58",
    "2.4 秒",
    "300 m",
    "52",
  ]);
  assert.match(await rows.nth(1).innerText(), /使用不可/);
  await enemy.selectOption("6");
  assert.equal(await hit(), "47%");
  assert.deepEqual(await page.locator(".damageMath strong").allTextContents(), [
    "6",
    "2",
    "4",
  ]);
  assert.match(await rows.nth(0).innerText(), /使用不可/);
  assert.deepEqual(await rows.nth(1).locator("th,td").allTextContents(), [
    "重機銃",
    "6",
    "0.4 秒",
    "125 m",
    "4",
  ]);
  await page
    .locator("dialog")
    .screenshot({ path: "/tmp/weapons.jpg", quality: 95 });
  await page.click('.carousel [data-i="5"]');
  assert.equal(await enemy.inputValue(), "6");
  assert.equal(await page.locator("#hitChance").count(), 0);
  assert.match(await rows.nth(0).innerText(), /使用不可/);
  await page.click('.carousel [data-i="1"]');
  await enemy.selectOption("-1");
  await page.click("[data-do=compare]");
  const table = page.locator(".comparison");
  assert.equal(await table.locator("tbody tr").count(), 11);
  await page
    .locator("dialog")
    .screenshot({ path: "/tmp/compare.jpg", quality: 95 });
  for (const [k, model] of [
    "Viper",
    "Guardian",
    "Mesa",
    "Atlas",
    "Atlas",
    "Viper",
    "Kite",
    "Viper",
  ].entries()) {
    await page.selectOption("#sortMetric", String(k));
    assert.equal(await table.locator("tbody em").first().textContent(), model);
  }
  await table.locator('[data-i="1"]').click();
  const turn = page.locator(".turntable");
  const before = await turn.screenshot();
  await page.mouse.move(360, 305);
  await page.mouse.down();
  await page.mouse.move(474, 344, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(350);
  assert.notDeepEqual(await turn.screenshot(), before);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.carousel [data-i="1"]').click();
  await self.check();
  await other.check();
  assert.equal(await hit(), "60%");
  await page.screenshot({ path: "/tmp/hangar.jpg" });
  await page.click("[data-do=compare]");
  await page.selectOption("#sortMetric", "0");
  await page.screenshot({ path: "/tmp/compare-mobile.jpg", quality: 94 });
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [844, 390],
    [1152, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const action of ["inspect", "compare"]) {
      assert.ok(
        await page
          .locator("dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      await page.locator(".galleryBar [data-do=" + action + "]").click();
    }
  }
  await page.click("dialog [data-do=close]");
  await page.setViewportSize({ width: 1152, height: 720 });
  await page.click("[data-do=prepare]");
  await page.click(".chronicle .leaveEnding");
  await page.click("[data-do=advance]");
  await page.click('article [data-do=inspect][data-i="0"]');
  assert.equal(
    await page
      .locator(".specs h2")
      .innerText()
      .then((s) => s.toLowerCase()),
    "lynx",
  );
  await page.click("dialog [data-do=close]");
  await page.click("[data-do=start]");
  await page.click('[data-do="roster"]');
  await page.click('[data-do="unit"]');
  await page.mouse.move(576, 360);
  await page.mouse.wheel(0, -1780);
  await page.waitForTimeout(600);
  await page.screenshot({ path: "/tmp/detail.jpg" });
  if (errors.length) throw errors[0];
  console.log("All fleet and close-up views captured.");
} finally {
  await browser.close();
}
