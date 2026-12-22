import { openCampaign } from "./fixtures/campaign.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const stage of [7, 10]) {
    const p = await browser.newPage({
      viewport: { width: 1366, height: 820 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(30000);
    const button = (action, i) =>
      p
        .locator(
          `[data-do="${action}"]${i === undefined ? "" : '[data-i="' + i + '"]'}:visible`,
        )
        .first();
    const tap = (action, i) => button(action, i).tap();
    const photo = (name) =>
      p.screenshot({
        path: `/tmp/ridge-deploy-${stage}-${name}.jpg`,
        quality: 90,
      });
    await openCampaign(p, stage - 1);
    await tap("stage", stage - 1);
    await tap("prepare");
    await p.waitForSelector(".inStory");
    await tap("brief", 0);
    await p.waitForSelector("#situation:visible");
    await photo("map");
    await tap("brief", 2);
    const names = stage === 7 ? ["西隊", "東隊"] : ["北隊", "南隊"];
    const first = p.locator(".deployRoster [data-i='0'] em");
    const pins = p.locator("#deployGrid .occupied, #deployGrid .chosenPin");
    const selected = p.locator(".deployRoster [aria-pressed=true]");
    const zone = (i) => p.locator(`#deployGrid [data-zone="${i}"]`);
    const teamSize = stage - 1;
    const before = await p.innerText(".deployRoster");
    assert.equal(await selected.count(), teamSize);
    await photo("overview");
    await zone(0).hover();
    await p.mouse.down();
    await zone(1).hover();
    assert.equal(await p.locator("#deployGhost i").count(), teamSize);
    assert.equal(await p.innerText(".deployRoster"), before);
    await photo("drag");
    await p.mouse.up();
    assert.ok(
      (await selected.allInnerTexts()).every((s) => s.includes(names[1])),
    );
    await tap("undoDeploy");
    assert.equal(await p.innerText(".deployRoster"), before);
    await tap("typeDeploy", 1);
    assert.equal(await selected.count(), stage === 7 ? 3 : 5);
    await zone(1).tap();
    assert.ok(
      (await selected.allInnerTexts()).every((s) => s.includes(names[1])),
    );
    await tap("undoDeploy");
    await tap("multiDeploy");
    for (const i of [0, 2])
      await p.locator(`.deployRoster [data-i="${i}"]`).tap();
    assert.equal(await selected.count(), 2);
    await tap("multiDeploy");
    if (stage === 10) {
      await tap("ferry");
      assert.ok(
        (await selected.allInnerTexts()).every((s) => s.includes("東岸")),
      );
      await tap("undoDeploy");
    }
    await zone(1).tap();
    assert.equal(await selected.count(), 2);
    assert.ok(
      (await selected.allInnerTexts()).every((s) => s.includes(names[1])),
    );
    await tap("undoDeploy");
    for (const [width, height] of [
      [1366, 820],
      [390, 844],
      [844, 390],
      [320, 568],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(250);
      await tap("wingSelect", 0);
      await photo(width);
      await zone(1).tap();
      assert.equal(await selected.count(), teamSize);
      assert.ok(
        (await selected.allInnerTexts()).every((s) => s.includes(names[1])),
      );
      await tap("undoDeploy");
      await p.locator(".deployRoster [data-i='0']").tap();
      await photo(width + "-detail");
      assert.ok((await first.innerText()).includes(names[0]));
      assert.equal(await pins.count(), stage - 1);
      await tap("area", 1);
      assert.equal(await p.locator("#deployGrid .chosenPin").count(), 0);
      const cells = p.locator("#deployGrid .vacant");
      assert.ok(await cells.count());
      await cells.first().tap();
      assert.ok((await first.innerText()).includes(names[1]));
      assert.equal(await pins.count(), stage);
      await p.locator(".deployRoster [data-i='2']").tap();
      assert.equal(
        await button("area", 0).getAttribute("aria-pressed"),
        "true",
      );
      await tap("autoPlace");
      assert.equal(await p.innerText(".deployRoster"), before);
      await tap("undoDeploy");
      assert.ok((await first.innerText()).includes(names[1]));
      await tap("undoDeploy");
    }
    await tap("typeDeploy", 1);
    await zone(1).tap();
    await tap("start");
    await tap("pause");
    await tap(stage === 7 ? "bank" : "division", 1);
    await photo("battle");
    assert.deepEqual(errors, []);
    console.log(stage, "two areas, touch placement, reset and sortie OK");
    await p.close();
  }
} finally {
  await browser.close();
}
