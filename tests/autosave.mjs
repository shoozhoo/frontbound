import { openCampaign } from "./fixtures/campaign.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(25000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "warning" && /復元|自動保存|中断|戦闘/.test(m.text()))
      console.log(m.text());
  });
  const click = (key, i) =>
    p
      .locator(
        '[data-do="' +
          key +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]') +
          ":visible",
      )
      .first()
      .click();
  const read = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("ridgeline.battle")));
  await openCampaign(p, 2);
  await click("stage", 2);
  await click("prepare");
  await click("brief", 0);
  await click("advance");
  await click("plus", 1);
  await click("start");
  await click("pause");
  assert.equal(await p.getAttribute("[data-do=range]", "data-range"), "attack");
  await click("all");
  await click("siteOrder", 1);
  await click("detach");
  await click("siteOrder", 0);
  await click("register");
  await click("group", 1);
  await click("range");
  await click("elevation");
  await click("resume");
  await p.waitForFunction(
    () => JSON.parse(localStorage.getItem("ridgeline.battle")).elapsed > 2,
  );
  const periodic = await read();
  assert.equal(periodic.stage, "麦畑の交差点");
  console.log("Periodic save at", periodic.elapsed);
  await click("pause");
  await click("map");
  await click("objective", 1);
  const hud = async () =>
    Promise.all(
      ["#chosen", "#timer", "#ally-score", "#missionStatus", "#metreRule"].map(
        (s) => p.innerText(s),
      ),
    );
  const before = await hud();
  // The hidden tab may be discarded without ever receiving an unload event.
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const saved = await read();
  assert.equal(saved.view.range, "sight");
  assert.ok(saved.view.mapHidden && saved.view.elevation);
  assert.deepEqual(saved.view.groups[1], [0, 2]);
  assert.ok(saved.units[0].path.length > 0);
  await p.reload();
  await p.waitForSelector('[data-do="resume"]');
  assert.equal(await p.getAttribute("[data-do=range]", "data-range"), "sight");
  assert.deepEqual(await hud(), before);
  assert.equal(
    await p.getAttribute("[data-do=elevation]", "aria-pressed"),
    "true",
  );
  assert.ok(await p.locator("#map").isHidden());
  await click("clear");
  await click("group", 1);
  assert.equal(await p.innerText("#chosen"), before[0]);
  await p.waitForTimeout(1100);
  assert.equal(await p.innerText("#timer"), before[1]);
  console.log("Restored", before);
  await p.screenshot({ path: "/tmp/ridge-autosave.jpg", quality: 90 });
  await click("resume");
  await p.waitForTimeout(1400);
  await p.reload();
  await p.waitForSelector('[data-do="resume"]');
  assert.notEqual(await p.innerText("#timer"), before[1]);
  await click("menu");
  assert.equal(await read(), null);
  await p.reload();
  await p.waitForSelector(".stage");
  console.log("Second reload and retreat OK");
  await p.evaluate(() => localStorage.setItem("ridgeline.battle", "{invalid"));
  await p.reload();
  await p.waitForSelector("dialog[open]");
  assert.match(await p.innerText("dialog"), /復元できません/);
  assert.equal(await read(), null);
  await click("close");
  await click("stage", 1);
  await click("prepare");
  await click("brief", 0);
  await p.clock.install();
  await click("start");
  assert.ok(await read());
  assert.equal((await read()).view.range, "attack");
  await p.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await p.waitForSelector('[data-do="resume"]');
  await click("resume");
  await p.clock.fastForward(190000);
  await p.waitForSelector("dialog.debrief[open], #departure");
  assert.equal(await read(), null);
  console.log("Battle ended and save cleared");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
