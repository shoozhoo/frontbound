// These screenshots need a repeatable contact or destruction at an exact tick.
// Capture a low roll only for this battle. The main campaign test uses live rolls.
export async function startFixedBattle(page) {
  await page.locator('[data-do="start"]').evaluate((button) => {
    const original = Math.random;
    try {
      Math.random = () => original() * 0.25;
      button.click();
    } finally {
      Math.random = original;
    }
  });
}
