import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, panel, SANS, SERIF, settled, test, threadRow } from "./fixtures.ts";

const WIDTH = 402;
const toggle = (page: Page) => page.locator("[data-sidebar=trigger]").first();
const rows = (page: Page) => page.locator(".cl-nav > .cl-nav-row");
const recents = (page: Page) => page.locator("[data-root-compose-mobile-recents]");
const more = (page: Page) => page.locator(".cl-nav-more");

async function openSidebar(page: Page) {
  await toggle(page).tap();
  await expect(rows(page).first()).toBeInViewport();
  await settled(page);
}

test.describe("the home screen", () => {
  test("has the greeting over the threads, never on top of them", async ({ page, app }) => {
    // The complaint: “What’s up next” lay over the whole interface.
    await app.home();
    const line = page.locator(".cl-greeting h1");
    await expect(line).toHaveText("What’s up next?");
    expect(await css(line, "font-size")).toBe("32px");
    expect(await css(line, "font-family")).toMatch(SERIF);
    const at = await box(line);
    expect(at.bottom).toBeLessThanOrEqual((await box(recents(page))).y);
    expect(at.x).toBeGreaterThanOrEqual(24);
    expect(at.right).toBeLessThanOrEqual(WIDTH - 24);
    const over = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".cl-greeting") !== null, [at.centerX, at.centerY]);
    expect(over).toBe(true);
  });

  test("the greeting cannot be selected with a long press", async ({ page, app }) => {
    await app.home();
    const line = page.locator(".cl-greeting h1");
    expect(await line.evaluate((element) => { const style = getComputedStyle(element); return style.userSelect || style.getPropertyValue("-webkit-user-select"); })).toBe("none");
  });

  test("a line drawn at random is here too, and says the name when it is known", async ({ page, app, world }) => {
    await world.set({ greeting: "", name: "Sam" });
    await page.addInitScript(() => sessionStorage.setItem("claude-look:greeting", "Think big, {name}."));
    await app.home();
    await expect(page.locator(".cl-greeting h1")).toHaveText("Think big, Sam.");
  });

  test("a long greeting wraps inside of its room", async ({ page, app, world }) => {
    await world.set({ greeting: "Good evening and welcome back to the place where work gets done" });
    await app.home();
    const line = await box(page.locator(".cl-greeting h1"));
    expect(line.right).toBeLessThanOrEqual(WIDTH - 24);
    expect(line.bottom).toBeLessThanOrEqual((await box(recents(page))).y);
  });

  test("lists the recent threads as plain rows", async ({ page, app }) => {
    await app.home();
    const row = recents(page).locator("li").first();
    await expect(row).toBeVisible();
    expect(await css(row.locator("> *").first(), "border-top-width")).toBe("0px");
    expect(await css(recents(page).locator("h2"), "font-size")).toBe("14px");
    expect(await css(recents(page).locator("h2"), "font-family")).toMatch(SANS);
    expect(await css(row.locator(".bb-thread-title"), "font-weight")).toBe("380");
    expect(await css(row.locator("[data-provider-logo]"), "color")).toBe(await paint(page, "var(--subtle-foreground)"));
  });

  test("has the project and the limits below the box, nothing else", async ({ page, app }) => {
    await app.home();
    await expect(page.locator(".cl-rings .cl-ring")).toHaveCount(2);
    await expect(page.locator("[data-new-thread-footer] button[data-promptbox-project-control]")).toBeVisible();
    await expect(page.locator('[data-new-thread-footer] button[aria-label="Permission mode"]')).toBeHidden();
    const shell = await box(page.locator("form[data-promptbox]"));
    const rings = await box(page.locator(".cl-rings > button"));
    expect(rings.y).toBeGreaterThanOrEqual(shell.bottom);
    expect(rings.right).toBeLessThanOrEqual(shell.right);
    expect(rings.height).toBe(36);
  });

  test("nothing sticks out to the side", async ({ page, app }) => {
    await app.home();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(WIDTH);
  });
});

test.describe("the sidebar", () => {
  test("has rows for a finger, in the same font", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    expect(await names(rows(page).locator(".cl-nav-label"))).toEqual(["New thread", "Settings", "Plugins", "Skills", "Automations", "More"]);
    for (const row of await rows(page).all()) {
      expect((await box(row)).height).toBe(44);
      expect(await css(row, "font-size")).toBe("16px");
      expect(await css(row, "font-family")).toMatch(SANS);
      expect((await box(row.locator("svg"))).width).toBe(20);
    }
  });

  test("its rows keep clear of the right edge, like the threads", async ({ page, app }) => {
    test.fail(true, "Known defect: the rows at the top run right to the edge, the threads end 8px before it");
    await app.home();
    await openSidebar(page);
    expect((await box(rows(page))).right).toBeCloseTo((await box(threadRow(page, "Migrate every suite"))).right, 0);
  });

  test("names of sections have the font of the look", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    const title = panel(page).locator("[data-sidebar=group-label]").first();
    expect(await css(title, "font-size")).toBe("14px");
    expect(await css(title, "font-weight")).toBe("500");
    expect(await css(title, "font-family")).toMatch(SANS);
  });

  test("the rows scroll away with the threads", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    const before = (await box(rows(page))).y;
    await page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]").evaluate((element) => element.scrollTo(0, 150));
    expect((await box(rows(page))).y).toBe(before - 150);
  });

  test("the tree has its branches here too", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    const item = panel(page).locator("[data-sidebar-windowed-item]", { has: page.locator(".group\\/thread-row", { hasText: "Release the backend" }) }).last();
    const curve = await item.evaluate((element) => { const { content, borderBottomLeftRadius, borderLeftWidth } = getComputedStyle(element, "::before"); return { content, borderBottomLeftRadius, borderLeftWidth }; });
    expect(curve).toMatchObject({ content: '""', borderBottomLeftRadius: "8px" });
    expect(parseFloat(curve.borderLeftWidth)).toBeCloseTo(1.5, 0);
  });
});

