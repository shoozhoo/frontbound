import { openCampaign } from "./fixtures/campaign.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 780 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (key, i) =>
    page
      .locator(
        `[data-do="${key}"]${i === undefined ? "" : '[data-i="' + i + '"]'}:visible`,
      )
      .first()
      .click();
  const photo = (tag) =>
    page.screenshot({ path: "/tmp/brief-camera-" + tag + ".jpg", quality: 92 });
  // Compare the two columns' projected origins, not internal camera variables.
  const pose = async () => {
    await page.waitForSelector("#forecast");
    await page.waitForFunction(
      () =>
        document.querySelector("#forecast").viewBox.baseVal.width ===
        document.querySelector("#overlay").width,
    );
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
    assert.equal(await page.locator("#forecast").count(), 1);
    return page.evaluate(() => {
      const [a, b] = [0, 1].map((i) => {
        const m = document.querySelector("#origin-" + i).getCTM();
        const p = document.querySelector("#approach-" + i).getPointAtLength(0);
        if (Math.hypot(m.e - p.x, m.f - p.y) > 0.1)
          throw Error(
            "route and marker separated " +
              JSON.stringify([innerWidth, innerHeight, m.e, m.f, p.x, p.y]),
          );
        return [m.e, m.f];
      });
      return {
        x: a[0],
        y: a[1],
        distance: Math.hypot(b[0] - a[0], b[1] - a[1]),
        angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
      };
    });
  };
  function same(a, b) {
    for (const k of Object.keys(a))
      assert.ok(Math.abs(a[k] - b[k]) < 0.01, JSON.stringify({ a, b, k }));
  }
  const drag = async (button, dx, dy) => {
    await page.mouse.move(850, 360);
    await page.mouse.down({ button });
    await page.mouse.move(850 + dx, 360 + dy, { steps: 3 });
    await page.mouse.up({ button });
  };
  await openCampaign(page, 8);
  await click("stage", 8);
  await click("prepare");
  await page.waitForSelector(".inStory");
  assert.ok(await page.locator(".briefCamera").isHidden());
  await click("brief", 0);
  const initial = await pose();
  await photo("overview");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const checkLayout = async () => {
    const layout = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      const map = rect("#briefTerrain"),
        text = rect(".mapOrders");
      const rows = document.querySelector(".rows");
      return {
        stacked:
          text.top >= map.bottom &&
          map.width >= innerWidth - 20 &&
          text.width >= Math.min(innerWidth * 0.9, 960),
        fits: rows.scrollWidth === rows.clientWidth && window.scrollY === 0,
        aligned: ["#overlay", "#forecast", "#scene"].every(
          (s) =>
            Math.abs(rect(s).height - map.height) < 1 &&
            rect(s).top === map.top,
        ),
        actions:
          rect("[data-do=jumpBrief]").bottom <= innerHeight &&
          rect("[data-do=start]").right <= innerWidth,
      };
    });
    assert.ok(Object.values(layout).every(Boolean), JSON.stringify(layout));
    await click("jumpBrief");
    await page.waitForFunction(
      () =>
        document.querySelector("#briefTerrain").getBoundingClientRect()
          .bottom <=
        document.querySelector(".rows").getBoundingClientRect().top + 1,
      null,
      { timeout: 3000 },
    );
    await page.getByText("地図に戻る ↑").waitFor();
    await click("jumpBrief");
    await page.waitForFunction(
      () => document.querySelector(".rows").scrollTop === 0,
    );
  };
  await checkLayout();
  await click("brief", 1);
  const formationInitial = await pose();
  await click("brief", 0);
  same(initial, await pose());
  await page.mouse.move(850, 360);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(300);
  const zoom = await pose();
  assert.ok(zoom.distance > initial.distance * 1.5);
  await drag("left", 55, 35);
  const pan = await pose();
  assert.ok(
    Math.abs(pan.x - zoom.x - 55) < 1 && Math.abs(pan.y - zoom.y - 35) < 1,
  );
  await drag("right", 85, 0);
  const turn = await pose();
  assert.ok(turn.angle - pan.angle > 0.4);
  await photo("turned");
  await click("brief", 1);
  // The two tabs have different-sized viewports. Compare rotation and relative zoom.
  const formation = await pose();
  assert.ok(Math.abs(formation.angle - turn.angle) < 0.001);
  assert.ok(
    Math.abs(
      formation.distance / formationInitial.distance -
        turn.distance / initial.distance,
    ) < 0.001,
  );
  await click("plus", 7);
  same(formation, await pose());
  await click("brief", 2);
  assert.ok(await page.locator(".briefCamera").isHidden());
  assert.equal(await page.locator("#forecast").count(), 0);
  assert.ok(await page.locator("#deployGrid .chosenPin").first().isVisible());
  await click("brief", 0);
  same(turn, await pose());
  await click("briefFit");
  same(initial, await pose());
  await click("briefZoomIn");
  assert.ok((await pose()).distance > initial.distance * 1.3);
  await click("briefZoomOut");
  await click("briefLeft");
  assert.ok((await pose()).angle < initial.angle - 0.3);
  await click("briefRight");
  same(initial, await pose());
  // The pitched terrain foreshortens the projected angle. Compare the
  // mobile gesture with one right turn of the desktop camera.
  await click("briefRight");
  const right = await pose();
  assert.ok(right.angle > initial.angle + 0.3);
  await click("briefFit");
  for (const [width, height] of [
    [768, 1024],
    [844, 390],
    [568, 320],
    [320, 568],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await pose();
    await checkLayout();
    const boxes = await page
      .locator("header button:visible")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().toJSON()),
      );
    assert.equal(boxes.length, 8);
    for (const [i, box] of boxes.entries()) {
      assert.ok(
        box.left >= 0 &&
          box.right <= width + 0.5 &&
          (!i || box.left >= boxes[i - 1].right - 0.5),
        JSON.stringify({ width, i, box }),
      );
    }
  }
  const mobile = await pose();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  await photo("mobile");
  await touch("touchStart", [[155, 703]]);
  for (let y = 680; y > 220; y -= 32) await touch("touchMove", [[155, y]]);
  await touch("touchEnd", []);
  await page.waitForFunction(
    () => document.querySelector(".rows").scrollTop > 300,
  );
  await page.locator(".optionalOrders summary").tap();
  assert.ok(await page.locator("#situation .grading").isVisible());
  await photo("orders");
  await page.locator("[data-do=jumpBrief]").tap();
  await page.waitForFunction(
    () => document.querySelector(".rows").scrollTop === 0,
  );
  same(mobile, await pose());
  await touch("touchStart", [
    [145, 200],
    [245, 200],
  ]);
  await touch("touchMove", [
    [125, 178],
    [265, 222],
  ]);
  await touch("touchMove", [
    [110, 142],
    [280, 258],
  ]);
  await touch("touchEnd", []);
  const pinch = await pose();
  assert.ok(
    pinch.distance > mobile.distance * 1.5 && pinch.angle > mobile.angle + 0.3,
    JSON.stringify({ pinch, mobile }),
  );
  assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  await touch("touchStart", [[150, 200]]);
  await touch("touchMove", [[187, 210]]);
  await touch("touchEnd", []);
  const moved = await pose();
  assert.ok(Math.abs(moved.x - pinch.x - 37) < 1);
  await photo("touch");
  await page.locator("[data-do=briefFit]").tap();
  await page.waitForFunction(
    (x) => Math.abs(document.querySelector("#origin-0").getCTM().e - x) < 0.01,
    mobile.x,
    { timeout: 3000 },
  );
  same(mobile, await pose());
  await page.locator("[data-do=briefZoomIn]").tap();
  assert.ok(Math.abs((await pose()).distance / mobile.distance - 1.4) < 0.01);
  await page.locator("[data-do=briefRight]").tap();
  const rotated = await pose();
  assert.ok(Math.abs(rotated.angle - right.angle) < 0.01);
  await page.setViewportSize({ width: 844, height: 390 });
  assert.ok(Math.abs((await pose()).angle - rotated.angle) < 0.01);
  await page.setViewportSize({ width: 390, height: 844 });
  same(rotated, await pose());
  await click("start");
  await page.waitForSelector("#pauseToggle");
  assert.equal(await page.locator("#forecast,.briefCamera").count(), 0);
  assert.ok(
    await page.evaluate(
      () =>
        document.querySelector("body > #overlay")?.clientHeight ===
          innerHeight && !!document.querySelector("body > #scene"),
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Briefing camera, tabs, deployment, resizing, mouse and touch OK",
  );
} finally {
  await browser.close();
}
