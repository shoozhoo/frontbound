import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  console.log(browser.version());
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 0.75,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  page.setDefaultTimeout(30000);
  await page.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: "/tmp/" + name + ".jpg" });
  };
  const click = (action) =>
    page
      .locator("[data-do=" + action + "]")
      .first()
      .click();
  await page.waitForSelector(".stage");
  const chapters = [
    "途絶えた通信",
    "二度鳴る汽笛",
    "麦畑の交差点",
    "明け渡す谷",
    "灯の消えた夜",
    "潮が満ちる前に",
    "堤の向こう側",
    "森に響くエンジン",
    "雲の切れ間",
    "二本の橋を越えて",
  ];
  assert.deepEqual(await page.locator(".stage strong").allTextContents(), [
    "01",
    "02",
    "03",
    "04",
    "05",
    "06",
    "07",
    "08",
    "09",
    "10",
    "11A",
    "12A",
    "13A",
    "14A",
    "15A",
  ]);
  assert.deepEqual(
    await page.locator(".site .mapText").allTextContents(),
    chapters,
  );
  assert.equal(await page.locator(".mapPoint").count(), 10);
  assert.match(await page.innerText("footer"), /0 \/ 10/);
  await shot("home");
  for (const [i, name] of chapters.entries()) {
    await page.locator(".mapPoint").nth(i).tap();
    assert.ok((await page.innerText(".stage.selected")).includes(name));
    assert.equal(await page.textContent(".site.current .mapText"), name);
  }
  await shot("campaign5");
  // Simulate a returning player with independent records for both old lists.
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("ridgeline");
        request.onsuccess = () => {
          const tx = request.result.transaction("data", "readwrite");
          tx.objectStore("data").put(
            { trialStars: [3, 3, 3], campaignStars: [0, 2, 1, 3] },
            "profile",
          );
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await page.waitForSelector(".stage");
  assert.equal(await page.innerText("footer b"), "3 / 10");
  assert.deepEqual(
    await page
      .locator(".stage")
      .evaluateAll((items) =>
        items.map((el) => el.querySelectorAll(".gold").length),
      ),
    [0, 2, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  );
  assert.doesNotMatch(
    await page.textContent(".cards"),
    /未クリア|敗北|辛勝|勝利|大勝/,
  );
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [768, 1024],
    [844, 390],
    [568, 320],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await shot("campaign-" + width);
    const layout = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const map = box(".country"),
        list = box(".cards"),
        footer = box("footer");
      return {
        progress:
          !footer.height ||
          (footer.top >= box(".dispatch").bottom &&
            footer.left >= box("[data-do=prepare]").right),
        stars: [...document.querySelectorAll(".stage")].every((card) => {
          if (card.disabled)
            return !!card.querySelector(".lucide-lock-keyhole");
          const stars = card.querySelectorAll(".stars svg");
          const rect = card.getBoundingClientRect();
          return (
            stars.length === 3 &&
            [...stars].every((star) => {
              const r = star.getBoundingClientRect();
              return (
                r.width >= 10 &&
                r.height >= 10 &&
                r.left >= rect.left &&
                r.right <= rect.right &&
                r.top >= rect.top &&
                r.bottom <= rect.bottom
              );
            })
          );
        }),
        inside:
          box(".stage").top >= box("header").bottom - 1 &&
          box("[data-do=prepare]").bottom <= innerHeight,
        separate: map.bottom <= list.top || map.left >= list.right,
      };
    });
    assert.ok(
      layout.progress && layout.stars && layout.inside && layout.separate,
      JSON.stringify({ width, layout }),
    );
  }
  await click("settings");
  await page.selectOption("#quality", "0.7");
  await page.uncheck("#meter");
  await click("close");
  await page.click('.stage[data-i="1"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await click("advance");
  await page.click('[data-do="plus"][data-i="0"]');
  await page.click('[data-do="minus"][data-i="0"]');
  await shot("prep");
  await click("start");
  await shot("game");
  await page.waitForTimeout(3200);
  await click("roster");
  await click("unit");
  await shot("detail");
  await page.keyboard.press("Home");
  await click("all");
  await page.mouse.click(625, 330, { button: "right" });
  await click("pause");
  await click("resume");
  await page.setViewportSize({ width: 844, height: 390 });
  await shot("mobile");
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, coords) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: coords.map(([x, y], id) => ({ x, y, id })),
    });
  await page.touchscreen.tap(450, 147);
  await touch("touchStart", [[350, 135]]);
  await touch("touchMove", [[320, 160]]);
  await touch("touchEnd", []);
  await touch("touchStart", [
    [320, 160],
    [480, 160],
  ]);
  await touch("touchMove", [
    [270, 110],
    [530, 190],
  ]);
  await touch("touchEnd", []);
  await shot("touch");
  await click("pause");
  await click("menu");
  await shot("mini");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("portrait");
  await click("prepare");
  await page.waitForSelector(".setup");
  await shot("portprep");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.clock.install();
  await click("start");
  await page.clock.fastForward(190000);
  await page.waitForSelector("dialog.debrief[open]");
  assert.match(await page.innerText("dialog h2"), /本編 02/);
  await click("retry");
  await page.waitForSelector(".setup");
  assert.match(await page.textContent(".operationTitle"), /二度鳴る汽笛/);
  await click("menu");
  await page.reload();
  await page.waitForSelector(".stage.selected");
  assert.equal(await page.locator(".stage:enabled").count(), 10);
  assert.equal(await page.innerText("footer b"), "3 / 10");
  console.log(
    "Campaign selection, map, legacy scores, touch, retry and reload OK",
  );
  if (errors.length) throw errors[0];
} finally {
  await browser.close();
}
