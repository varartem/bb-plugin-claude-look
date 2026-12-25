import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, test, threadRow } from "./fixtures.ts";

/** The thread filters of the folders plugin (project-section-folder), drawn inside of the list. */
const bar = (page: Page) => page.locator(".cl-filters");
const filter = (page: Page, name: string) => bar(page).getByRole("button", { name: new RegExp(`^${name}`) });
const list = (page: Page) => page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");

test.beforeEach(async ({ world }) => {
  test.skip(!world.plugins.folders, "the plugin project-section-folder is not on this machine");
  await world.use("project-section-folder");
});

test("are there once, in the list, and work", async ({ page, app }) => {
  await app.home();
  await expect(bar(page).getByRole("button")).toHaveCount(5);
  expect((await names(bar(page).getByRole("button"))).map((name) => name.replace(/\d+$/, "").trim())).toEqual(["All", "Recent", "Active", "Input", "Unread"]);
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".project-section-filters__controls")).toBeHidden();
  await filter(page, "Unread").click();
  await expect(filter(page, "Unread")).toHaveAttribute("aria-pressed", "true");
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".project-section-filters__results")).toContainText("Things to remember");
  await filter(page, "All").click();
  await expect(threadRow(page, "Migrate every suite")).toBeVisible();
});

test("have the font of the sections", async ({ page, app }) => {
  await app.home();
  const title = page.locator("[data-sidebar=panel] [data-sidebar=group-label]");
  for (const name of ["font-size", "font-weight", "font-family", "color"]) expect(await css(filter(page, "Recent"), name), name).toBe(await css(title, name));
  expect(await css(filter(page, "Recent"), "font-family")).toMatch(SANS);
  expect(await css(filter(page, "All"), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
  expect((await box(filter(page, "All"))).height).toBe(28);
});

test("counts are those of the plugin, a size smaller", async ({ page, app }) => {
  await app.home();
  const count = filter(page, "Unread").locator("span");
  await expect(count).toHaveText(/^[1-9]/);
  // Other tests may have left more unread threads than the one of the stand.
  await expect.poll(async () => (await count.innerText()) === (await page.locator('.project-section-filters__controls [data-thread-filter="unread"] span').textContent())).toBe(true);
  expect(await css(count, "font-size")).toBe("11px");
});

test("scroll up with the rows and then stay at the top, over the threads", async ({ page, app }) => {
  await app.home();
  const top = (await box(list(page))).y;
  expect((await box(bar(page))).y).toBeGreaterThan(top + 100);
  await list(page).evaluate((element) => element.scrollTo(0, 400));
  expect((await box(bar(page))).y).toBe(top);
  expect((await box(bar(page))).height).toBe(40);
  expect(await css(bar(page), "background-color")).toBe(await paint(page, "var(--sidebar)"));
  const above = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".cl-filters"), [60, top + 20]);
  expect(above, "nothing lies over them").toBe(true);
});

test("the names of sections stop below them", async ({ page, app }) => {
  await app.home();
  await list(page).evaluate((element) => element.scrollTo(0, 500));
  await page.waitForTimeout(200);
  const edge = (await box(bar(page))).bottom;
  const title = page.locator("[data-sidebar=group-label]", { hasText: "Threads" });
  expect((await box(title)).y).toBeGreaterThanOrEqual(edge - 1);
});

test("a filtered list starts below them too", async ({ page, app }) => {
  await app.home();
  await filter(page, "Recent").click();
  const heading = page.locator(".project-section-filters__results h3").first();
  await expect(heading).toBeVisible();
  expect((await box(heading)).y).toBeGreaterThanOrEqual((await box(bar(page))).bottom - 1);
  expect(await css(heading, "font-size")).toBe("12px");
  expect(await css(heading, "font-weight")).toBe("500");
});

test("nothing is left of them without the plugin", async ({ page, app, world }) => {
  await world.bb.sdk.plugins.disable({ pluginId: "project-section-folder" });
  await app.home();
  await expect(bar(page)).toBeHidden();
});
