import { chromium } from "playwright";
import assert from "node:assert/strict";
import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { battleKey, encodeBattle } from "../src/autosave.ts";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 180));
  });
  const click = async (id, i) =>
    page
      .locator(
        '[data-do="' +
          id +
          '"]' +
          (i === undefined ? "" : '[data-i="' + i + '"]'),
      )
      .filter({ visible: true })
      .first()
      .click();
  await page.goto(new URL("../dist/Frontbound.html", import.meta.url).href);
  await page.waitForSelector(".stage.selected");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const q = indexedDB.open("ridgeline");
        q.onsuccess = () => {
          const tx = q.result.transaction("data", "readwrite");
          tx.objectStore("data").put(
            {
              campaignStars: Array(20).fill(3),
              secondaryWins: ["11A", "12A", "13A", "11B", "12B", "13B"],
            },
            "profile",
          );
          tx.oncomplete = () => resolve(true);
        };
      }),
  );
  await page.reload();
  for (const i of process.env.END_ONLY
    ? []
    : [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]) {
    if (!(await page.locator('.stage[data-i="' + i + '"]').count()))
      await click("course", i < 15 ? 10 : 15);
    await click("stage", i);
    const code = campaign[i].en;
    await page.waitForSelector('.stage.selected[data-i="' + i + '"]');
    if (i === 10 || i === 15)
      await page.screenshot({ path: "/tmp/route" + code + ".png" });
    await click("prepare");
    await page.waitForSelector(".inStory");
    assert.match(await page.innerText(".missionSummary"), /副任務/);
    if (i === 19) await page.screenshot({ path: "/tmp/brief" + code + ".png" });
    await click("brief", 0);
    await page.waitForSelector("#situation:visible");
    await click("start");
    await click("pause");
    await page.waitForSelector("#planning:visible");
    if (i === 17) await click("convoy", 0);
    await click("all");
    await click("siteOrder", 0);
    console.log(code, await page.innerText("#missionStatus"));
    if (i === 13 || i === 14 || i === 17) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: "/tmp/battle" + code + ".png" });
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    await click("menu");
  }
  for (const i of [14, 19]) {
    const stage = campaign[i],
      g = new Game(stage, stage.preset),
      planned = g.team(0).map(g.world.cell);
    const f = g.mission.finale;
    for (const u of g.team(1)) u.hp = 0;
    if (i === 14) {
      // keep one enemy alive so this checks the objective victory
      const enemy = g.all.find((u) => u.side);
      enemy.hp = enemy.d.hp;
      f.state.started = true;
      f.zones[1].owner = f.zones[2].owner = 0;
      f.state.timer = 29.9;
    } else {
      f.state.timer = 89.9;
      f.state.loaded = true;
      for (const z of f.zones) z.owner = 0;
    }
    const save = encodeBattle(g, planned, {
      x: 480,
      z: 800,
      span: 850,
      angle: 0,
      selected: [],
      groups: [[], [], []],
      range: "attack",
      elevation: false,
      mapHidden: false,
    });
    await page.evaluate(
      ([key, save]) => localStorage.setItem(key, save),
      [battleKey, save],
    );
    await page.reload();
    await click("resume");

    const action = page.locator("dialog.debrief [data-do=ending]");
    await action.waitFor();
    assert.equal(await page.locator(".ending").count(), 0);
    assert.equal(
      await action.getAttribute("data-ending"),
      i === 14 ? "A2" : "B2",
    );
    await action.click();
    await page.waitForSelector("body.cinema main .ending");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.match(
      await page.innerText(".ending"),
      i === 14 ? /ノルン協定/ : /二強時代の終わり/,
    );
    assert.equal(await page.locator("[data-do=next]").count(), 0);
    for (let n = 0; n < (i === 14 ? 3 : 4); n++) {
      await page.locator(".stills .current").evaluate((img) => img.decode());
      await page.locator(".nextEnding").click();
    }
    await page.waitForSelector(".stage.selected");
  }
  await click("endings");
  assert.equal(await page.locator(".endingList button").count(), 2);
  await click("ending");
  await page.waitForSelector(".ending");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".endingList");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
