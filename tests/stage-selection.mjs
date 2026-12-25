import { loadProgress } from "./fixtures/campaign.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  const cards = page.locator(".cards"),
    front = page.locator(".coursePanel.front");
  const selected = page.locator(".stage.selected");
  const action = page.locator('[data-do="prepare"]');
  const header = page.locator(".back .courseHandle");
  const atEnd = async () =>
    cards.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const photo = async (name) =>
    page.screenshot({ path: "/tmp/stagelist-" + name + ".png" });
  await selected.waitFor();
  assert.equal(await page.title(), "FRONTBOUND");
  assert.equal(await page.locator(".logo").textContent(), "FRONTBOUND");
  assert.equal(await page.locator(".routes").count(), 0);
  const codes = () => cards.locator(".stage strong").allTextContents();
  assert.deepEqual(await codes(), ["01"]);
  assert.equal(await cards.locator("h2").count(), 1);
  assert.equal(await cards.locator(".courseDeck").count(), 0);
  assert.equal(await page.locator(".mapPoint").count(), 1);
  assert.doesNotMatch(
    await page.textContent("main"),
    /二度鳴る汽笛|ベルナ|ミル支谷|反転攻勢|鉄道引込線/,
  );
  await photo("start");
  await page.locator('.country.large [data-map="expand"]').tap();
  assert.equal(
    await page.locator("dialog[open] .detailMap .mapPoint").count(),
    1,
  );
  assert.doesNotMatch(
    await page.textContent("dialog"),
    /ベルナ|ミル支谷|鉄道引込線/,
  );
  await page.locator('dialog[open] [data-do="close"]').tap();
  await loadProgress(page, [1, 2]);
  assert.deepEqual(await codes(), ["01", "02", "03"]);
  assert.equal(await cards.locator("h2").count(), 1);
  assert.equal(await page.locator(".mapPoint").count(), 3);
  await loadProgress(page, Array(9).fill(2));
  assert.equal(await cards.locator(".stage").count(), 10);
  assert.equal(await cards.locator("h2").count(), 3);
  assert.equal(await cards.locator(".coursePanel").count(), 0);
  const map = page.locator(".country.large");
  const scrollLayout = (top) =>
    cards.evaluate(async (list, top) => {
      list.scrollTop = top;
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      const box = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      return {
        map: box(".country.large").height,
        list: list.clientHeight,
        range: list.scrollHeight - list.clientHeight,
        row: box(".stage").top,
        action: box("[data-do=prepare]").top,
      };
    }, top);
  for (const [width, height] of [
    [320, 568],
    [768, 1024],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const start = await scrollLayout(0);
    const midway = await scrollLayout(32);
    const end = await scrollLayout(start.range);
    assert.ok(Math.abs(start.row - midway.row - 32) < 1);
    assert.ok(Math.abs(end.range - start.range) <= 1);
    assert.equal(start.action, end.action);
    if (width < height) {
      assert.ok(start.map > midway.map && midway.map > end.map);
      assert.ok(end.map >= 139 && end.list > start.list + 40);
      assert.ok(Math.abs(start.map - end.map - (end.list - start.list)) <= 1);
    } else {
      assert.equal(start.map, end.map);
      assert.equal(start.list, end.list);
    }
    assert.deepEqual(await scrollLayout(0), start);
  }
  // A slow drag, a reversal and a return to the top must use the same
  // projection. Moving the list must never re-lay out labels or tap targets.
  const drag = await cards.evaluate(async (list) => {
    const el = (s) => document.querySelector(".country.large " + s);
    const box = (s) => el(s).getBoundingClientRect();
    let changes = 0;
    const observer = new MutationObserver(
      (records) => (changes += records.length),
    );
    observer.observe(el(".geoPlane"), {
      attributes: true,
      childList: true,
      subtree: true,
    });
    const frames = [];
    for (const y of [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 160, 64, 0]) {
      list.scrollTop = y;
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      const pin = box(".site.current .pin");
      const hit = box('.mapPoint[aria-current="true"]');
      frames.push({
        y: list.scrollTop,
        row: list.querySelector(".stage").getBoundingClientRect().top,
        height: box(".geoPlane").height,
        toolbar: box(".geoControls").toJSON(),
        compass: box(".compass").toJSON(),
        error: Math.hypot(
          pin.x + pin.width / 2 - hit.x - hit.width / 2,
          pin.y + pin.height / 2 - hit.y - hit.height / 2,
        ),
      });
    }
    observer.disconnect();
    return { changes, frames };
  });
  assert.equal(drag.changes, 0);
  const first = drag.frames[0];
  let previousStep = 32;
  for (const [i, frame] of drag.frames.entries()) {
    assert.ok(Math.abs(first.row - frame.row - frame.y) < 1);
    assert.ok(frame.error < 1);
    assert.deepEqual(frame.toolbar, first.toolbar);
    assert.deepEqual(frame.compass, first.compass);
    const same = drag.frames.find((f) => f.y === frame.y);
    assert.ok(Math.abs(frame.height - same.height) < 0.1);
    if (i > 0 && frame.y > drag.frames[i - 1].y) {
      const step = drag.frames[i - 1].height - frame.height;
      assert.ok(step >= 0 && step <= previousStep + 0.1);
      previousStep = step;
    }
  }
  assert.ok(first.height - drag.frames[9].height > 100 && previousStep < 1);
  await photo("expanded");
  const area = await cards.boundingBox();
  const session = await page.context().newCDPSession(page);
  const touch = (type, f) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: f ? [{ x: area.x + 100, y: area.y + area.height * f }] : [],
    });
  await touch("touchStart", 0.92);
  for (let n = 8; n > 1; n--) await touch("touchMove", n / 10);
  await touch("touchEnd");
  await page.waitForFunction(
    (height) => document.querySelector(".cards").clientHeight > height + 50,
    area.height,
  );
  assert.equal(await page.evaluate(() => scrollY), 0);
  await atEnd();
  await photo("compact");
  assert.ok(
    await map.locator(".mapPoint").evaluateAll((points) =>
      points.every((point) => {
        const r = point.getBoundingClientRect();
        return (
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) ===
          point
        );
      }),
    ),
  );
  // Pinch/wheel anchors must stay under the pointer on the scaled map.
  const anchor = map.locator(".mapPoint").nth(4);
  const center = async () => {
    const box = await anchor.boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const [x, y] = await center();
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -140);
  await page.waitForFunction(
    () => document.querySelector(".country.large").camera.zoom > 1.2,
  );
  await scrollLayout(await cards.evaluate((list) => list.scrollTop));
  const [u, v] = await center();
  assert.ok(Math.hypot(x - u, y - v) < 2);
  await map.locator('[data-map="plus"]').tap();
  const zoom = await map.evaluate((el) => el.camera.zoom);
  assert.ok(zoom > 1);
  await scrollLayout(0);
  assert.equal(await map.evaluate((el) => el.camera.zoom), zoom);
  await loadProgress(page, Array(10).fill(2));
  await page.locator('.stage[data-i="9"]').tap();
  await photo("locked");
  assert.equal(await cards.locator(".coursePanel").count(), 2);
  assert.equal(await front.getAttribute("data-course"), "A");
  assert.deepEqual((await codes()).slice(10), ["11A"]);
  assert.match(await header.textContent(), /3連続大勝/);
  assert.doesNotMatch(await cards.textContent(), /反転攻勢/);
  assert.equal(await cards.locator(".back [data-do=course]").count(), 0);
  await front.locator(".stage").tap();
  assert.equal(await page.locator(".mapPoint").count(), 11);
  assert.doesNotMatch(
    await page.textContent(".theatre"),
    /フェル峡谷|グレン尾根/,
  );
  assert.ok(await action.isEnabled());
  await loadProgress(page, [...Array(10).fill(3), 2]);
  await atEnd();
  assert.deepEqual((await codes()).slice(10), ["11B"]);
  await front.locator(".stage").tap();
  await header.tap();
  assert.deepEqual((await codes()).slice(10), ["11A", "12A"]);
  await page.locator('.stage[data-i="11"]').tap();
  assert.equal(await page.locator(".mapPoint").count(), 12);
  await header.tap();
  assert.equal(await selected.getAttribute("data-i"), "15");
  assert.equal(await page.locator(".mapPoint").count(), 11);
  await loadProgress(page, Array(20).fill(3), {
    secondaryWins: ["11A", "12A", "13A", "13B", "14B"],
    seenEndings: ["A1", "B1"],
  });
  await atEnd();
  assert.equal(await front.getAttribute("data-course"), "B");
  await page.locator('.stage[data-i="17"]').tap();
  await header.tap();
  assert.equal(await selected.getAttribute("data-i"), "12");
  assert.equal(
    await page.locator(".site.current .mapText").textContent(),
    "砲声の谷",
  );
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [320, 568],
    [768, 1024],
    [844, 390],
    [568, 320],
    [820, 1180],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await atEnd();
    await photo(width);
    const layout = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect(),
        map = rect(".country"),
        list = rect(".cards"),
        btn = rect('[data-do="prepare"]');
      const rows = [...document.querySelectorAll(".stage")].map((s) =>
        s.getBoundingClientRect(),
      );
      return {
        fits:
          btn.bottom <= innerHeight + 1 &&
          list.top >= rect("header").bottom - 1 &&
          (map.bottom <= list.top + 1 || map.left >= list.right - 1),
        stacked: rows.every(
          (r, i) => r.height >= 44 && (!i || rows[i - 1].bottom <= r.top + 1),
        ),
        overflow: [
          ...document.querySelectorAll(
            ".stage,.cards,.courseHandle,.campaign .primary",
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.innerText),
        scrollY,
      };
    });
    console.log(width, layout);
    assert.deepEqual(layout, {
      fits: true,
      stacked: true,
      overflow: [],
      scrollY: 0,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await atEnd();
  await page.locator(".stage[data-i='14']").tap();
  const prev = await cards.evaluate((el) => el.scrollTop);
  const rail = await page.locator(".back .courseRail").boundingBox();
  await page.touchscreen.tap(rail.x + rail.width / 2, rail.y + rail.height / 2);
  assert.equal(await selected.getAttribute("data-i"), "19");
  assert.equal(await cards.evaluate((el) => el.scrollTop), prev);
  assert.equal(
    await page.locator(".site.current .mapText").textContent(),
    "国境の夜明け",
  );
  await action.tap();
  await page.waitForSelector(".inStory");
  await page.locator('[data-do="menu"]:visible').first().tap();
  await selected.waitFor();
  assert.equal(await selected.getAttribute("data-i"), "19");
  assert.ok(
    await selected.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        document.querySelector(".cards").getBoundingClientRect().bottom + 1,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
