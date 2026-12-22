import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const tap = (key) => p.locator(`[data-do="${key}"]:visible`).first().tap();
  const goal = p.getByRole("button", { name: "勝利条件", exact: true });
  await openCampaign(p);
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    await p.click(`.stage[data-i="${i}"]`);
    await tap("prepare");
    const summary = await p.locator("#message .missionSummary").textContent();
    const grading = await p.textContent("#situation .grading");
    const required = i === 9 ? 65 : i === 8 ? 62 : 55;
    assert.match(grading, new RegExp(`50%.*勝利.*${required}%.*大勝`));
    if (i >= 6)
      assert.ok((await p.textContent("#situation")).includes(`敵は${i * 5}隊`));
    await tap("start");
    await goal.waitFor();
    assert.match(await goal.innerText(), /勝利条件/);
    if (i === 0) await p.screenshot({ path: "/tmp/goal-hud.jpg" });
    await goal.tap();
    const detail = p.locator("dialog .battleBrief");
    assert.equal(
      await detail.locator(".missionSummary").textContent(),
      summary,
    );
    assert.match(await detail.innerText(), /副任務/);
    assert.equal(await detail.locator(".grading").textContent(), grading);
    const timer = await p.innerText("#timer");
    assert.ok((await p.innerText("dialog h2")).includes(timer));
    assert.ok(await p.locator("#planning").isVisible());
    for (const [width, height] of [
      [844, 390],
      [568, 320],
      [390, 844],
      [320, 568],
      [1366, 768],
    ]) {
      await p.setViewportSize({ width, height });
      const layout = await p.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        const panel = rect(".battleBrief");
        const rule = rect(".battleBrief .conditions");
        return {
          fits:
            rule.top >= panel.top - 1 &&
            rule.bottom <= panel.bottom + 1 &&
            rule.right <= panel.right + 1,
          controls:
            rect("#objectives button:last-child").right <= innerWidth &&
            rect("dialog [data-do=close]").bottom <= innerHeight &&
            rect("[data-do=briefing]").right <= rect("#objectives").right,
        };
      });
      if (i === 0 || !layout.fits || !layout.controls)
        await p.screenshot({ path: `/tmp/goal-${i}-${width}.jpg` });
      assert.ok(
        layout.fits && layout.controls,
        JSON.stringify({ i, width, layout }),
      );
    }
    assert.equal(await p.innerText("#timer"), timer);
    await tap("close");
    assert.ok(await p.locator("#planning").isVisible());
    await p.setViewportSize({ width: 390, height: 844 });
    if (i === 0 || i === 3)
      await p.screenshot({ path: `/tmp/goal-hud-${i}.jpg` });
    await goal.tap();
    await p.keyboard.press("Escape");
    assert.ok(await detail.isHidden());
    assert.ok(await p.locator("#planning").isVisible());
    await tap("resume");
    assert.ok(await p.locator("#planning").isHidden());
    await tap("pause");
    await tap("menu");
    await p.setViewportSize({ width: 844, height: 390 });
    console.log("Battle conditions", i, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
