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
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.click("[data-do=prepare]");
  await page.click(".chronicle .leaveEnding");
  await page.waitForSelector(".setup");
  const t = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: t });
  await page.clock.pauseAt(new Date(+t + 60000));
  await startFixedBattle(page);
  await page.click("[data-do=objective]");
  await page.click("[data-do=all]");
  await page.mouse.click(683, 384, { button: "right" });
  await page.click("[data-do=clear]");
  await page.clock.fastForward(37300);
  await page.screenshot({ path: "/tmp/blast.jpg", quality: 94 });
  await page.clock.fastForward(1200);
  await page.screenshot({ path: "/tmp/cleared.jpg", quality: 94 });
  await page.clock.fastForward(36400);
  assert.equal(await page.innerText("#enemy-score"), "0.0");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await page.clock.fastForward(1300);
  assert.match(await page.innerText("dialog[open]"), /勝利/);
  assert.match(await page.innerText("dialog[open]"), /敵軍全滅/);
  await page.screenshot({ path: "/tmp/elimination.jpg", quality: 94 });
  assert.deepEqual(errors, []);
  console.log("Final explosion precedes results OK");
} finally {
  await browser.close();
}
