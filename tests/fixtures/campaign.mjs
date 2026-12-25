// Seed only the disposable browser context, after the game creates its store.
export async function loadProgress(page, campaignStars, extra = {}) {
  await page.waitForSelector(".stage.selected");
  await page.evaluate(
    (profile) =>
      new Promise((resolve, reject) => {
        const q = indexedDB.open("ridgeline");
        q.onsuccess = () => {
          const tx = q.result.transaction("data", "readwrite");
          tx.objectStore("data").put(profile, "profile");
          tx.oncomplete = () => {
            q.result.close();
            resolve(true);
          };
          tx.onabort = () => reject(tx.error);
        };
        q.onerror = () => reject(q.error);
      }),
    { campaignStars, ...extra },
  );
  await page.reload();
  await page.waitForSelector(".stage.selected");
}

export async function openCampaign(page, cleared = 9) {
  await page.goto(new URL("../../dist/Frontbound.html", import.meta.url).href);
  await loadProgress(page, Array(cleared).fill(2));
}
