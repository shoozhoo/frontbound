import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    viewport: { width: 834, height: 1060 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
  await page.waitForSelector(".stage");
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, coords) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: coords.map(([x, y], id) => ({ x, y, id })),
    });
  const pinchPanel = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    const fingers = (r) => [
      [x - r, y],
      [x + r, y],
    ];
    await touch("touchStart", fingers(16));
    for (const r of [24, 36, 48, 64]) await touch("touchMove", fingers(r));
    await touch("touchEnd", []);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => visualViewport.scale), 1, selector);
  };
  await pinchPanel(".stage.selected");
  await click("help");
  await pinchPanel("dialog");
  const dialog = await page.locator("dialog").boundingBox();
  const x = dialog.x + dialog.width / 2,
    y = dialog.y + dialog.height / 2;
  await touch("touchStart", [[x, y]]);
  for (let i = 1; i <= 5; i++) await touch("touchMove", [[x, y - i * 24]]);
  await touch("touchEnd", []);
  await page.waitForFunction(
    () => document.querySelector("dialog").scrollTop > 0,
  );
  await click("close");
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await click("brief");
  await click("advance");
  await page.locator('[data-do="plus"][data-i="1"]').click();
  await click("start");
  await click("pause");
  await pinchPanel(".commands");
  await pinchPanel(".timeControls");
  assert.equal(await page.innerText("#pauseToggle"), "再開");
  assert.equal(await page.innerText("#fastToggle"), "4倍速");
  await click("objective");
  await page.waitForTimeout(450);
  // The overscanned terrain may extend beyond the playfield. It must not
  // expand the mobile viewport or change the projection of the other layers.
  async function checkViewport(settled = false, ratio = 1) {
    const { width, height } = page.viewportSize();
    const state = await page.evaluate(() => {
      const rect = (s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round);
      };
      const buffers = [
        ...document.querySelectorAll("#scene canvas, #overlay"),
      ].map((c) => [c.width, c.height]);
      return {
        pageScale: visualViewport.scale,
        inner: [innerWidth, innerHeight],
        scroll: [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ],
        buffers,
        layers: ["#scene", "#scene canvas:last-child", "#overlay", "main"].map(
          rect,
        ),
        background: rect("#scene canvas"),
      };
    });
    assert.equal(state.pageScale, 1);
    assert.deepEqual(state.inner, [width, height]);
    assert.deepEqual(state.scroll, [width, height]);
    const viewport = [0, 0, width, height];
    for (const layer of state.layers) assert.deepEqual(layer, viewport);
    const size = [Math.floor(width * ratio), Math.floor(height * ratio)];
    assert.deepEqual(state.buffers, [size, size, [width, height]]);
    const [x, y, w, h] = state.background;
    assert.ok(x <= 0 && y <= 0 && x + w >= width && y + h >= height);
    if (settled) assert.deepEqual(state.background, viewport);
    return w > width;
  }
  const frame = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
    );
  const settle = async (ratio = 1) => {
    await page.waitForTimeout(450);
    await frame();
    await checkViewport(true, ratio);
  };
  await checkViewport(true);
  let overscan = false;
  await touch("touchStart", [[340, 500]]);
  for (let i = 1; i <= 6; i++) {
    await touch("touchMove", [[340 + 25 * i, 500 + 27 * i]]);
    await frame();
    if (await checkViewport()) overscan = true;
  }
  await touch("touchEnd", []);
  await page.keyboard.down("ArrowUp");
  for (let i = 0; i < 5; i++) {
    await frame();
    if (await checkViewport()) overscan = true;
  }
  await page.keyboard.up("ArrowUp");
  assert.ok(overscan, "Expected a cached pan frame");
  await settle();
  // A modest pinch around the centre stays inside the original backdrop.
  // Simulate a small finger wobble without starting a rotation.
  await page.evaluate(() => {
    const ctx = document.querySelector("#scene canvas").getContext("2d");
    const draw = ctx.drawImage;
    window.terrainCopies = 0;
    ctx.drawImage = function (...args) {
      window.terrainCopies++;
      return draw.apply(this, args);
    };
  });
  const fingers = (r, wobble) => [
    [417 - r, 530],
    [417 + r, 530 + wobble],
  ];
  await touch("touchStart", fingers(100, 0));
  for (let i = 1; i <= 6; i++) {
    await touch("touchMove", fingers(100 + 5 * i, i % 2));
    await frame();
    await checkViewport();
  }
  await touch("touchEnd", []);
  assert.ok(await checkViewport(), "Expected a cached pinch frame");
  assert.equal(await page.evaluate(() => window.terrainCopies), 0);
  await settle();
  assert.equal(await page.evaluate(() => window.terrainCopies), 1);
  await page.evaluate(() => {
    delete document.querySelector("#scene canvas").getContext("2d").drawImage;
    delete window.terrainCopies;
  });
  await page.screenshot({
    path: "/tmp/portrait-pan.jpg",
    scale: "css",
    quality: 94,
  });
  const mapScale = () =>
    page
      .locator("#metreRule")
      .evaluate((rule) => rule.offsetWidth / parseFloat(rule.textContent));
  const originalScale = await mapScale();
  await touch("touchStart", [
    [330, 450],
    [510, 460],
  ]);
  await touch("touchMove", [
    [285, 365],
    [570, 512],
  ]);
  await touch("touchEnd", []);
  await settle();
  assert.ok(
    (await mapScale()) > originalScale,
    "Pinch should zoom the game camera",
  );
  for (const [width, height] of [
    [1060, 834],
    [834, 980],
    [834, 1060],
  ]) {
    await page.setViewportSize({ width, height });
    await settle();
  }
  await click("settings");
  await page.selectOption("#quality", "0.7");
  await click("close");
  await settle(0.7);
  await click("settings");
  await page.selectOption("#quality", "1");
  await click("close");
  await click("fit");
  await click("roster");
  await page
    .locator("[data-do=unit]")
    .filter({ hasText: "戦車" })
    .first()
    .click();
  await settle();
  const doubleTap = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    for (let i = 0; i < 2; i++)
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await settle();
  };
  // The roster centres the tank. Both taps must reach the game, and two
  // quick taps on a native button must still produce two button actions.
  await click("clear");
  await doubleTap("#overlay");
  assert.match(await page.innerText("#chosen"), /2機選択中.*戦車.*戦車/);
  await doubleTap("[data-do=range]");
  assert.equal(await page.innerText("[data-do=range]"), "表示OFF");
  await doubleTap("#fastToggle");
  assert.equal(await page.innerText("#fastToggle"), "4倍速");
  await click("range");
  await doubleTap("#map");
  console.log("Double-tap selection, minimap and repeated button taps OK");
  await click("objective");
  await settle();
  await page.screenshot({
    path: "/tmp/portrait-hq.jpg",
    scale: "css",
    quality: 94,
  });
  await click("resume");
  await settle();
  assert.deepEqual(errors, []);
  console.log("Tablet terrain, camera, HUD and control bounds OK");
} finally {
  await browser.close();
}
