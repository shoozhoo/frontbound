import { loadProgress, openCampaign } from "./fixtures/campaign.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const desktop = { width: 1366, height: 820 };
  const page = await browser.newPage({
    viewport: desktop,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(r.url().slice(0, 80)));
  const open = async (file) =>
    page.goto(new URL("../" + file, import.meta.url).href);
  const map = page.locator(".country.large");
  const detail = page.locator("dialog[open] .detailMap");
  const guide = page.locator("#nation frontbound-atlas");
  const pose = (m = map) => m.evaluate((el) => ({ ...el.camera }));
  const button = (m, action) => m.locator('[data-map="' + action + '"]');
  const center = async (loc) => {
    const { x, y, width, height } = await loc.boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const settled = async () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const labels = (m) => m.locator(".geoText:visible").allTextContents();
  const fronts = new Map();
  async function checkFront(m, code) {
    const enemy = m.locator(".terrain .enemyArea");
    const path = await enemy.getAttribute("d");
    assert.match(path, /^M/, code);
    assert.equal(
      await m.locator(".frontDate").textContent(),
      `第${code.replace(/^0/, "")}戦 開始時`,
    );
    if (fronts.has(code)) assert.equal(path, fronts.get(code));
    fronts.set(code, path);
    // The capital stays free. The approaches to the pass are occupied
    // in the final defence but open again in the counteroffensive.
    const [capital, pass, border] = await enemy.evaluate((el) =>
      [
        [377, 449],
        [354, 380],
        [295, 91],
      ].map(([x, y]) => el.isPointInFill(new DOMPoint(x, y))),
    );
    assert.equal(capital, false, code);
    if (code === "15A" || code === "15B") assert.equal(pass, code === "15A");
    assert.equal(border, true, code);
  }
  async function relief(m) {
    await m.locator("image").evaluate(async (el) => {
      const img = new Image();
      img.src = el.href.baseVal;
      await img.decode();
      if (img.naturalWidth < 2000) throw Error("Missing relief");
    });
  }
  await openCampaign(page);
  await relief(map);
  assert.ok((await labels(map)).includes("ノルン山脈"));
  const initial = await pose();
  const markers = map.locator(".mapPoint");
  assert.equal(await markers.count(), 10);
  for (let i = 0; i < 10; i++) {
    await markers.nth(i).tap();
    await checkFront(map, String(i + 1).padStart(2, "0"));
    assert.equal(
      await page.locator(".stage.selected").getAttribute("data-i"),
      String(i),
    );
    assert.equal(
      await map.locator(".current .mapText").textContent(),
      await page.textContent(".stage.selected .stageName"),
    );
    if (process.env.UPDATE_MAP_SHOTS && i < 5) {
      await settled();
      await page.screenshot({
        path: new URL(`../docs/stage0${i + 1}/home.jpg`, import.meta.url)
          .pathname,
        quality: 94,
      });
    }
  }
  const anchor = markers.nth(4);
  const [x, y] = await center(anchor);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -140);
  await page.waitForFunction(
    () => document.querySelector(".country.large").camera.zoom > 1.2,
  );
  await settled();
  const [u, v] = await center(anchor);
  assert.ok(Math.hypot(x - u, y - v) < 2);
  await anchor.click();
  assert.ok((await pose()).zoom > 1.2);
  const before = await pose();
  for (const mouse of ["left", "right"]) {
    const [startX, startY] = await center(markers.nth(3));
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: mouse });
    await page.mouse.move(startX + 54, startY + 35, { steps: 4 });
    await page.mouse.up({ button: mouse });
    await settled();
    assert.equal(
      await page.locator(".stage.selected").getAttribute("data-i"),
      "4",
    );
  }
  const turned = await pose();
  assert.notEqual(turned.x, before.x);
  assert.notEqual(turned.angle, 0);
  await button(map, "expand").click();
  await checkFront(detail, "05");
  assert.deepEqual(await pose(detail), turned);
  await button(detail, "labels").click();
  assert.equal((await labels(detail)).length, 0);
  await button(detail, "reset").click();
  assert.deepEqual(await pose(detail), initial);
  await button(detail, "left").click();
  assert.ok((await pose(detail)).angle < 0);
  await button(detail, "right").click();
  await button(detail, "plus").click();
  await button(detail, "plus").click();
  assert.doesNotMatch(await detail.textContent(), /ミル支谷|グレン尾根/);
  await button(detail, "plus").click();
  assert.ok(await detail.locator(".geoText.detail:visible").count());
  await button(detail, "minus").click();
  await button(detail, "minus").click();
  assert.ok(Math.abs((await pose(detail)).zoom - 1.4) < 0.01);
  await page.click('[data-do="close"]');
  await button(map, "reset").tap();
  const cdp = await page.context().newCDPSession(page);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await settled();
    const [cx, cy] = await center(map);
    const touch = (type, dx, dy) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: dx
          ? [1, -1].map((d, i) => ({
              id: i + 1,
              x: cx + d * dx,
              y: cy + d * dy,
            }))
          : [],
      });
    await touch("touchStart", 35, 0);
    await touch("touchMove", 60, 20);
    await touch("touchMove", 72, 36);
    await touch("touchEnd");
    await settled();
    const c = await pose();
    assert.ok(c.zoom > 1.8 && c.angle > 0.3, JSON.stringify({ width, c }));
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
    assert.equal(
      await map
        .locator(".pinNumber")
        .first()
        .evaluate((el) => el.getScreenCTM().b),
      0,
    );
    await button(map, "reset").tap();
    await markers.nth(0).tap();
    assert.equal(
      await page.locator(".stage.selected").getAttribute("data-i"),
      "0",
    );
    await button(map, "expand").tap();
    await detail.locator(".mapPoint").nth(3).tap();
    await checkFront(detail, "04");
    assert.equal((await pose(detail)).zoom, 2);
    assert.ok((await labels(detail)).includes("ローデ渓谷"));
    await button(detail, "plus").tap();
    assert.ok((await pose(detail)).zoom > 2);
    if (width === 320) {
      await button(detail, "reset").tap();
      for (let i = 0; i < 6; i++) await button(detail, "plus").tap();
      assert.equal((await pose(detail)).zoom, 6);
      assert.ok(await detail.locator(".geoText.detail:visible").count());
    }
    await page.locator('dialog[open] [data-do="close"]').tap();
  }
  console.log(
    "Stage selection, relative zoom, drag, rotation, labels and mobile pinch OK",
  );
  await page.setViewportSize(desktop);
  await page.click('[data-do="prepare"]');
  await page.click('.storyNav [data-do="atlas"]', { timeout: 60000 });
  await relief(detail);
  await checkFront(detail, "01");
  await button(detail, "right").click();
  assert.ok((await pose(detail)).angle > 0);
  await page.click('dialog[open] [data-do="close"]');
  await page.reload();
  await loadProgress(page, Array(20).fill(3));
  for (const route of ["A", "B"]) {
    if (
      !(await page
        .locator(`.coursePanel.front[data-course="${route}"]`)
        .count())
    )
      await page.locator(".coursePanel.back button").first().tap();
    for (let i = 0; i < 5; i++) {
      await page.locator(".coursePanel.front .stage").nth(i).tap();
      await checkFront(map, 11 + i + route);
    }
  }
  assert.equal(new Set(fronts.values()).size, 20);
  for (const file of ["docs/campaign.html", "dist/Campaign.html"]) {
    await open(file + "#12B");
    await page.click("#country");
    await relief(guide);
    await checkFront(guide, "12B");
    assert.equal(await guide.locator("a.mapPoint").count(), 15);
    const names = await labels(guide);
    assert.equal(new Set(names).size, names.length);
    await button(guide, "plus").click();
    await page.click("#A");
    await checkFront(guide, "12A");
    assert.ok((await pose(guide)).zoom > 1);
    await page.click("#B");
    await button(guide, "reset").click();
    await guide.locator('a[href="#14B"]').click();
    await page.locator("#time .eyebrow", { hasText: "STAGE 14B" }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("Briefing map, routes A/B, offline guide and links OK");
} finally {
  await browser.close();
}
