import type { Page } from "@playwright/test";
import { box, css, expect, test } from "./fixtures.ts";

/** Holds every running animation and transition at a share of its length and lets the page draw it. */
const holdAt = (page: Page, share: number) =>
  page.evaluate(async (share) => {
    for (const item of document.getAnimations()) {
      const { duration, delay = 0 } = item.effect!.getTiming();
      item.pause();
      item.currentTime = delay + Number(duration) * share;
    }
    await new Promise(requestAnimationFrame);
  }, share);

test("the folded sidebar comes in along one curve", async ({ page, app }) => {
  await app.thread("short");
  await page.locator("[data-sidebar=trigger]").first().click();
  await page.mouse.move(900, 500);
  await page.mouse.move(905, 505);
  const panel = page.locator("[data-sidebar=panel]");
  await expect.poll(async () => (await panel.boundingBox())!.x).toBe(-320);
  await page.mouse.move(2, 400);
  await page.waitForFunction(() => document.getAnimations().some((item) => (item as CSSTransition).transitionProperty === "translate"));
  const places: number[] = [];
  for (const share of [0, 0.25, 0.5, 0.75, 1]) {
    await holdAt(page, share);
    places.push(Math.round((await panel.boundingBox())!.x));
  }
  expect(places).toEqual([-320, -74, -17, -3, 0]);
});

test("a switch slides its knob in 120ms", async ({ page, app }) => {
  await app.thread("short");
  await page.locator(".cl-model-button").click();
  const fast = page.getByRole("menuitemcheckbox", { name: "Fast mode" });
  const knob = () => fast.locator("i").evaluate((lever) => parseFloat(getComputedStyle(lever, "::after").translate) || 0);
  expect(await knob()).toBe(0);
  await fast.click();
  await expect.poll(knob).toBe(12);
  const timing = await fast.locator("i").evaluate((lever) => [getComputedStyle(lever).transitionDuration, getComputedStyle(lever, "::after").transitionDuration, getComputedStyle(lever, "::after").transitionProperty]);
  expect(timing).toEqual(["0.12s", "0.12s", "translate"]);
});

test("rows give way in 120ms while one is dragged", async ({ page, app }) => {
  await app.home();
  await page.locator(".cl-nav > .cl-nav-row").last().click();
  await page.locator(".cl-nav-more").getByRole("button", { name: "Customize" }).click();
  const grip = await box(page.locator(".cl-grip").first());
  await page.mouse.move(grip.centerX, grip.centerY);
  await page.mouse.down();
  await page.mouse.move(grip.centerX, grip.centerY + 40, { steps: 4 });
  const [held, other] = [page.locator(".cl-edit > div").first(), page.locator(".cl-edit > div").nth(1)];
  expect(await css(other, "transition-duration")).toBe("0.12s");
  expect(await css(held, "transition-duration"), "the one in the hand follows without a delay").toBe("0s");
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("nothing on a quiet screen keeps moving", async ({ page, app }) => {
  for (const open of [() => app.home(), () => app.thread("rich")]) {
    await open();
    await page.waitForTimeout(700);
    const moving = await page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").map((item) => (item as CSSAnimation).animationName ?? (item as CSSTransition).transitionProperty));
    expect(moving).toEqual([]);
  }
});

test("menus of the plugin appear at once, without a transition", async ({ page, app }) => {
  await app.thread("short");
  await page.locator(".cl-model-button").click();
  const menu = page.locator(".cl-model-pop");
  await expect(menu).toBeVisible();
  expect(await css(menu, "transition-duration")).toBe("0s");
  expect(await css(menu, "animation-name")).toBe("none");
});
