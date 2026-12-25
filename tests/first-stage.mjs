import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 820 },
    hasTouch: true,
  });
  await p.addInitScript(() => {
    let seed = 121;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  p.setDefaultTimeout(30000);
  const click = (id, i) =>
    p
      .locator(
        '[data-do="' +
          id +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]'),
      )
      .first()
      .click();
  const photo = async (n) => {
    console.log(
      n,
      await p.locator("#timer,#radioGuide p,.verdict").allInnerTexts(),
    );
    await p.screenshot({ path: "/tmp/first-" + n + ".jpg", quality: 94 });
  };
  const size = (width, height) => p.setViewportSize({ width, height });
  await p.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await p.waitForSelector(".storyStage.selected");
  assert.equal(await p.locator(".stage").count(), 1);
  await photo("home");
  await size(390, 844);
  await photo("home-mobile");
  await size(844, 390);
  await photo("home-wide");
  await size(1366, 820);
  await click("prepare");
  await p.click(".chronicle .leaveEnding");
  await p.waitForSelector(".setup");
  await click("brief", 0);
  await photo("brief");
  await click("advance");
  await click("plus", 7);
  await click("minus", 7);
  await click("advance");
  assert.equal(await p.locator(".deployRoster button").count(), 3);
  await p.clock.install();
  await click("start");
  const skip = async (n) => {
    await p.clock.fastForward(n * 1000);
    await p.clock.fastForward(250);
  };
  const waitForRecovery = async (initial = 38) => {
    await skip(initial);
    for (let i = 0; i < 60; i++) {
      if ((await p.innerText("#missionStatus")).includes("基地へ戻る")) return;
      await skip(1);
    }
    assert.fail("通信記録を回収できませんでした");
  };
  await skip(1);
  await photo("start");
  await click("all");
  await click("task");
  await skip(25);
  await p.waitForSelector("[data-do=resume]");
  await photo("contact");
  await size(390, 844);
  await photo("contact-mobile");
  assert.ok(
    await p.locator("[data-do=task]").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return (
        document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        ) === el
      );
    }),
  );
  await size(844, 390);
  await photo("contact-wide");
  await size(1366, 820);
  await click("resume");
  await skip(20);
  for (
    let i = 0;
    i < 30 && !(await p.innerText("#objectives")).includes("修理済み");
    i++
  )
    await skip(1);
  await photo("repair");
  assert.match(await p.innerText("#objectives"), /修理済み/);
  await click("roster");
  await click("unit", 1);
  await click("task");
  await skip(21);
  await photo("climb");
  await waitForRecovery(17);
  await photo("records");
  assert.match(await p.innerText("[data-do=task]"), /街道・1隊/);
  assert.match(await p.innerText("#missionStatus"), /基地へ戻る/);
  await click("task");
  await skip(100);
  await p.waitForSelector("dialog.debrief[open]");
  await photo("result");
  assert.match(await p.innerText(".epilogue"), /遮断機/);
  assert.match(await p.innerText(".epilogue p:last-child"), /ベルナ駅/);
  await size(390, 844);
  await p.locator(".epilogue").scrollIntoViewIfNeeded();
  assert.ok(
    await p
      .locator("dialog.debrief")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  assert.match(await p.innerText(".campaignReport"), /回答期限を待たずに侵攻/);
  await p.locator(".campaignReport").scrollIntoViewIfNeeded();
  await photo("result-mobile");
  await size(1366, 820);
  await click("retry");
  await p.waitForSelector(".setup");
  await click("start");
  await click("all");
  assert.equal(await p.locator("#roster .on[data-do=unit]").count(), 3);
  await click("task");
  await skip(25);
  await click("resume");
  // Send the entire formation north before repairs finish.
  for (
    let i = 0;
    i < 20 && !(await p.innerText("#missionStatus")).includes("回収");
    i++
  )
    await skip(1);
  await click("task");
  await waitForRecovery();
  assert.match(await p.innerText("#objectives"), /避難済み/);
  // Losses on the climb can change the size of the escort.
  const survivors = await p.locator("#roster [data-do=unit]").count();
  assert.ok(survivors >= 2);
  assert.equal(await p.locator("#roster .on[data-do=unit]").count(), survivors);
  assert.equal(await p.innerText("[data-do=task]"), `街道・${survivors}隊`);
  await photo("choice");
  await click("pause");
  await p.mouse.move(790, 330);
  await p.mouse.wheel(0, -2400);
  await skip(0.3);
  await photo("slope");
  await click("elevation");
  await skip(0.3);
  const elevation = async () => {
    const text = await p.innerText("#probe span");
    assert.match(text, /標高 (\d+)m/);
    return Number(text.match(/標高 (\d+)m/)[1]);
  };
  const height = await elevation();
  assert.ok(height > 25 && height < 105, "mid-slope " + height);
  await click("elevation");
  const turn = async (distance) => {
    await p.keyboard.down("Alt");
    await p.mouse.move(683, 410);
    await p.mouse.down({ button: "middle" });
    await p.mouse.move(683 + distance, 410);
    await p.mouse.up({ button: "middle" });
    await p.keyboard.up("Alt");
    await skip(0.3);
  };
  await turn(125);
  await photo("side");
  await click("elevation");
  await skip(0.3);
  assert.ok(Math.abs((await elevation()) - height) <= 1);
  await click("elevation");
  await turn(-125);
  await click("resume");
  await size(390, 844);
  await photo("choice-mobile");
  for (const id of ["trail", "task"]) {
    await p.locator(`[data-do="${id}"]`).click({ trial: true });
  }
  await size(1366, 820);
  await click("trail");
  await skip(34);
  await photo("trail");
  await skip(170);
  await p.waitForSelector("dialog.debrief[open]");
  assert.match(await p.innerText(".epilogue"), /偵察車を残して退避/);
  await click("next");
  assert.equal(await p.innerText(".chronicle h1"), "回答を待たずに");
  await p.click(".nextEnding");
  assert.equal(await p.innerText(".chronicle h1"), "最後の列車");
  assert.match(await p.innerText(".chronicle p"), /ベルナ駅.*住民.*南.*線路/);
  assert.equal(
    await p.innerText(".passageRoute > span"),
    "アルス国境 → ベルナ",
  );
  await p.click(".nextEnding");
  await p.waitForSelector(".setup");
  assert.match(await p.innerText(".operationTitle"), /二度鳴る汽笛/);
  await click("menu");
  await p.reload();
  await p.waitForSelector(".storyStage.selected");
  assert.ok((await p.locator(".storyStage.selected .stars .gold").count()) > 0);
  assert.equal(await p.locator(".stage").count(), 2);
  assert.equal(await p.locator(".mapPoint").count(), 2);
  assert.equal(await p.locator(".stage[data-i='1'] .stars .gold").count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
