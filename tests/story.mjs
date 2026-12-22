import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { operations } from "../src/operation.ts";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 820 },
    hasTouch: true,
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") {
      console.log(m.text().slice(0, 350));
      errors.push(m.text());
    }
  });
  const btn = (id, n) =>
    p
      .locator(
        '[data-do="' +
          id +
          '"]' +
          (n === undefined ? "" : '[data-i="' + n + '"]') +
          ":visible",
      )
      .first();
  const go = (id, n) => btn(id, n).click({ timeout: 60000 });
  const shot = async (tag) => {
    await p.waitForTimeout(
      (await p.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ))
        ? 110
        : 780,
    );
    if (/^\d+-\d+$/.test(tag)) {
      const route = p.locator("#message .speaker");
      assert.ok(
        (
          await route.locator("span:not(.signal, .recipient)").innerText()
        ).trim(),
      );
      assert.match(await route.locator(".recipient").innerText(), /→.+へ$/);
      assert.equal(await p.locator(".dialogue span").count(), 2);
      const title = await p.locator(".episode").boundingBox();
      const message = await p.locator("#message").boundingBox();
      const bar = await p.locator(".briefActions").boundingBox();
      assert.ok(
        title.y + title.height < message.y,
        tag + " title overlaps radio",
      );
      assert.ok(
        message.y + message.height <= bar.y + 1,
        tag + " radio overlaps controls",
      );
    }
    await p.screenshot({ path: "/tmp/story-" + tag + ".jpg", quality: 94 });
    console.log(
      tag,
      await p.innerText(tag.startsWith("home-") ? ".dispatch" : "#shotName"),
    );
  };
  const layout = async (w, h) => {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(140);
    for (const key of [
      "#message",
      ".episode",
      ".nextLine",
      ".storyControls",
      "[data-do=advance]",
      "[data-do=start]",
      "header",
    ]) {
      const box = await p.locator(key).boundingBox();
      assert.ok(
        box &&
          box.x >= -1 &&
          box.y >= -1 &&
          box.y + box.height <= h + 1 &&
          box.x + box.width <= w + 1,
        key + JSON.stringify(box),
      );
    }
    const title = await p.locator(".episode").boundingBox(),
      line = await p.locator("#message").boundingBox();
    assert.ok(title.y + title.height < line.y, "text overlap");
  };
  await openCampaign(p);
  await go("help");
  await p.waitForSelector("dialog .missionSummary");
  await go("close");
  const goals = [
    /南の基地/,
    /線路の分岐/,
    /500点/,
    /2台/,
    /120秒/,
    /集合所/,
    /300点/,
    /戦車5両/,
    /60秒/,
    /敵司令部/,
  ];
  const clipped = [];
  for (const i of goals.keys()) {
    await go("stage", i);
    const { location } = operations[i];
    assert.ok((await p.innerText(".dispatch")).includes(location));
    if (i < 5) await shot("home-" + i);
    await go("prepare");
    await p.waitForSelector(".inStory .episode");
    assert.ok((await p.innerText(".episode .chapter")).includes(location));
    const summary = p.locator("#message .missionSummary");
    const orders = await summary.innerText();
    const summaryText = await summary.textContent();
    const conditions = await summary.locator(".conditions p").allTextContents();
    if (i === 0) assert.match(summaryText, /ドラヴェン国.*武装解除/);
    for (const label of [
      "戦況",
      "今回の任務",
      "勝利条件",
      "制限時間",
      "敗北条件",
    ])
      assert.ok(orders.includes(label));
    assert.match(
      await summary.locator(".conditions p").first().innerText(),
      goals[i],
    );
    await shot("summary-" + i);
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [320, 568],
      [568, 320],
      [1366, 820],
    ]) {
      await p.setViewportSize({ width, height });
      const overflow = await p
        .locator(".transmission")
        .evaluate((el) => [
          el.scrollHeight - el.clientHeight,
          el.scrollWidth - el.clientWidth,
        ]);
      if (i === 0 || overflow.some((n) => n > 1))
        await shot("summary-" + i + "-" + width);
      if (overflow.some((n) => n > 1))
        clipped.push({ i, width, height, overflow });
    }
    await go("nextLine");
    await shot(i + "-0");
    if (i === 6)
      assert.match(await p.innerText("#message"), /西は鉄橋、東は峠道/);
    if (i === 0) {
      await p.emulateMedia({ reducedMotion: "reduce" });
      await go("previousLine");
      assert.equal(await summary.textContent(), summaryText);
      await p.keyboard.press("ArrowRight");
      await layout(390, 844);
      await shot("mobile");
      await layout(844, 390);
      await shot("wide");
      await layout(320, 568);
      await shot("small");
      await layout(1366, 820);
      await go("atlas");
      assert.match(await p.textContent("dialog svg"), /ドラヴェン国/);
      assert.match(await p.textContent("dialog svg"), /ノルン山脈/);
      assert.match(await p.textContent("dialog svg"), /ラゼル海/);
      await go("close");
      await p.keyboard.press("ArrowRight");
      await go("previousLine");
      assert.match(await p.innerText("#shotName"), /監視所/);
    }
    await p.locator("#message").tap();
    await shot(i + "-1");
    await go("nextLine");
    await shot(i + "-2");
    await go("nextLine");
    await p.waitForSelector("#situation:visible");
    assert.ok((await p.innerText(".operationTitle")).includes(location));
    assert.deepEqual(
      await p.locator(".mapConditions dd").allTextContents(),
      conditions,
    );
    assert.equal(await p.innerText(".orderLead"), operations[i].order);
    assert.ok(
      (await p.textContent("#situation")).includes(operations[i].situation),
    );
    await shot("orders" + i);
    if (i === 3) {
      await go("advance");
      assert.ok((await p.innerText(".operationTitle")).includes(location));
      await shot("roster-" + i);
    }
    if (i === 0) {
      await go("advance");
      await go("plus", 7);
      await go("advance");
      const roster = await p.innerText(".deployRoster");
      await go("brief", 0);
      await go("replay");
      await p.keyboard.press("Escape");
      await go("brief", 2);
      assert.equal(await p.innerText(".deployRoster"), roster);
    }
    if (i === 2) {
      await go("replay");
      await go("start");
      await p.waitForSelector("#pauseToggle");
      assert.ok(!(await p.locator("body.inStory").count()));
      await go("briefing");
      assert.equal(
        await p.locator("dialog .missionSummary").textContent(),
        summaryText,
      );
      await go("close");
    }
    await go("menu");
    await p.emulateMedia({ reducedMotion: "reduce" });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(clipped, []);
} finally {
  await browser.close();
}
