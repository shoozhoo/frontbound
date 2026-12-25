import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview, createServer } from "vite";
import { loadProgress } from "./fixtures/campaign.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => {
  console.error(e);
  errors.push(e);
});
page.on("response", (r) => {
  if (r.status() >= 400) errors.push(r.url());
});
async function english() {
  await page.waitForSelector(".stage.selected");
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal(await page.innerText("h1"), "Stage Select");
  await checkText();
}
async function checkText() {
  const labels = await page.evaluate(() =>
    [
      document.body.innerText,
      ...[...document.querySelectorAll("[title],[aria-label]")].flatMap((e) => [
        e.title,
        e.getAttribute("aria-label"),
      ]),
    ].join(" "),
  );
  assert.doesNotMatch(labels.replace("日本語", ""), /[ぁ-んァ-ヶ一-龠]/);
}
const click = (action) =>
  page
    .locator('[data-do="' + action + '"]:visible')
    .first()
    .click();
try {
  for (const start of [createServer, preview]) {
    const server = await start({
      server: { host: "127.0.0.1", port: 0 },
      preview: { host: "127.0.0.1", port: 0 },
    });
    try {
      if (start === createServer) await server.listen();
      const root = server.resolvedUrls.local[0];
      await page.goto(root + "?demo=1");
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForSelector("a.language");
      assert.ok(
        await page.evaluate(
          () =>
            document.querySelector(".menu nav").getBoundingClientRect().right <=
            innerWidth,
        ),
      );
      await page.click("a.language");
      await english();
      assert.equal(page.url(), root + "en/?demo=1");
      assert.equal(await page.evaluate(() => document.baseURI), page.url());
      assert.equal(await page.innerText(".stageName"), "Broken Contact");
      await page.click("a.language");
      await page.waitForSelector(".stage");
      assert.equal(page.url(), root + "?demo=1");
      assert.equal(await page.innerText("h1"), "ステージ選択");
      console.log(start.name, "OK");
    } finally {
      await server.close();
    }
  }
  await page.goto(
    new URL("../dist/Frontbound.html?lang=en", import.meta.url).href,
  );
  await english();
  await loadProgress(page, Array(20).fill(3));
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await checkText();
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector(".menu nav").getBoundingClientRect().right <=
          innerWidth,
      ),
    );
    await page.screenshot({ path: "/tmp/en-home-" + width + ".jpg" });
  }
  await click("inspect");
  await page.waitForSelector(".galleryBar");
  await checkText();
  await click("compare");
  await checkText();
  await click("close");
  await click("settings");
  await checkText();
  await click("close");
  await click("help");
  await checkText();
  await click("close");
  await page.click('.stage[data-i="1"]');
  await click("prepare");
  await page.waitForSelector(".setup");
  await checkText();
  await page.screenshot({ path: "/tmp/en-brief.jpg" });
  await click("advance");
  await page.screenshot({ path: "/tmp/en-prep.jpg" });
  await checkText();
  await click("start");
  await page.waitForSelector(".battle-name");
  await click("pause");
  await checkText();
  await page.screenshot({ path: "/tmp/en-battle.jpg" });
  await page.waitForFunction(() => localStorage.getItem("ridgeline.battle"));
  await page.goto(
    new URL("../dist/Frontbound.html?lang=ja", import.meta.url).href,
  );
  await page.waitForSelector(".battle-name");
  assert.equal(await page.textContent(".battle-name"), "二度鳴る汽笛");
  assert.deepEqual(errors, []);
  console.log("Standalone, English UI and cross-language resume OK");
} finally {
  await browser.close();
}
