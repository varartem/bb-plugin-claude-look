import type { Locator, Page } from "@playwright/test";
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

  test("has the message box of a thread: one line, and all the rest below it", async ({ page, app }) => {
    // The complaint: the empty box stayed three times as tall here.
    await app.home();
    const form = page.locator("form[data-promptbox]");
    const editor = form.locator(".ProseMirror");
    const height = async () => (await box(form)).height;
    expect(await height()).toBe(50);
    expect(await css(editor.locator("p").first(), "content", "::before")).toBe('"Ask anything"');
    const shell = await box(form);
    const [project, limits, model] = [await box(page.locator("button[data-promptbox-project-control]")), await box(page.locator(".cl-rings > button")), await box(page.locator(".cl-model-button"))];
    for (const part of [project, limits, model]) {
      expect(part.y).toBeGreaterThanOrEqual(shell.bottom);
      expect(part.centerY).toBeCloseTo(model.centerY, -1);
    }
    expect(limits.x).toBeGreaterThanOrEqual(project.right);
    expect(model.x).toBeGreaterThanOrEqual(limits.right - 1);
    expect(model.right).toBeLessThanOrEqual(WIDTH - 16);
    await editor.tap();
    await page.waitForTimeout(400);
    expect(await box(form)).toEqual(shell);
    await editor.pressSequentially("Add a retry to the payment client and write a test for it");
    await expect(form).toHaveAttribute("data-cl-multi", "");
    expect(await height()).toBeGreaterThan(80);
    await editor.fill("");
    await expect.poll(height).toBe(50);
    await page.evaluate(() => localStorage.clear());
  });

  test("lists the recent threads as plain rows", async ({ page, app }) => {
    await app.home();
    const row = recents(page).locator("li").first();
    await expect(row).toBeVisible();
    expect(await css(row.locator("> *").first(), "border-top-width")).toBe("0px");
    expect(await css(recents(page).locator("h2"), "font-size")).toBe("14px");
    expect(await css(recents(page).locator("h2"), "font-family")).toMatch(SANS);
    expect(await css(row.locator(".bb-thread-title"), "font-weight")).toBe("400");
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

test("Settings opens over the sidebar, which goes away", async ({ page, app }) => {
  await app.home();
  await openSidebar(page);
  await rows(page).filter({ hasText: "Settings" }).tap();
  await expect(page).toHaveURL(/settings/);
  await expect(page.locator("main[data-sidebar=inset]")).toHaveAttribute("data-sidebar-shelf", "closed");
});

test.describe("the filters", () => {
  test("stay at the top while the list scrolls, and nothing white covers a thread", async ({ page, app }) => {
    // The complaints: they hung in the wrong place, and under Recent a white area lay over the first thread.
    await app.home();
    await openSidebar(page);
    const bar = page.locator(".cl-filters");
    await expect(bar.getByRole("button")).toHaveCount(5);
    await bar.getByRole("button", { name: "Recent" }).tap();
    const heading = page.locator(".cl-results h3").first();
    await expect(heading).toBeVisible();
    const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
    await list.evaluate((element) => element.scrollTo(0, 0));
    const first = page.locator(".cl-thread").first();
    expect((await box(heading)).y).toBeGreaterThanOrEqual((await box(bar)).bottom - 1);
    expect((await box(first)).y).toBeGreaterThanOrEqual((await box(heading)).bottom - 1);
    const seen = await first.evaluate((row) => { const { left, top, height } = row.getBoundingClientRect(); return [4, height / 2, height - 4].every((dy) => document.elementFromPoint(left + 60, top + dy)?.closest(".cl-thread") === row); });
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

  test("have rows as large as those of the list, and one opens its thread", async ({ page, app, world }) => {
    await app.home();
    await openSidebar(page);
    const own = page.locator("[data-sidebar=panel] .group\\/thread-row").first();
    const look = async (row: typeof own) => ({ height: (await box(row)).height, width: (await box(row)).width, x: (await box(row.locator(".bb-thread-title"))).x, font: await css(row.locator(".bb-thread-title"), "font-size") });
    const before = await look(own);
    await page.locator(".cl-filters").getByRole("button", { name: "Recent" }).tap();
    const row = page.locator(".cl-thread", { hasText: "Say it is done" });
    expect(await look(row)).toEqual(before);
    await row.tap();
    await expect(page).toHaveURL(new RegExp(world.threads.short));
    // The sidebar slides away, as after a tap in bb's own list.
    await expect(page.locator("main[data-sidebar=inset]")).toHaveAttribute("data-sidebar-shelf", "closed");
    await expect(page.locator("[data-timeline-row-id]").first()).toBeInViewport();
  });
});

test.describe("folders", () => {
  const head = (page: Page, name: string) => page.locator(".cl-folder-name", { hasText: name });
  const sheet = (page: Page) => page.locator(".cl-nav-more:popover-open");

  test.beforeEach(async ({ page, app, world }) => {
    world.folders();
    await app.home();
    await openSidebar(page);
  });

  test("are told by a bold name, in rows for a finger", async ({ page }) => {
    await expect(head(page, "Job")).toBeVisible();
    expect((await box(head(page, "Job"))).height).toBe(44);
    expect([await css(head(page, "Job"), "font-size"), await css(head(page, "Job"), "font-weight")]).toEqual(["16px", "600"]);
    const line = (row: Locator) => css(row.locator('[data-icon="ChevronRight"] path'), "stroke-width");
    expect(await line(head(page, "Job"))).toBe(await line(page.locator("[data-sidebar=group-label]", { hasText: "Work" })));
    // Nothing hovers on a phone: the button of the menu is always there, beside the number.
    const more = page.getByRole("button", { name: "Job folder actions" });
    expect(await css(more, "opacity")).toBe("1");
    expect((await box(more)).height).toBe(44);
    expect((await box(more)).x).toBeGreaterThanOrEqual((await box(head(page, "Job").locator(".cl-folder-title"))).right);
    expect((await box(more)).centerX).toBeCloseTo((await box(panel(page).locator("[data-sidebar=group-label]", { hasText: "Work" }).locator("[aria-label=\"Work section actions\"]"))).centerX, 0);
    await expect(page.locator(".cl-folder p")).toHaveText("Choose its sections in the menu.");
    const count = await box(head(page, "Job").locator(".cl-folder-count"));
    expect(count.right <= (await box(more)).x || count.x >= (await box(more)).right).toBe(true);
    await head(page, "Job").tap();
    await expect(page.locator("[data-sidebar=group-label]", { hasText: "Work" })).toBeHidden();
    for (const part of await page.locator("[data-cl-in]").all()) expect(await css(part, "opacity", "::after")).toBe("0");
  });

  test("nothing in the sidebar can be scrolled sideways", async ({ page }) => {
    const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
    expect(await list.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  });

  test("choose their sections in a sheet, without dragging", async ({ page }) => {
    await page.getByRole("button", { name: "Ideas folder actions" }).tap();
    await expect(sheet(page)).toBeVisible();
    await settled(page);
    expect((await box(sheet(page))).width).toBe(402);
    expect((await box(sheet(page).getByRole("button", { name: "Rename" }))).height).toBeGreaterThanOrEqual(44);
    await sheet(page).getByRole("button", { name: "Choose sections" }).tap();
    await sheet(page).getByRole("switch", { name: "Work" }).tap();
    await sheet(page).getByRole("button", { name: "Done" }).tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(head(page, "Ideas").locator(".cl-folder-count")).toHaveText("1");
  });

  test("are named in a field that does not make iOS zoom in", async ({ page }) => {
    await page.getByRole("button", { name: "Ideas folder actions" }).tap();
    await sheet(page).getByRole("button", { name: "Rename" }).tap();
    const field = page.getByRole("textbox", { name: "Folder name" });
    await expect(field).toBeVisible();
    expect(await css(field, "font-size")).toBe("16px");
    expect((await box(field)).height).toBe(44);
    await field.fill("Plans");
    await field.press("Enter");
    await expect(head(page, "Plans")).toBeVisible();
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

test("the buttons of the bottom bar are under More, and lead away from the sidebar", async ({ page, app }) => {
  await app.home();
  await openSidebar(page);
  await expect(page.locator("[data-sidebar=footer]")).toBeHidden();
  await rows(page).filter({ hasText: "More" }).tap();
  await expect(more(page).getByRole("button", { name: "Report a bug" })).toBeVisible();
  await more(page).getByRole("button", { name: "Mobile apps" }).tap();
  await expect(page).toHaveURL(/mobile/);
  await expect(rows(page).first()).not.toBeInViewport();
});
