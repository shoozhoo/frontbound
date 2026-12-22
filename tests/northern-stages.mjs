import { openCampaign } from "./fixtures/campaign.mjs";
import { sortie } from "./fixtures/north.mjs";
import { battleKey, encodeBattle } from "../src/autosave.ts";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
await mkdir("/tmp/north", { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const stage of [8, 9, 10]) {
    const p = await b.newPage({
      viewport: { width: 1366, height: 820 },
      reducedMotion: "reduce",
      hasTouch: true,
    });
    await p.addInitScript(() => {
      let seed = 300;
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
    p.setDefaultTimeout(45000);
    const click = (id, i) =>
      p
        .locator(
          '[data-do="' +
            id +
            '"]' +
            (i === undefined ? "" : '[data-i="' + i + '"]'),
        )
        .filter({ visible: true })
        .first()
        .click();
    const photo = async (n) => {
      console.log(
        n,
        await p
          .locator("#timer,#missionStatus,#income,#radioGuide p,.verdict")
          .allInnerTexts(),
      );
      await p.screenshot({ path: "/tmp/north/" + n + ".jpg", quality: 94 });
    };
    const size = (width, height) => p.setViewportSize({ width, height });
    await openCampaign(p, stage - 1);
    await click("stage", stage - 1);
    await click("prepare");
    await p.waitForSelector(".inStory");
    await click("brief", 0);
    await p.waitForSelector("#situation:visible");
    await p.waitForTimeout(850);
    await photo(stage + "-map");
    await click("brief", 2);
    assert.equal(
      await p.locator(".deployRoster button").count(),
      stage * 2 - 2,
    );
    if (stage === 10) {
      for (const i of [0, 1]) {
        await click("piece", i);
        await click("ferry");
      }
      await click("piece", 2);
      assert.match(await p.innerText(".landing"), /2\/2/);
      assert.ok(await p.isDisabled("[data-do=ferry]"));
      await photo("10-ferry");
    }
    await click("start");
    await click("pause");
    for (const i of [0, 1, 2]) {
      await click("division", i);
      await click("northOrder", i);
    }
    await photo(stage + "-field");
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [320, 568],
    ]) {
      await size(w, h);
      await p.waitForTimeout(250);
      await photo(stage + "-" + w);
      const rect = await p.locator(".northGuide").boundingBox();
      assert.ok(
        rect.x >= 0 &&
          rect.y >= 0 &&
          rect.x + rect.width <= w + 1 &&
          rect.y + rect.height <= h + 1,
      );
    }
    await size(1366, 820);
    await p.reload();
    await p.waitForSelector(".northGuide");
    assert.ok(await p.locator("#planning").isVisible());
    await click("division", 2);
    await click("northOrder", 0);
    if (stage === 10) {
      // Same chapter record, different stage 10 finishes: normal (A) and major (B).
      const initial = sortie(10, 0);
      const planned = initial.team(0).map(initial.world.cell);
      await click("menu");
      for (const [route, seed, grade, seconds] of [
        ["A", 1, "勝利", 264],
        ["B", 2, "大勝", 262],
      ]) {
        const game = sortie(10, seconds, seed);
        const data = encodeBattle(game, planned, {
          x: 1752,
          z: 1000,
          span: 490,
          angle: 0,
          selected: [],
          groups: [[], [], []],
          range: "attack",
          elevation: false,
          mapHidden: false,
        });

        await p.waitForSelector(".stage.selected");
        await p.evaluate(
          ({ data, key }) =>
            new Promise((resolve, reject) => {
              localStorage.setItem(key, data);
              const db = indexedDB.open("ridgeline");
              db.onsuccess = () => {
                const tx = db.result.transaction("data", "readwrite");
                tx.objectStore("data").put(
                  {
                    campaignStars: [0, 0, 0, 0, 0, 0, 2, 3, 3],
                  },
                  "profile",
                );
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
              };
            }),
          { data, key: battleKey },
        );
        await p.reload();
        await p.waitForSelector(".northGuide");
        await click("resume");
        await p.waitForSelector(".frontOrder");
        assert.ok((await p.innerText(".verdict")).startsWith(grade));
        assert.match(await p.innerText(".campaignReport"), /三日で降伏/);
        assert.match(await p.innerText(".debrief ul"), /大勝条件.*65%/);
        assert.ok((await p.innerText(".frontOrder p")).startsWith(route));
        assert.match(
          await p.innerText(".epilogue p:last-child"),
          grade === "大勝" ? /街道を抜けて/ : /南へ退く/,
        );
        assert.match(
          await p.innerText(".frontOrder p"),
          route === "B" ? /北へ進め/ : /ノルン峠で敵を止めろ/,
        );
        assert.equal(await p.locator("[data-do=next]").count(), 1);
        await p.locator(".frontOrder").scrollIntoViewIfNeeded();
        await photo("10-result-" + route);
        await click("menu");
        await p.waitForSelector(".menu footer .route");
        assert.ok((await p.innerText(".menu footer .route")).includes(route));
      }
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
