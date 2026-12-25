import type { Locator, Page } from "@playwright/test";
import { box, css, expect, paint, panel, SANS, settled, test, threadRow } from "./fixtures.ts";

const label = (page: Page, name: string) => panel(page).locator("[data-sidebar=group-label]", { has: page.locator(`span[title="${name}"]`) });
const arrow = (page: Page, name: string) => label(page, name).locator("button[aria-expanded]:not([aria-haspopup])");
/** The box around a thread and the ones below it. */
const family = (page: Page, title: string) => panel(page).locator("[data-sidebar-windowed-item]", { has: page.locator(".group\\/thread-row", { hasText: title }) }).last();

test.describe("sections", () => {
  test("are named in the small grey font of the whole look", async ({ page, app }) => {
    await app.home();
    for (const name of ["Pinned", "Later", "Work", "Threads"]) {
      const title = label(page, name);
      expect((await box(title)).height).toBe(28);
      expect(await css(title, "font-size")).toBe("12px");
      expect(await css(title, "font-weight")).toBe("500");
      expect(await css(title, "font-family")).toMatch(SANS);
      expect(await css(title, "color")).toBe(await paint(page, "var(--muted-foreground)"));
    }
  });

  test("the shade under the arrow does not touch the name", async ({ page, app }) => {
    await app.home();
    for (const name of ["Pinned", "Later", "Work", "Threads"]) {
      const title = await box(label(page, name).locator(`span[title="${name}"]`));
      const shade = await box(arrow(page, name));
      expect([shade.width, shade.height]).toEqual([20, 20]);
      expect(shade.x - title.right, name).toBeGreaterThanOrEqual(3);
      expect(shade.x - title.right, name).toBeLessThan(4.5);
      expect(shade.centerY).toBeCloseTo(title.centerY, 0);
      const chevron = await box(arrow(page, name).locator("svg"));
      expect(chevron.centerX).toBeCloseTo(shade.centerX, 0);
    }
  });

  test("the arrow is always there, and bolder than the other icons", async ({ page, app }) => {
    await app.home();
    expect(await css(arrow(page, "Work"), "opacity")).toBe("1");
    expect(await css(arrow(page, "Work").locator("path"), "stroke-width")).toBe("2.2px");
  });

  test("the arrow folds the section and unfolds it", async ({ page, app }) => {
    await app.home();
    // bb lets the arrow take presses once the pointer is on the section.
    await label(page, "Work").hover();
    await arrow(page, "Work").click();
    await expect(threadRow(page, "Update the changelog")).toBeHidden();
    await expect(arrow(page, "Work")).toHaveAttribute("aria-expanded", "false");
    await arrow(page, "Work").click();
    await expect(threadRow(page, "Update the changelog")).toBeVisible();
  });

  test("a new thread in a section is a plus, not a bubble", async ({ page, app }) => {
    await app.home();
    await label(page, "Work").hover();
    const plus = page.locator('button[aria-label="New thread in Work section"]').locator("svg");
    await expect(plus).toBeVisible();
    expect(await css(plus, "mask-image")).toContain("M12 2.8v18.4M2.8 12h18.4");
    expect(await css(plus, "mask-size")).toBe("15px auto");
    expect(await css(plus.locator("> *"), "display")).toBe("none");
    await page.locator('button[aria-label="New thread in Work section"]').click();
    await expect(page.locator(".cl-greeting h1")).toBeVisible();
  });

  test("the bubble of other places is still a bubble", async ({ page, app }) => {
    await app.thread("short");
    const quote = page.locator('[data-message-column=assistant] button[aria-label="Add to chat"] svg');
    expect(await css(quote, "mask-image")).toBe("none");
  });
});

