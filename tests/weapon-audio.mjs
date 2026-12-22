// Run after npm run build. Observe the real Web Audio sources in the offline build.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { Game } from "../src/game.ts";
import { campaign } from "../src/world.ts";
import { battleKey, encodeBattle } from "../src/autosave.ts";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.tones = [];
    window.shots = [];
    window.scoreNotes = 0;
    const tone = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.type === "custom") window.scoreNotes++;
      else if (this.type !== "sine") window.tones.push(this.frequency.value);
      return tone.apply(this, args);
    };
    const play = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const samples = this.buffer.getChannelData(0);
      if (samples.some((v) => Math.abs(v) > 0.01))
        window.shots.push(this.buffer.duration);
      return play.apply(this, args);
    };
  });
  await page.goto(new URL("../dist/Ridgeline.html", import.meta.url).href);
  const click = (action) =>
    page
      .locator('[data-do="' + action + '"]:visible')
      .first()
      .click();
  await click("settings");
  await click("close");
  await click("prepare");
  await click("nextLine");
  await click("nextLine");
  await click("brief");
  await page.waitForSelector("#situation:visible");
  assert.deepEqual(await page.evaluate(() => [window.tones, window.shots]), [
    [],
    [],
  ]);

  assert.equal(await page.evaluate(() => window.scoreNotes), 0);

  // In 15A the first shot from a stationary force is a mortar round.
  const stage = campaign[14],
    g = new Game(stage, stage.preset);
  const cells = g.team(0).map(g.world.cell);
  for (let i = 0; i < 170; i++) g.tick(1 / 60);
  const save = encodeBattle(g, cells, {
    x: 768,
    z: 680,
    span: 1200,
    angle: 0,
    selected: [],
    groups: [[], [], []],
    range: "attack",
    elevation: false,
    mapHidden: false,
  });
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [battleKey, save],
  );
  await page.reload();
  await click("resume");
  await page.waitForFunction(() =>
    window.shots.some((n) => Math.abs(n - 0.53) < 0.001),
  );
  await page.waitForFunction(() =>
    window.shots.some((n) => Math.abs(n - 0.19) < 0.001),
  );
  // The battle score must also start on a restored, initially paused game.
  await page.waitForFunction(
    () =>
      window.scoreNotes > 0 &&
      window.shots.some((n) => Math.abs(n - 0.85) < 0.001),
  );
  await click("pause");
  await click("menu");
  await page.waitForSelector(".stage.selected");
  const count = await page.evaluate(() => window.scoreNotes);
  await page.waitForTimeout(1300);
  assert.equal(await page.evaluate(() => window.scoreNotes), count);
  assert.deepEqual(errors, []);
  console.log(
    "Silent menu, briefing and radio buttons; mortar fire and impact played.",
  );
} finally {
  await browser.close();
}
