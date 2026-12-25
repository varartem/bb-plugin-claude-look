import type { Page } from "@playwright/test";
import { box, css, expect, paint, panel, SANS, SERIF, settled, test, threadRow } from "./fixtures.ts";

const greeting = (page: Page) => page.locator(".cl-greeting h1");
const form = (page: Page) => page.locator("form[data-promptbox]");

test.describe("the New thread screen", () => {
  test("greets in a serif, over a message box in the middle", async ({ page, app }) => {
    await app.home();
    await expect(greeting(page)).toHaveText("What’s up next?");
    expect(await css(greeting(page), "font-family")).toMatch(SERIF);
    expect(await css(greeting(page), "font-size")).toBe("34px");
    const shell = await box(form(page));
    expect(shell.width).toBe(656);
    expect(shell.centerX).toBe(320 + 1120 / 2);
    const line = await box(greeting(page));
    expect(line.centerX).toBeCloseTo(shell.centerX, 0);
    expect(line.bottom).toBeLessThan(shell.y);
    expect(shell.y / 900).toBeGreaterThan(0.35);
    expect(shell.y / 900).toBeLessThan(0.45);
  });

  test("one's own greeting is always the same", async ({ page, app, world }) => {
    await world.set({ greeting: "Good evening" });
    await app.home();
    await expect(greeting(page)).toHaveText("Good evening");
  });

  test("switched off it leaves the message box where it was", async ({ page, app, world }) => {
    await app.home();
    const before = await box(form(page));
    await world.set({ showGreeting: false });
    await app.home();
    await expect(greeting(page)).toHaveText("");
    expect(await box(form(page))).toEqual(before);
  });

  test("the message box does not move when the settings arrive late", async ({ page, app }) => {
    await page.route("**/plugins/claude-look/settings", async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.continue();
    });
    await app.home();
    const early = await box(form(page));
    await expect(greeting(page)).toHaveText("What’s up next?");
    expect(await box(form(page))).toEqual(early);
  });

  test("cannot be selected, neither with the mouse nor with ⌘A", async ({ page, app }) => {
    await app.home();
    const at = await box(greeting(page));
    const words = await greeting(page).evaluate((line) => { const range = document.createRange(); range.selectNodeContents(line); const { left, right } = range.getBoundingClientRect(); return { left, right }; });
    const selected = () => page.evaluate(() => getSelection()!.toString());
    await page.mouse.dblclick(at.centerX, at.centerY);
    expect(await selected()).toBe("");
    await page.mouse.move(words.left - 20, at.centerY);
    await page.mouse.down();
    await page.mouse.move(words.right + 20, at.centerY, { steps: 8 });
    await page.mouse.up();
    expect(await selected()).toBe("");
    await page.keyboard.press("Meta+a");
    expect(await selected()).not.toContain("What’s up next");
    expect(await css(greeting(page), "user-select")).toBe("none");
    expect(await css(greeting(page), "cursor"), "an arrow, not the bar of a text").toBe("default");
  });

  test("a long greeting is cut, not wrapped", async ({ page, app, world }) => {
    await world.set({ greeting: "Good evening and welcome back to the place where all of the work gets done" });
    await app.home();
    expect((await box(greeting(page))).height).toBe(44);
    expect((await box(greeting(page))).width).toBeLessThanOrEqual(656);
  });

  test("is not in a thread", async ({ page, app }) => {
    await app.thread("short");
    await expect(greeting(page)).toHaveCount(0);
  });

  test("starts a thread with Enter", async ({ page, app }) => {
    await app.home();
    await form(page).locator(".ProseMirror").fill("Say something");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/threads\//, { timeout: 8_000 });
    await expect(page.locator("[data-message-column=assistant]").first()).toContainText("Done.", { timeout: 8_000 });
  });
});

test.describe("the header of a thread", () => {
  test("has 18px icons in 28px buttons, stronger than those in the text", async ({ page, app }) => {
    // The complaint: Claude's were a little larger.
    await app.thread("short");
    const buttons = page.locator("header [data-thread-header-pane-actions] button");
    for (const button of await buttons.all()) {
      const at = await box(button);
      expect([at.width, at.height]).toEqual([28, 28]);
      const icon = await box(button.locator("svg"));
      expect([icon.width, icon.height]).toEqual([18, 18]);
      expect(await css(button, "color")).toBe(await paint(page, "var(--foreground)"));
      expect(await css(button, "border-radius")).toBe("8px");
    }
    const dots = page.locator('header button[aria-label="Thread actions"] svg');
    expect((await box(dots)).width).toBe(18);
  });
});

