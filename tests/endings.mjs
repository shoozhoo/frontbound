import assert from "node:assert/strict";
import { chromium } from "playwright";
import { operations } from "../src/operation.ts";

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
  page.setDefaultTimeout(30000);
  const places = new Map(
    operations
      .slice(0, 10)
      .map(({ location }, i) => [String(i + 1).padStart(2, "0"), location]),
  );
  for (const [id, name] of [
    ["11A", "ミル支谷"],
    ["12A", "フェル峡谷"],
    ["13A", "ノルン山脈南斜面"],
    ["14A", "シルバ盆地"],
    ["15A", "ノルン峠"],
    ["11B", "グレン尾根"],
    ["12B", "エナ盆地"],
    ["13B", "ルーゼ湖"],
    ["14B", places.get("04")],
    ["15B", places.get("01")],
  ])
    places.set(id, name);
  for (const [id, name] of places) {
    await page.goto(
      new URL(`../docs/campaign.html#${id}`, import.meta.url).href,
    );
    await page.locator("#time .eyebrow", { hasText: `STAGE ${id}` }).waitFor();
    assert.ok((await page.innerText("#place")).includes(name), id + " " + name);
  }
  await page.goto(new URL("../docs/campaign.html#15A", import.meta.url).href);
  await page.click("#tryEnding");
  const tasks = page.locator("#endingTasks input");
  const heading = page.locator("#endingResult h3");
  const titles = [
    "A1　帰還",
    "A2　ノルン協定",
    "B1　国境の再開",
    "B2　二強時代の終わり",
  ];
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
        assert.match(result, /峠への攻撃を打ち切った/);
        assert.match(result, /中立国の仲介/);
        assert.match(result, /制裁の発動も迫ったドラヴェン/);
        if (second) {
          assert.match(result, /両国とも国境から同じ距離/);
          assert.match(result, /第三国の監視団/);
        } else {
          assert.match(
            result,
            /エルディアは五年間、国境地帯に戦車と重砲を置かない.*ドラヴェン側には同じ制限がない/,
          );
          assert.match(result, /開戦の目的を達した/);
          assert.match(result, /ベルナ駅に北行きの定期列車/);
          assert.match(result, /北部の避難路/);
        }
      } else {
        assert.match(result, /停戦放送/);
        if (second) {
          assert.match(result, /第三国の仲介を受けず、単独で/);
          assert.match(result, /ドラヴェンだけが十年間/);
          assert.match(result, /復旧費をドラヴェンが全額負担/);
          assert.match(result, /精鋭部隊の大半を失った/);
          assert.match(result, /五年後.*海外基地の半数/);
          assert.match(result, /南洋同盟だけになった/);
        } else {
          assert.match(result, /直接交渉で対等な停戦協定/);
          assert.match(result, /南洋同盟との軍事的な均衡は保たれた/);
          assert.doesNotMatch(result, /精鋭部隊の大半を失った/);
        }
      }
    }
  }
  await page.click('[data-route="A"]');
  assert.equal(await heading.innerText(), titles[1]);
  await page.click("#close");
  await page.click("#readAll");
  const story = await page.locator("#reading").textContent();
  assert.doesNotMatch(story, /ミナ|母親|助手席|迎えの灯|国境郵便/);
  for (const { headline, report } of operations) {
    assert.ok(story.includes(headline), headline);
    assert.ok(story.includes(report), report);
  }
  assert.doesNotMatch(story, /連邦|王国|大統領|首相/);
  assert.match(story, /ドラヴェン政府.*軍事大国の威信/);
  assert.match(story, /沿岸三か国が共同で/);
  assert.match(story, /メリア海から駐留軍を引き揚げた/);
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
  assert.match(await page.textContent("#nation svg"), /ドラヴェン国/);
  assert.match(await page.textContent("#nation svg"), /ノルン山脈/);
  assert.match(await page.textContent("#nation svg"), /ラゼル海/);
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
    "20 locations, 64 ending combinations, independent routes, story list and mobile map OK",
  );
} finally {
  await browser.close();
}
