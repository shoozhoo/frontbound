// Render the actual Web Audio graph without a sound device or a running server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { chromium } from "playwright";

const source = stripTypeScriptTypes(
  await readFile(new URL("../src/battle-music.ts", import.meta.url), "utf8"),
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async (src) => {
    const { BattleMusic } = await import(
      "data:text/javascript;charset=utf-8," + encodeURIComponent(src)
    );
    const rate = 24000,
      length = 32;
    async function render(battle, cue = 6, controls = true) {
      const ctx = new OfflineAudioContext(2, rate * length, rate);
      const score = new BattleMusic(ctx, cue);
      score.setVolume(1, false);
      score.schedule();
      const ticks = [];
      for (let i = 1; i < length * 4; i++) {
        ticks.push(
          ctx.suspend(i / 4).then(() => {
            if (battle && (i === 20 || i === 36)) score.contact();
            if (controls && i === 100) score.setVolume(1, true);
            if (controls && i === 116) score.setVolume(0, false);
            score.schedule();
            return ctx.resume();
          }),
        );
      }
      const output = await ctx.startRendering();
      await Promise.all(ticks);
      return output;
    }
    const base = await render(false),
      mix = await render(true);
    const left = mix.getChannelData(0),
      right = mix.getChannelData(1),
      quiet = base.getChannelData(0);
    let peak = 0;
    for (const x of left) peak = Math.max(peak, Math.abs(x));
    function rms(start, end, ref) {
      let total = 0;
      for (let i = start * rate; i < end * rate; i++)
        total += (left[i] - (ref ? ref[i] : 0)) ** 2;
      return Math.sqrt(total / ((end - start) * rate));
    }
    const cues = [];
    for (const cue of [
      "menu",
      "ending",
      0,
      3,
      6,
      10,
      15,
      "defeat",
      "victory",
      "triumph",
    ]) {
      const track = await render(typeof cue === "number", cue, false);
      let max = 0;
      const data = track.getChannelData(0);
      for (const channel of [data, track.getChannelData(1)]) {
        for (const x of channel) max = Math.max(max, Math.abs(x));
      }
      const power = (a, b) =>
        Math.sqrt(
          data.subarray(a * rate, b * rate).reduce((sum, x) => sum + x * x, 0) /
            ((b - a) * rate),
        );
      cues.push({
        cue,
        peak: max,
        first: power(0, 4),
        middle: power(12, 15),
        tail: power(28, 32),
      });
    }
    return {
      cues,
      peak,
      stereo: rms(0, 5, right),
      opening: rms(1, 5),
      before: rms(0, 5, quiet),
      combat: rms(8, 15, quiet),
      after: rms(23, 25, quiet),
      pause: rms(27, 29),
      mute: rms(30, 32),
    };
  }, source);
  console.log(result);
  for (const { cue, peak, first, middle, tail } of result.cues) {
    assert.ok(peak < 1 && first > 0.01, String(cue));
    if (typeof cue === "number" || cue === "menu" || cue === "ending")
      assert.ok(tail > 0.01);
    else {
      assert.ok(tail < 1e-6);
      assert.equal(middle > 0.01, cue === "triumph");
    }
  }
  assert.ok(result.peak > 0.1 && result.peak < 1);
  assert.ok(result.stereo > 0.001 && result.opening > 0.01);
  assert.ok(result.before < 1e-5 && result.combat > 0.01);
  assert.ok(result.after < 0.1 * result.combat);
  assert.ok(result.pause < result.opening * 0.5 && result.mute < 1e-6);
} finally {
  await browser.close();
}