test.describe("menus of bb", () => {
  async function check(page: Page) {
    const menu = page.locator("[data-radix-popper-content-wrapper] [role=menu]").last();
    await expect(menu).toBeVisible();
    await settled(page);
    expect(await css(menu, "border-radius")).toBe("14px");
    expect(await css(menu, "padding-left")).toBe("6px");
    expect(await css(menu, "background-color")).toBe(await paint(page, "var(--popover)"));
    const items = menu.locator("[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]");
    expect(await items.count()).toBeGreaterThan(1);
    for (const item of (await items.all()).slice(0, 8)) {
      expect((await box(item)).height).toBe(28);
      expect(await css(item, "font-size")).toBe("14px");
      expect(await css(item, "font-weight")).toBe("380");
      expect(await css(item, "font-family")).toMatch(SANS);
      expect(await css(item, "border-radius")).toBe("8px");
    }
    return menu;
  }

  test("of a thread, from its header", async ({ page, app }) => {
    await app.thread("short");
    await page.locator('header button[aria-label="Thread actions"]').click();
    await check(page);
  });

  test("of a thread, by a right click in the sidebar", async ({ page, app }) => {
    await app.home();
    await threadRow(page, "Migrate every suite").click({ button: "right" });
    await check(page);
  });

  test("of a section", async ({ page, app }) => {
    await app.home();
    await panel(page).locator("[data-sidebar=group-label]", { hasText: "Work" }).hover();
    await page.locator('button[aria-label="Work section actions"]').click();
    await check(page);
  });

  test("open in 90ms and close without a tail", async ({ page, app }) => {
    await app.thread("short");
    await page.locator('header button[aria-label="Thread actions"]').click();
    const content = page.locator("[data-radix-popper-content-wrapper] > [data-state=open]");
    expect(await css(content, "animation-duration")).toBe("0.09s");
  });

  test("for selected text have the font of the rest", async ({ page, app }) => {
    // The complaint: “Add to chat” had another font and size.
    await app.thread("rich");
    await page.mouse.move(880, 500);
    const paragraph = page.locator("[data-message-column=assistant] [data-markdown-preview] > p").last();
    await expect(async () => {
      await page.mouse.wheel(0, -20_000);
      expect((await box(paragraph)).y).toBeGreaterThan(100);
    }).toPass();
    const at = await box(paragraph);
    await page.mouse.move(at.x + 2, at.y + 10);
    await page.mouse.down();
    await page.mouse.move(at.x + 200, at.y + 10, { steps: 6 });
    await page.mouse.up();
    const bar = page.getByRole("group", { name: "Selection actions" });
    await expect(bar).toBeVisible();
    await settled(page);
    expect(await css(bar, "border-radius")).toBe("12px");
    for (const button of await bar.locator("button").all()) {
      expect((await box(button)).height).toBe(28);
      expect(await css(button, "font-size")).toBe("14px");
      expect(await css(button, "font-weight")).toBe("380");
      expect(await css(button, "font-family")).toMatch(SANS);
    }
  });
});

test.describe("settings of the look", () => {
  test("coloured marks of the providers can be turned on, everywhere at once", async ({ page, app, world }) => {
    await app.thread("short");
    const mark = (title: string) => threadRow(page, title).locator("[data-provider-logo]");
    await expect(page.locator("html")).not.toHaveAttribute("data-cl-icon-colors");
    await world.set({ monochromeIcons: false });
    await expect(page.locator("html")).toHaveAttribute("data-cl-icon-colors", "");
    await expect(mark("Migrate every suite")).toHaveCSS("color", "rgb(217, 119, 87)");
    await expect(mark("Compare the two runners")).toHaveCSS("color", "rgb(47, 111, 237)");
    await world.set({ monochromeIcons: true });
    await expect(mark("Migrate every suite")).toHaveCSS("color", await paint(page, "var(--subtle-foreground)"));
  });

  test("the look follows the light and the dark of the system", async ({ page, app }) => {
    await app.home();
    expect(await css(page.locator("body"), "background-color")).toBe("rgb(255, 255, 255)");
    await app.dark();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await css(panel(page).locator("[data-sidebar=content]"), "background-color")).toBe("rgb(31, 31, 31)");
    expect(await css(greeting(page), "color")).toBe("rgb(240, 240, 240)");
  });

  test("without the theme bb is left as it was", async ({ page, app, world }) => {
    world.bb.cli("theme", "set", "default");
    try {
      await page.goto(`${world.bb.url}/`);
      await expect(form(page)).toBeVisible();
      await expect(page.locator(".cl-model")).toBeHidden();
      await expect(greeting(page)).toBeHidden();
      await expect(page.locator('button[aria-label^="Provider, model"]')).toBeVisible();
      await page.goto(`${world.bb.url}/threads/${world.threads.short}`);
      await expect(page.locator('button[aria-label^="Provider, model"]')).toBeVisible();
    } finally {
      world.bb.cli("theme", "set", "plugin:claude-look:claude");
    }
    void app;
  });

  test("switches are blue when on", async ({ page, app }) => {
    await app.home();
    await page.goto(new URL("/settings/plugins/claude-look", page.url()).href);
    const on = page.locator('[role=switch][data-state="checked"]').first();
    if (await on.isVisible().catch(() => false)) expect(await css(on, "background-color")).toBe(await paint(page, "var(--cl-blue)"));
  });
});

test.describe("every icon", () => {
  test("the screen has is drawn by the theme, one colour, 1.6 wide", async ({ page, app }) => {
    await app.thread("rich");
    const odd = await page.locator("svg[data-icon]").evaluateAll((list) =>
      list.filter((icon) => icon.getBoundingClientRect().width > 0 && icon.querySelector("path")).flatMap((icon) => {
        const path = icon.querySelector("path")!;
        const { strokeWidth, stroke, fill, d } = getComputedStyle(path) as CSSStyleDeclaration & { d: string };
        const rest = [...icon.children].slice(1).filter((child) => getComputedStyle(child).display !== "none").length;
        return strokeWidth === "1.6px" && fill === "none" && stroke === getComputedStyle(icon).color && rest === 0 && d.length > 8 ? [] : [`${icon.getAttribute("data-icon")} ${strokeWidth}`];
      }),
    );
    // Icons bb has and the theme does not redraw, and the bolder arrow and dots of the sections.
    expect([...new Set(odd)].sort()).toEqual(["Bug 1.5px", "ChevronRight 2.2px", "MoreHorizontal 2.2px", "Smartphone 1.5px"]);
  });
});
