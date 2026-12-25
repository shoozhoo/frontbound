import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const go = (command, i) =>
    p
      .locator(
        '[data-do="' +
          command +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]') +
          ":visible",
      )
      .first()
      .click();
  await p.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await p.click('.stage[data-i="0"]');
  await go("prepare");
  await p.click(".chronicle .leaveEnding");
  await p.waitForSelector(".setup");
  await go("advance");
  await go("plus", 0);
  await go("plus", 0);
  await p.clock.install();
  await go("start");
  await go("pause");
  for (const i of [0, 1, 2, 3, 4, 5]) {
    await go("roster");
    await go("unit", i);
    await go("objective", i % 2);
    await p.mouse.click(640, 400, { button: "right" });
  }
  await go("resume");
  await p.clock.fastForward(310000);
  await p.waitForSelector("dialog.debrief[open]");
  const grade = (await p.innerText(".verdict")).trim();
  console.log(await p.innerText("dialog"));
  assert.match(grade, /辛勝|勝利|大勝/);
  await p.screenshot({ path: "/tmp/rt-flow-win.jpg", quality: 94 });
  await go("next");
  await p.waitForSelector(".setup");
  assert.match(await p.innerText(".operationTitle"), /オルド川河口/);
  await go("menu");
  await p.reload();
  await p.waitForSelector(".stage");
  assert.ok((await p.locator(".stage").first().innerText()).includes(grade));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
