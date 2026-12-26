import type { Page } from "@playwright/test";
import { asDesktopApp, box, css, expect, paint, panel, settled, test } from "./fixtures.ts";

/** The desktop app of bb: its own title bar, and the grey frame the look takes away. */
const bar = (page: Page) => page.getByTestId("app-window-title-bar");
const shell = (page: Page) => page.locator("[data-app-shell]");
const card = (page: Page) => page.locator("main[data-sidebar=inset]");

test.beforeEach(async ({ page }) => asDesktopApp(page));

test("has no frame: the chat fills the window up to its edges", async ({ page, app }) => {
  await app.thread("short");
  await expect(shell(page)).toHaveAttribute("data-framed", "");
  const at = await box(card(page));
  expect([at.x, at.y, at.right, at.bottom]).toEqual([320, 0, 1440, 900]);
  expect(await css(card(page), "padding")).toBe("0px");
  expect(await css(card(page), "clip-path")).toBe("none");
  expect(await css(card(page), "mask-image")).toBe("none");
  expect(await card(page).evaluate((element) => [getComputedStyle(element, "::before").display, getComputedStyle(element, "::after").display])).toEqual(["none", "none"]);
  await expect(page.locator('[data-sidebar="inset-edge"]')).toBeHidden();
  expect(await css(shell(page), "background-color")).toBe(await paint(page, "var(--sidebar)"));
});

test("the title bar has the toggle first, then back and forward, an 18px icon and two of 16px", async ({ page, app }) => {
  await app.thread("short");
  const buttons = await bar(page).locator("button").evaluateAll((list) => list.map((button) => ({ x: button.getBoundingClientRect().x, name: button.ariaLabel!.split(" (")[0] })).sort((a, b) => a.x - b.x));
  expect(buttons.map(({ name }) => name)).toEqual(["Toggle sidebar", "Go back", "Go forward"]);
  expect(buttons[0].x, "clear of the traffic lights").toBeGreaterThan(70);
  for (const button of await bar(page).locator("button").all()) {
    const icon = await box(button.locator("svg"));
    const size = /^Toggle/.test((await button.getAttribute("aria-label"))!) ? 18 : 16;
    expect([icon.width, icon.height]).toEqual([size, size]);
    expect((await box(button)).height).toBe(28);
    expect((await box(button)).centerY).toBe(19);
    expect(await css(button, "border-radius")).toBe("8px");
  }
  expect(await css(bar(page).locator("[data-sidebar=trigger]"), "color")).toBe(await paint(page, "var(--foreground)"));
});

test("one line runs from the title bar to the bottom", async ({ page, app }) => {
  await app.thread("short");
  const line = await page.locator("[data-sidebar=gap]").evaluate((gap) => { const { top, bottom, width } = getComputedStyle(gap, "::after"); return { top, bottom, width }; });
  expect(line).toEqual({ top: "-38px", bottom: "0px", width: "1px" });
});

test("text under the header is cut by a line, not a fade", async ({ page, app }) => {
  await app.thread("rich");
  const line = page.getByTestId("title-bar-scroll-fade").first();
  expect(await css(line, "height")).toBe("1px");
  expect(await css(line, "background-color")).toBe(await paint(page, "var(--cl-line)"));
  for (const child of await line.locator("> *").all()) await expect(child).toBeHidden();
});

test("the folded sidebar comes out under the pointer at the left edge", async ({ page, app }) => {
  await app.thread("short");
  await bar(page).locator("[data-sidebar=trigger]").click();
  await page.mouse.move(900, 500);
  await page.mouse.move(905, 505);
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(-320);
  await page.mouse.move(2, 400);
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(0);
  await settled(page);
  expect(await css(panel(page), "padding-top"), "its rows start below the title bar").toBe("38px");
  expect((await box(panel(page))).height).toBe(900);
});

test("resting on the toggle brings it out too", async ({ page, app }) => {
  await app.thread("short");
  const toggle = bar(page).locator("[data-sidebar=trigger]");
  await toggle.click();
  await page.mouse.move(900, 500);
  await page.mouse.move(905, 505);
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(-320);
  await toggle.hover();
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(0);
});

test("the first rest on the toggle is enough when the pointer was elsewhere while it folded", async ({ page, app }) => {
  // On a busy machine the news of the folding came after the pointer had left, and the next rest did nothing.
  await app.thread("short");
  await page.mouse.move(900, 500);
  await page.keyboard.press("Meta+\\");
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(-320);
  await expect(page.locator("[data-app-shell]")).not.toHaveAttribute("data-cl-hold");
  await bar(page).locator("[data-sidebar=trigger]").hover();
  await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(0);
});

test("the header of the chat makes room for the title bar when the sidebar is folded", async ({ page, app }) => {
  await app.thread("short");
  await bar(page).locator("[data-sidebar=trigger]").click();
  await page.mouse.move(900, 500);
  await page.waitForTimeout(400);
  const title = await box(page.locator("header .bb-thread-title"));
  expect(title.x).toBeGreaterThan((await box(bar(page).locator("button").last())).right - 1);
});
