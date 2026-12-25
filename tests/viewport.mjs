import { openCampaign } from "./fixtures/campaign.mjs";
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
  await openCampaign(page);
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
  // Chromium can leave scale at 1 even without a touch handler. Also check
  // that both native taps were consumed, with one game action per release.
  const doubleTapUI = async (selector) => {
    const area = page.locator(selector).first();
    await area.scrollIntoViewIfNeeded();
    const box = await area.boundingBox();
    await page.evaluate(() => {
      window.tapResults = [];
      const record = (e) => {
        window.tapResults.push(e.defaultPrevented);
        if (window.tapResults.length === 2)
          document.removeEventListener("touchend", record);
      };
      document.addEventListener("touchend", record);
    });
    for (let n = 0; n < 2; n++)
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(350);
    assert.deepEqual(
      await page.evaluate(() => window.tapResults),
      [true, true],
      selector,
    );
    assert.equal(await page.evaluate(() => visualViewport.scale), 1, selector);
  };
  await doubleTapUI(".stage.selected");
  await pinchPanel(".stage.selected");
  async function scrollHelp() {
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
  }
  await scrollHelp();
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await doubleTapUI("[data-story]");
  assert.equal(await page.innerText("#lineNumber b"), "02");
  await click("brief");
  await doubleTapUI(".optionalOrders summary");
  assert.equal(
    await page.locator(".optionalOrders").evaluate((el) => el.open),
    false,
  );
  await click("advance");
  await page.locator('[data-do="plus"][data-i="1"]').click();
  await click("start");
  await click("pause");
  await pinchPanel(".orderPanel");
  await pinchPanel(".groupPanel");
  await pinchPanel(".timeControls");
  assert.equal(await page.innerText("#pauseToggle"), "再開");
  assert.equal(await page.innerText("#fastToggle"), "4倍速");
  await scrollHelp();
  await click("objective");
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
    await page.waitForFunction(
      () =>
        document.querySelector("#scene canvas").getBoundingClientRect()
          .width === innerWidth,
      null,
      { timeout: 5000 },
    );
    await checkViewport(true, ratio);
  };
  await settle();
  // A transient offscreen child or focus change must not scroll the battle
  // along with the page, even while the simulation is paused.
  const scrollY = await page.evaluate(() => {
    const child = document.createElement("button");
    child.style.cssText = "position:absolute;top:110%;height:150px";
    document.querySelector("main").append(child);
    child.focus();
    window.scrollTo(0, 150);
    const y = window.scrollY;
    child.remove();
    return y;
  });
  assert.equal(scrollY, 0, "battle must not create page scroll range");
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
  await page.keyboard.press("Home");
  await click("roster");
  await page
    .locator("[data-do=unit]")
    .filter({ hasText: "歩兵" })
    .first()
    .click();
  await settle();
  const doubleTap = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    for (let i = 0; i < 2; i++)
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await settle();
  };
  // Double-tapping one of the two fixed infantry squads should select both.
  await click("clear");
  await doubleTap("#overlay");
  assert.match(await page.innerText("#chosen"), /2機選択中.*歩兵.*歩兵/);
  // Simulate a tablet toolbar moving the visible window without resizing
  // the layout viewport. Chrome's desktop emulator has no such toolbar.
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {
      offsetTop: { configurable: true, value: 150 },
      height: { configurable: true, value: innerHeight - 150 },
    });
    visualViewport.dispatchEvent(new Event("scroll"));
  });
  await page.waitForFunction(
    () => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      return (
        ["main", "#scene", "#overlay"].every(
          (s) => rect(s).top === 150 && rect(s).bottom === innerHeight,
        ) && document.querySelector("#overlay").height === innerHeight - 150
      );
    },
    null,
    { timeout: 5000 },
  );
  assert.ok((await page.locator(".top").boundingBox()).y >= 150);
  await click("clear");
  const hud = await page.locator("#overlay").boundingBox();
  await page.touchscreen.tap(hud.x + hud.width / 2, hud.y + hud.height / 2);
  assert.match(await page.innerText("#chosen"), /歩兵/);
  await page.evaluate(() => {
    delete visualViewport.offsetTop;
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await settle();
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
  // The stage 10 roster overflows on a portrait tablet. Reaching the end
  // of the list must leave the score and orders anchored above the map.
  await click("pause");
  await click("menu");
  await page.click('.stage[data-i="9"]');
  await click("prepare");
  await click("start");
  await click("pause");
  assert.equal(await page.locator("#roster .on").count(), 0);
  assert.ok(await page.locator("[data-do=northOrder]").first().isDisabled());
  await click("elevation");
  await click("roster");
  const roster = page.locator("#roster");
  const box = await roster.boundingBox();
  const fingerX = box.x + box.width / 2;
  const fingerY = box.y + box.height - 20;
  for (let swipe = 0; swipe < 2; swipe++) {
    await touch("touchStart", [[fingerX, fingerY]]);
    for (let i = 1; i <= 10; i++)
      await touch("touchMove", [[fingerX, fingerY - i * 44]]);
    await touch("touchEnd", []);
  }
  await page.waitForFunction(() => {
    const list = document.querySelector("#roster");
    return (
      list.scrollTop > 0 &&
      list.scrollTop + list.clientHeight >= list.scrollHeight - 1
    );
  });
  await click("roster");
  await settle();
  for (const selector of [
    ".top",
    "#planning",
    "#objectives",
    ".northGuide",
    ".commands",
  ]) {
    const r = await page.locator(selector).boundingBox();
    assert.ok(
      r.y >= 0 && r.y + r.height <= page.viewportSize().height,
      selector,
    );
  }
  await page.screenshot({
    path: "/tmp/portrait-bridges.jpg",
    scale: "css",
    quality: 94,
  });
  // The first squad is in the north with two more infantry squads.
  // The other two are deployed far to the south.
  const selectedIds = () =>
    roster
      .locator('[data-do="unit"].on')
      .evaluateAll((buttons) =>
        buttons.map((button) => Number(button.dataset.i)),
      );
  await click("roster");
  await roster.locator('[data-do="unit"][data-i="0"]').click();
  await settle();
  await doubleTap("#overlay");
  assert.deepEqual(await selectedIds(), [0, 2, 4]);

  // A closer view puts both neighbours beyond the left and right edges.
  const { width, height } = page.viewportSize();
  await touch("touchStart", fingers(50, 0));
  for (const r of [100, 150, 200, 250]) await touch("touchMove", fingers(r, 0));
  await touch("touchEnd", []);
  await settle();
  await page.screenshot({ path: "/tmp/frontbound-zoom.jpg", scale: "css" });
  assert.ok(width / (await mapScale()) < 32, "Zoom within the 32 m gap");
  await page.mouse.dblclick(width / 2, height / 2);
  await settle();
  assert.deepEqual(await selectedIds(), [0]);
  await click("roster");
  await roster.locator('[data-do="type"][data-i="7"]').first().click();
  assert.deepEqual(await selectedIds(), [0, 1, 2, 3, 4]);
  assert.deepEqual(errors, []);
  console.log("Tablet terrain, camera, HUD and control bounds OK");
} finally {
  await browser.close();
}
