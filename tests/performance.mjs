import { openCampaign } from "./fixtures/campaign.mjs";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: process.env.SOFTWARE
    ? ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
    : ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.on("pageerror", console.error);
  console.log(
    await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      return gl?.getParameter(
        gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
      );
    }),
  );
  await openCampaign(page, 2);
  const click = (key) =>
    page
      .locator("[data-do=" + key + "]:visible")
      .first()
      .click();
  await click("settings");
  await page.selectOption("#quality", "1");
  await page.check("#meter");
  await click("close");
  await page.click('.stage[data-i="2"]');
  await click("prepare");
  await click("brief");
  await click("advance");
  await page.click('[data-do="plus"][data-i="1"]');
  await click("start");
  await page.waitForTimeout(4500);
  console.log("Static", await page.innerText("#perf"));
  await click("all");
  await page.mouse.click(467, 220, { button: "right" });
  await page.waitForTimeout(3300);
  console.log("Moving", await page.innerText("#perf"));
  await page.screenshot({ path: "/tmp/moving.jpg" });
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(1700);
  console.log("Pan", await page.innerText("#perf"));
  await page.keyboard.up("ArrowLeft");
  await page.waitForTimeout(650);
  await page.mouse.move(683, 384);
  const zoom = await page.evaluate(async () => {
    const canvas = document.querySelector("#scene canvas");
    const overlay = document.querySelector("#overlay");
    const times = [];
    let last = performance.now();
    for (let i = 0; i < 120; i++) {
      overlay.dispatchEvent(
        new WheelEvent("wheel", {
          clientX: innerWidth / 2,
          clientY: innerHeight / 2,
          deltaY: i % 20 < 10 ? 12 : -12,
          cancelable: true,
        }),
      );
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      times.push(now - last);
      last = now;
    }
    if (!canvas.style.transform) throw Error("Missing terrain zoom cache");
    return {
      fps: Math.round((1000 * times.length) / times.reduce((a, b) => a + b)),
      longestMs: Math.round(Math.max(...times)),
    };
  });
  console.log("Zoom", zoom);
  await page.waitForFunction(
    () => !document.querySelector("#scene canvas").style.transform,
  );
} finally {
  await browser.close();
}
