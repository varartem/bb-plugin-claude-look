import { expect, test } from "./fixtures.ts";

test("a sheet comes up from below the screen and covers the way in one curve", async ({ page, app }) => {
  await app.home();
  await page.locator(".cl-model-button").tap();
  const sheet = page.locator(".cl-model-pop");
  await page.waitForFunction(() => document.getAnimations().some((item) => (item as CSSTransition).transitionProperty === "translate"));
  const places: number[] = [];
  for (const share of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate(async (share) => {
      for (const item of document.getAnimations()) {
        item.pause();
        item.currentTime = Number(item.effect!.getTiming().duration) * share;
      }
      await new Promise(requestAnimationFrame);
    }, share);
    places.push(await sheet.evaluate((element) => { const { top, height } = element.getBoundingClientRect(); return Math.round(((innerHeight - top) / height) * 100); }));
  }
  // The share of the sheet that is in sight.
  expect(places[0]).toBe(0);
  expect(places[4]).toBe(100);
  for (const [index, place] of places.entries()) if (index) expect(place).toBeGreaterThan(places[index - 1]);
  expect(places).toEqual([0, expect.any(Number), expect.any(Number), expect.any(Number), 100]);
  expect(places[1]).toBeGreaterThan(40);
});