test.describe("rows of threads", () => {
  test("are 32px with 2px between them, nested ones as well", async ({ page, app }) => {
    await app.home();
    for (const title of ["Fix the flaky checkout test", "Release the backend", "Write the migration", "Check the migration", "Things to remember"]) {
      expect((await box(threadRow(page, title))).height, title).toBe(32);
      expect(await css(threadRow(page, title), "border-radius"), title).toBe("8px");
    }
    const tops = await Promise.all(["Split the release", "Release the frontend", "Release the backend", "Write the migration", "Check the migration", "How to run the checks"].map(async (title) => (await box(threadRow(page, title))).y));
    for (const [index, top] of tops.entries()) if (index) expect(top - tops[index - 1]).toBe(34);
  });

  test("the open one is marked, the one under the pointer is lighter", async ({ page, app }) => {
    await app.thread("short");
    await page.mouse.move(800, 400);
    // Not by its title: another test may have forked the thread.
    await expect(panel(page).locator(".bb-sidebar-selected-row")).toHaveCSS("background-color", await paint(page, "var(--cl-selected)"));
    await threadRow(page, "Migrate every suite").hover();
    expect(await css(threadRow(page, "Migrate every suite"), "background-color")).toBe(await paint(page, "var(--cl-hover)"));
  });

  test("marks of the providers are grey, darker on the open thread", async ({ page, app }) => {
    await app.thread("short");
    const mark = (title: string) => threadRow(page, title).locator("[data-provider-logo]");
    const quiet = await paint(page, "var(--subtle-foreground)");
    expect(await css(mark("Migrate every suite"), "color")).toBe(quiet);
    expect(await css(mark("Compare the two runners"), "color")).toBe(quiet);
    await expect(panel(page).locator(".bb-sidebar-selected-row [data-provider-logo]")).toHaveCSS("color", await paint(page, "var(--foreground)"));
  });

  test("an unread one has a dot", async ({ page, app }) => {
    await app.home();
    await expect(threadRow(page, "Things to remember").locator("[data-sidebar-thread-trailing]").getByLabel(/unread/i).or(threadRow(page, "Things to remember").locator("[data-sidebar-thread-trailing] svg, [data-sidebar-thread-trailing] .rounded-full")).first()).toBeVisible();
  });
});

test.describe("the tree of nested threads", () => {
  /** What ::before and ::after of a nested thread draw. */
  const branch = (item: Locator) =>
    item.evaluate((element) => {
      const read = (pseudo: string) => {
        const style = getComputedStyle(element, pseudo);
        return { shown: style.content !== "none", left: parseFloat(style.left), top: parseFloat(style.top), width: parseFloat(style.width), height: parseFloat(style.height), bottom: parseFloat(style.bottom), radius: style.borderBottomLeftRadius, side: style.borderLeftWidth, foot: style.borderBottomWidth, colour: style.borderLeftColor };
      };
      return { curve: read("::before"), stem: read("::after") };
    });

  test("every child hangs on a rounded branch from its parent's icon", async ({ page, app }) => {
    await app.home();
    const colour = await paint(page, "var(--cl-branch)");
    for (const [parent, child] of [["Split the release", "Release the frontend"], ["Split the release", "Release the backend"], ["Release the backend", "Write the migration"], ["Write the migration", "Check the migration"]]) {
      const item = family(page, child);
      const { curve } = await branch(item);
      const at = await box(item);
      const icon = await box(threadRow(page, parent).locator("[data-provider-logo]"));
      expect(curve, child).toMatchObject({ shown: true, top: -3, width: 11, height: 19, radius: "8px", side: "1.5px", foot: "1.5px", colour });
      expect(at.x + curve.left + 0.75, `${child} under the icon of ${parent}`).toBeCloseTo(icon.centerX, 0);
      // The curve ends in the middle of the row, short of the child's icon.
      const own = await box(threadRow(page, child).locator("[data-provider-logo]"));
      expect(at.y + curve.top + curve.height).toBeCloseTo(own.centerY, 0);
      expect(at.x + curve.left + curve.width).toBeLessThan(own.x);
    }
  });

  test("the stem runs past every child but the last", async ({ page, app }) => {
    await app.home();
    const first = await branch(family(page, "Release the frontend"));
    expect(first.stem).toMatchObject({ shown: true, bottom: 0, side: "1.5px" });
    for (const title of ["Release the backend", "Write the migration", "Check the migration"]) expect((await branch(family(page, title))).stem.shown, title).toBe(false);
  });

  test("threads without a parent have no branch, and bb's straight line is gone", async ({ page, app }) => {
    await app.home();
    expect((await branch(family(page, "Migrate every suite"))).curve.shown).toBe(false);
    for (const line of await panel(page).locator(".bg-border-hairline.w-px").all()) await expect(line).toBeHidden();
  });

  test("each level steps in by the same 24px", async ({ page, app }) => {
    await app.home();
    const x = await Promise.all(["Split the release", "Release the backend", "Write the migration", "Check the migration"].map(async (title) => (await box(threadRow(page, title).locator("[data-provider-logo]"))).x));
    expect(x.map((value, index) => (index ? Math.round(value - x[index - 1]) : 0))).toEqual([0, 24, 24, 24]);
  });

  test("only the top parent stays in view while its family scrolls", async ({ page, app }) => {
    await app.home();
    expect(await css(threadRow(page, "Split the release"), "position")).toBe("sticky");
    expect(await css(threadRow(page, "Release the backend"), "position")).toBe("relative");
    expect(await css(threadRow(page, "Write the migration"), "position")).toBe("relative");
  });

  test("in the dark the branches are light enough to be seen", async ({ page, app }) => {
    await app.dark();
    await app.home();
    expect((await branch(family(page, "Release the backend"))).curve.colour).toBe("rgb(85, 85, 85)");
  });
});