test.describe("More", () => {
  test("is a sheet from the bottom, with a handle and a dark ground", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    await rows(page).last().tap();
    await expect(more(page)).toBeVisible();
    await settled(page);
    const at = await box(more(page));
    expect([at.x, at.width, at.bottom]).toEqual([0, WIDTH, 780]);
    expect(await css(more(page), "border-top-left-radius")).toBe("26px");
    expect(await more(page).evaluate((element) => getComputedStyle(element, "::backdrop").backgroundColor)).toBe("rgba(0, 0, 0, 0.32)");
    expect(await more(page).evaluate((element) => getComputedStyle(element, "::before").width)).toBe("36px");
    for (const row of await more(page).locator(".cl-nav-row").all()) expect((await box(row)).height).toBe(44);
  });

  test("a press beside it only closes it", async ({ page, app }) => {
    test.fail(true, "Known defect: in Safari the dark ground does not take the press, and it reaches the row below");
    await app.home();
    await openSidebar(page);
    const url = page.url();
    await rows(page).last().tap();
    await settled(page);
    const target = await box(rows(page).nth(1));
    await page.touchscreen.tap(target.centerX, target.centerY);
    await expect(more(page)).toBeHidden();
    expect(page.url(), "the row below was not pressed").toBe(url);
  });

  test("Customize works with a finger", async ({ page, app, world }) => {
    await app.home();
    await openSidebar(page);
    await rows(page).last().tap();
    await more(page).getByRole("button", { name: "Customize" }).tap();
    const settings = page.locator(".cl-edit").getByRole("switch", { name: "Settings" });
    expect((await box(settings)).height).toBe(46);
    await settings.tap();
    await expect(settings).not.toBeChecked();
    await expect(rows(page).filter({ hasText: "Settings" })).toHaveCount(0);
    expect(await css(page.locator(".cl-grip"), "touch-action")).toBe("none");
    world.rpc("claude-look", "setNavigationLayout", { order: [], hidden: [] });
  });
});

test.describe("the filters of the folders plugin", () => {
  test.beforeEach(async ({ world }) => {
    test.skip(!world.plugins.folders, "the plugin project-section-folder is not on this machine");
    await world.use("project-section-folder");
  });

  test("stay at the top while the list scrolls, and nothing white covers a thread", async ({ page, app }) => {
    // The complaints: they hung in the wrong place, and under Recent a white area lay over the first thread.
    await app.home();
    await openSidebar(page);
    const bar = page.locator(".cl-filters");
    await expect(bar.getByRole("button")).toHaveCount(5);
    await bar.getByRole("button", { name: "Recent" }).tap();
    const heading = page.locator(".project-section-filters__results h3").first();
    await expect(heading).toBeVisible();
    const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
    await list.evaluate((element) => element.scrollTo(0, 0));
    const first = page.locator(".project-section-filters__row").first();
    expect((await box(heading)).y).toBeGreaterThanOrEqual((await box(bar)).bottom - 1);
    expect((await box(first)).y).toBeGreaterThanOrEqual((await box(heading)).bottom - 1);
    const seen = await first.evaluate((row) => { const { left, top, height } = row.getBoundingClientRect(); return [4, height / 2, height - 4].every((dy) => document.elementFromPoint(left + 60, top + dy)?.closest(".project-section-filters__row") === row); });
    expect(seen).toBe(true);
    const top = (await box(list)).y;
    await list.evaluate((element) => element.scrollTo(0, 600));
    expect((await box(bar)).y).toBeCloseTo(top, 0);
    expect((await box(bar)).height).toBe(48);
  });

  test("have the font of the sections, a size for a finger", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    const button = page.locator(".cl-filters button").first();
    expect((await box(button)).height).toBe(34);
    expect(await css(button, "font-size")).toBe("14px");
    expect(await css(button, "font-weight")).toBe("500");
    expect(await css(button, "font-family")).toMatch(SANS);
  });
});

test.describe("the search", () => {
  test("is a sheet of the same look, with tabs and large rows", async ({ page, app }) => {
    await app.home();
    await openSidebar(page);
    await rows(page).last().tap();
    await more(page).getByRole("button", { name: "Search threads" }).tap();
    const palette = page.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await settled(page);
    expect(await names(palette.locator(".cl-palette-tabs button"))).toEqual(["Threads", "Commands"]);
    expect(await css(palette.locator("input"), "font-size")).toBe("17px");
    expect(await css(palette.locator("input"), "font-family")).toMatch(SANS);
    const row = palette.locator("[role=group] > .flex").first();
    expect((await box(row)).height).toBeGreaterThanOrEqual(52);
    expect(await css(row, "font-size")).toBe("16px");
    await expect(palette.locator(".cl-palette-keys")).toBeHidden();
    await palette.locator(".cl-palette-tabs button", { hasText: "Commands" }).tap();
    await expect(palette.locator(".cl-palette-tabs button", { hasText: "Commands" })).toHaveAttribute("aria-pressed", "true");
  });
});

test("in the dark the home screen is dark all over", async ({ page, app }) => {
  await app.dark();
  await app.home();
  expect(await css(page.locator("body"), "background-color")).toBe("rgb(25, 25, 25)");
  expect(await css(page.locator(".cl-greeting h1"), "color")).toBe("rgb(240, 240, 240)");
});
