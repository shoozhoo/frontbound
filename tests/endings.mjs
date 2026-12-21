import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (err) => {
    console.error(err);
    errors.push(err.message);
  });
  page.setDefaultTimeout(7000);
  await page.goto(new URL("../docs/campaign.html#15A", import.meta.url).href);
  await page.click("#tryEnding");
  const tasks = page.locator("#endingTasks input");
  const heading = page.locator("#endingResult h3");
  const titles = ["A1　帰還", "A2　迎えの灯", "B1　国境郵便", "B2　夜明け"];
  for (const route of ["A", "B"]) {
    if (route === "B") await page.click('[data-route="B"]');
    assert.equal(await tasks.count(), 5);
    assert.equal(await page.locator("#endingTasks :checked").count(), 0);
    for (let mask = 0; mask < 32; mask++) {
      const flags = Array.from({ length: 5 }, (_, i) => !!(mask & (1 << i)));
      await tasks.evaluateAll((inputs, flags) => {
        inputs.forEach((input, i) => {
          if (input.checked !== flags[i]) input.click();
        });
      }, flags);
      const second = flags[4] && flags.slice(0, 4).filter(Boolean).length >= 3;
      assert.equal(
        await heading.innerText(),
        titles[(route === "A" ? 0 : 2) + Number(second)],
      );
      const result = await page.innerText("#endingResult");
      assert.match(result, /領土をすべて取り戻し、両国の国境は全域で開戦前/);
      if (route === "A") {
        assert.match(result, /撤退の命令/);
        assert.match(result, /中立国の仲介/);
        assert.doesNotMatch(result, /南洋同盟/);
        if (second) {
          assert.match(result, /両国とも国境から同じ距離/);
          assert.match(result, /第三国の監視団/);
        } else {
          assert.match(
            result,
            /エルディアだけが国境地帯に戦車と重砲を置けない/,
          );
          assert.match(result, /避難のときの鞄/);
          assert.match(result, /最後の一人まで、返事があった/);
        }
      } else {
        assert.match(result, /停戦放送/);
        if (second) {
          assert.match(result, /第三国の仲介を受けず、単独で/);
          assert.match(result, /連邦だけが十年間/);
          assert.match(result, /復旧費も、連邦が全額負担/);
          assert.match(result, /主力の大半を失った/);
          assert.match(result, /海外の駐留軍を呼び戻した/);
          assert.match(result, /南洋同盟だけになった/);
        } else {
          assert.match(result, /直接交渉で対等な停戦協定/);
          assert.match(result, /南洋同盟との軍事的な均衡は保たれた/);
          assert.doesNotMatch(result, /主力の大半を失った/);
        }
      }
    }
  }
  await page.click('[data-route="A"]');
  assert.equal(await heading.innerText(), titles[1]);
  await page.click("#close");
  await page.click("#readAll");
  assert.deepEqual(
    await page.locator("#reading .endingTitle").allTextContents(),
    titles,
  );
  assert.equal(
    await page
      .locator("#reading .aftermath")
      .filter({ hasText: "国境は全域で開戦前" })
      .count(),
    4,
  );
  await page.click("#close");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#country");
  await page.click("#B");
  await page.click("#endingTrial");
  assert.equal(await heading.innerText(), titles[3]);
  await tasks.last().uncheck();
  assert.equal(await heading.innerText(), titles[2]);
  assert.ok(
    await page
      .locator("#pop")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await page.click("#close");
  await page.goto(new URL("../docs/campaign.html#15B", import.meta.url).href);
  await page.waitForSelector("#brief .endingTitle");
  assert.deepEqual(
    await page.locator("#brief .endingTitle").allTextContents(),
    titles.slice(2),
  );
  await page.goto(new URL("../docs/campaign.html#10", import.meta.url).href);
  for (const [all, expected] of [
    [0, titles[1]],
    [1, titles[2]],
  ]) {
    await page.click("#front");
    await page.click(`[data-all="${all}"]`);
    await page.click("#followRoute");
    assert.equal(await heading.innerText(), expected);
    await page.click("#close");
  }
  assert.deepEqual(errors, []);
  console.log(
    "64 ending combinations, independent routes, story list and mobile map OK",
  );
} finally {
  await browser.close();
}