test.describe("a folded sidebar", () => {
  const toggle = (page: Page) => page.locator("[data-sidebar=trigger]").first();
  const x = async (page: Page) => (await panel(page).boundingBox())!.x;
  const fold = async (page: Page) => {
    await toggle(page).click();
    await page.mouse.move(900, 500);
    await page.mouse.move(905, 505);
    await expect.poll(() => x(page)).toBe(-320);
  };

  test("gives its room to the chat at once", async ({ page, app }) => {
    await app.thread("short");
    expect(await css(page.locator("[data-sidebar=gap]"), "transition-property")).toBe("none");
    await toggle(page).click();
    expect((await box(page.locator("main[data-sidebar=inset]"))).x).toBe(0);
  });

  test("slides over the chat from the left edge, and goes when the pointer leaves", async ({ page, app }) => {
    await app.thread("short");
    await fold(page);
    await page.mouse.move(2, 400);
    await expect.poll(() => x(page)).toBe(0);
    expect((await box(page.locator("main[data-sidebar=inset]"))).x, "the chat does not move").toBe(0);
    expect(await css(panel(page), "box-shadow")).not.toBe("none");
    await page.mouse.move(150, 300);
    await page.waitForTimeout(400);
    expect(await x(page), "it stays under the pointer").toBe(0);
    await page.mouse.move(900, 400);
    await expect.poll(() => x(page)).toBe(-320);
    await expect(panel(page)).toHaveCSS("visibility", "hidden");
  });

  test("does not come back while the pointer is still on the toggle that hid it", async ({ page, app }) => {
    await app.thread("short");
    await toggle(page).hover();
    await toggle(page).click();
    const shell = page.locator("[data-app-shell]");
    await expect(shell).toHaveAttribute("data-cl-hold", "");
    await page.waitForTimeout(500);
    expect(await x(page)).toBe(-320);
    await page.mouse.move(900, 400);
    await expect(shell).not.toHaveAttribute("data-cl-hold");
  });

  test("stays out while More and Customize are open, wherever the pointer goes", async ({ page, app }) => {
    // The complaint: on the way to Customize the sidebar slid away and took it along.
    await app.thread("short");
    await fold(page);
    await page.mouse.move(2, 400);
    await expect.poll(() => x(page)).toBe(0);
    await page.locator(".cl-nav > .cl-nav-row", { hasText: "More" }).click();
    const customize = page.locator(".cl-nav-more").getByRole("button", { name: "Customize" });
    await customize.hover();
    await page.waitForTimeout(600);
    expect(await x(page)).toBe(0);
    await customize.click();
    await expect(page.locator(".cl-edit")).toBeVisible();
    await page.mouse.move(1000, 700);
    await page.waitForTimeout(600);
    expect(await x(page), "even far away from it").toBe(0);
    await page.keyboard.press("Escape");
    await expect.poll(() => x(page)).toBe(-320);
  });

  test("stays out while a menu of a section is open", async ({ page, app }) => {
    await app.thread("short");
    await fold(page);
    await page.mouse.move(2, 400);
    await expect.poll(() => x(page)).toBe(0);
    await label(page, "Work").hover();
    await page.locator('button[aria-label="Work section actions"]').click();
    await page.getByRole("menuitem").first().hover();
    await page.waitForTimeout(500);
    expect(await x(page)).toBe(0);
  });

  test("moves only by a transform, for 160ms", async ({ page, app }) => {
    await app.thread("short");
    expect(await css(panel(page), "transition-property")).toBe("translate, visibility");
    expect(await css(panel(page), "transition-duration")).toBe("0.16s, 0s");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await css(panel(page), "transition-property")).toMatch(/none|all/);
    expect(await css(panel(page), "transition-duration")).toBe("0s");
  });

  test("unfolds again with the toggle", async ({ page, app }) => {
    await app.thread("short");
    await fold(page);
    await toggle(page).click();
    await expect.poll(() => x(page)).toBe(0);
    expect((await box(page.locator("main[data-sidebar=inset]"))).x).toBe(320);
  });
});

test("one hairline separates the sidebar, from top to bottom", async ({ page, app }) => {
  await app.home();
  await settled(page);
  const line = await page.locator("[data-app-shell] > [data-state=expanded] > [data-sidebar=gap]").evaluate((gap) => {
    const style = getComputedStyle(gap, "::after");
    return { width: style.width, top: style.top, bottom: style.bottom, right: style.right, colour: style.backgroundColor };
  });
  expect(line).toEqual({ width: "1px", top: "0px", bottom: "0px", right: "0px", colour: await paint(page, "var(--cl-line)") });
  expect(await css(panel(page), "border-right-width")).toBe("0px");
});
