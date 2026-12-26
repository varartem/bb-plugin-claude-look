import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, settled, test } from "./fixtures.ts";

const WIDTH = 402;
const HEIGHT = 780;
const editor = (page: Page) => page.locator("form[data-promptbox] .ProseMirror");
const shellOf = (page: Page) => page.locator("form[data-promptbox]");
const button = (page: Page) => page.locator(".cl-model-button");
const sheet = (page: Page) => page.locator(".cl-model-pop");
const rings = (page: Page) => page.locator(".cl-rings > button");
const card = (page: Page) => page.locator(".cl-limits-card");
const meter = (page: Page) => page.locator('button[aria-label^="Context window"]');

/** A thread, with the message box open as after a tap into it. */
async function write(page: Page, app: { thread: (name: "short") => Promise<void> }) {
  await app.thread("short");
  await editor(page).tap();
  await expect(button(page)).toBeVisible();
  await expect(rings(page)).toBeVisible();
  await settled(page);
}

test.describe("the message box of an open thread", () => {
  test("holds limits, model and context below it, in the order of the wide screen", async ({ page, app }) => {
    // The complaint: context on the left, limits on the right, and an old ring.
    await write(page, app);
    const shell = await box(page.locator("form[data-promptbox]"));
    const [limits, model, context] = [await box(rings(page)), await box(button(page)), await box(meter(page))];
    for (const part of [limits, model, context]) {
      expect(part.y).toBeGreaterThanOrEqual(shell.bottom);
      expect(part.centerY).toBeCloseTo(limits.centerY, -1);
      expect(part.height).toBe(36);
    }
    expect(model.x).toBeGreaterThanOrEqual(limits.right - 1);
    expect(context.x).toBeGreaterThanOrEqual(model.right - 1);
    expect(context.right).toBeLessThanOrEqual(WIDTH);
    await expect(meter(page).locator("> span")).toBeHidden();
    const bar = await box(meter(page).locator("svg"));
    expect([bar.width, bar.height]).toEqual([28, 11]);
  });

  test("shows the limits before one taps into it, and nothing moves when one does", async ({ page, app }) => {
    // The complaint: the limits came only with the keyboard, and the empty box grew three times as tall.
    await app.thread("short");
    const parts = () => Promise.all([shellOf(page), rings(page), button(page), meter(page), editor(page)].map(async (part) => { const { x, y, width, height } = await box(part); return [x, y, width, height].map(Math.round); }));
    await expect(rings(page)).toBeVisible();
    await expect(meter(page)).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.activeElement?.matches(".ProseMirror")), "no keyboard on its own").toBe(false);
    const before = await parts();
    expect(before[0][3]).toBe(50);
    await editor(page).tap();
    await expect(editor(page)).toBeFocused();
    await page.waitForTimeout(500);
    expect(await parts()).toEqual(before);
    await editor(page).blur();
    await page.waitForTimeout(1000);
    expect(await parts()).toEqual(before);
  });

  test("its hint stays on one line", async ({ page, app }) => {
    await write(page, app);
    const hint = editor(page).locator("p").first();
    expect(await css(hint, "white-space", "::before")).toBe("nowrap");
    expect(await css(hint, "text-overflow", "::before")).toBe("ellipsis");
    expect(await css(hint, "content", "::before"), "short enough for a phone").toBe('"Ask a follow-up"');
  });

  test("grows with the message, not before it", async ({ page, app }) => {
    await write(page, app);
    const height = async () => (await box(shellOf(page))).height;
    await editor(page).pressSequentially("Run the tests");
    expect(await height()).toBe(50);
    await editor(page).pressSequentially(" once more and tell me which of them are slow");
    await expect(shellOf(page)).toHaveAttribute("data-cl-multi", "");
    expect(await height()).toBeGreaterThan(80);
    expect((await box(page.locator('button[aria-label="Prompt actions"]'))).y).toBeGreaterThan((await box(editor(page))).bottom - 2);
    expect((await box(rings(page))).y).toBeGreaterThanOrEqual((await box(shellOf(page))).bottom);
    await editor(page).fill("");
    await expect.poll(height).toBe(50);
    await page.evaluate(() => localStorage.clear());
  });

  test("is round, with round buttons, in the font of the look", async ({ page, app }) => {
    await write(page, app);
    expect(await css(editor(page), "font-size")).toBe("16px");
    expect(await css(editor(page), "font-family")).toMatch(SANS);
    expect(await css(button(page), "font-family")).toMatch(SANS);
    const voice = page.locator('form[data-promptbox] button[aria-label="Start voice input"]');
    expect((await box(voice)).width).toBe(40);
    expect(await css(voice, "background-color")).toBe("rgba(0, 0, 0, 0)");
  });

  test("its corners are rounder than on the wide screen", async ({ page, app }) => {
    await app.thread("short");
    expect(await css(page.locator("form[data-promptbox]"), "border-radius")).toBe("26px");
  });

  test("Send is clay when there is something to send", async ({ page, app }) => {
    await write(page, app);
    await editor(page).pressSequentially("hello");
    const send = page.locator('form[data-promptbox] button[data-promptbox-submit-action]:not([aria-label="Start voice input"])');
    await expect(send).toHaveCSS("background-color", "rgb(198, 97, 63)");
    await page.evaluate(() => localStorage.clear());
  });
});

test.describe("the sheet of the models", () => {
  test("opens in an open thread, and the message box stays", async ({ page, app }) => {
    // The complaint: the box closed together with the keyboard, and nothing opened.
    await write(page, app);
    await button(page).tap();
    await expect(sheet(page)).toBeVisible();
    await settled(page);
    const at = await box(sheet(page));
    expect([at.x, at.width, at.bottom]).toEqual([0, WIDTH, HEIGHT]);
    await expect(page.locator("[data-follow-up-composer]")).toHaveAttribute("data-follow-up-composer-expanded", "");
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("the press does not take the focus from the message", async ({ page, app }) => {
    await write(page, app);
    for (const target of [button(page), rings(page)]) {
      const kept = await target.evaluate((element) => !element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
      expect(kept).toBe(true);
    }
  });

  test("has everything on one page: models, efforts as chips, switches", async ({ page, app }) => {
    await write(page, app);
    await button(page).tap();
    await expect(sheet(page).getByRole("radiogroup", { name: "Effort" })).toBeVisible();
    await settled(page);
    expect(await names(sheet(page).getByRole("radio"))).toEqual(["Low", "Medium", "High", "Extra", "Max"]);
    for (const chip of await sheet(page).getByRole("radio").all()) expect((await box(chip)).height).toBe(40);
    for (const row of await sheet(page).locator("[role=menuitemradio]").all()) expect((await box(row)).height).toBe(46);
    await sheet(page).getByRole("radio", { name: "Low" }).tap();
    await expect(sheet(page).getByRole("radio", { name: "Low" })).toHaveAttribute("aria-checked", "true");
    await sheet(page).getByRole("menuitemradio", { name: "Fable 5.2" }).tap();
    await expect(button(page)).toContainText("Fable 5.2");
    await expect(sheet(page), "it stays open").toBeVisible();
    expect(await css(sheet(page).locator(".cl-item"), "font-size")).toBe("16px");
  });

  test("Ultracode reacts at once and says so shortly on the button", async ({ page, app }) => {
    // The complaint: a hitch when it was switched on.
    await write(page, app);
    await button(page).tap();
    const lever = sheet(page).getByRole("menuitemcheckbox", { name: /^Ultracode/ });
    await settled(page);
    await lever.tap();
    await expect(lever).toHaveAttribute("aria-checked", "true", { timeout: 600 });
    const size = await box(lever.locator("i"));
    expect([size.width, size.height]).toEqual([46, 28]);
    await expect(button(page).locator(".cl-level > span"), "“Ultra”, there is no room for more").toBeHidden();
  });

  test("More models unfolds in place", async ({ page, app }) => {
    await write(page, app);
    await button(page).tap();
    await sheet(page).getByRole("menuitem", { name: "More models" }).tap();
    await expect(sheet(page).getByRole("menuitemradio", { name: "Opus 5.5" })).toBeVisible();
    await expect(sheet(page).getByRole("menuitem", { name: "More models" })).toHaveCount(0);
  });

  test("a press beside it closes it", async ({ page, app }) => {
    await write(page, app);
    await button(page).tap();
    await settled(page);
    await page.touchscreen.tap(200, 200);
    await expect(sheet(page)).toBeHidden();
  });

  test("a press beside it lands on nothing else", async ({ page, app }) => {
    await write(page, app);
    const below = await box(page.locator('header button[aria-label="Thread actions"]'));
    await button(page).tap();
    await settled(page);
    await page.touchscreen.tap(below.centerX, below.centerY);
    await expect(sheet(page)).toBeHidden();
    await page.waitForTimeout(400);
    await expect(page.locator("[data-persistent-drawer-content]")).toHaveCount(0, { timeout: 500 });
  });

  test("slides up for 280ms and down again", async ({ page, app }) => {
    await write(page, app);
    expect(await css(sheet(page), "transition-property")).toContain("translate");
    expect((await css(sheet(page), "transition-duration")).split(", ")).toEqual(["0.28s", "0.28s", "0.28s"]);
    expect(await css(sheet(page), "transition-timing-function")).toContain("cubic-bezier(0.32, 0.72, 0, 1)");
  });
});

test.describe("limits and context", () => {
  test("the limits open as a sheet from the thread", async ({ page, app }) => {
    await write(page, app);
    await rings(page).tap();
    await expect(card(page)).toBeVisible();
    await settled(page);
    const at = await box(card(page));
    expect([at.x, at.width, at.bottom]).toEqual([0, WIDTH, HEIGHT]);
    await expect(card(page).locator(".cl-limits > div")).toHaveCount(5);
    for (const line of await card(page).locator(".cl-limits > div").all()) expect((await box(line)).height).toBe(34);
    await page.touchscreen.tap(60, 60);
    await expect(card(page)).toBeHidden();
  });

  test("the context opens with its breakdown", async ({ page, app }) => {
    await write(page, app);
    await meter(page).tap();
    await expect(page.locator('[class~="@container/context-window"]')).toBeVisible();
    await expect(page.getByText("System tools")).toBeVisible();
    await expect(page.locator(".cl-hint"), "there is no hint for a finger").toHaveCount(0);
  });

  test("bb's sheets are drawn like ours", async ({ page, app }) => {
    await write(page, app);
    await page.locator('button[aria-label="Prompt actions"]').tap();
    const drawer = page.locator("[data-persistent-drawer-content]");
    await expect(drawer).toBeVisible();
    await settled(page);
    expect(await css(drawer, "border-top-left-radius")).toBe("26px");
    expect(await css(drawer, "background-color")).toBe(await paint(page, "var(--popover)"));
    const items = drawer.locator("[role=menuitem]");
    for (const item of await items.all()) {
      expect((await box(item)).height).toBeGreaterThanOrEqual(46);
      expect(await css(item, "font-size")).toBe("16px");
      expect(await css(item, "font-family")).toMatch(SANS);
    }
  });
});

test.describe("the chat", () => {
  test("is in the font of the look, one size up", async ({ page, app }) => {
    await app.thread("rich");
    const text = page.locator("[data-message-column=assistant] [data-markdown-preview] > p").first();
    expect(await css(text, "font-family")).toMatch(SANS);
    expect(await css(text, "font-size")).toBe("16px");
    expect(await css(text, "line-height")).toBe("23px");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(WIDTH);
  });

  test("commands are cards that wrap, with their buttons", async ({ page, app }) => {
    await app.thread("commands");
    const cards = page.locator("[data-message-column=assistant] .bg-surface-recessed:has(> pre)");
    await expect(cards.nth(1).locator(".cl-run")).toBeVisible();
    expect((await box(cards.nth(1))).right).toBeLessThanOrEqual(WIDTH);
    expect(await cards.nth(1).locator("pre").evaluate((pre) => pre.scrollWidth <= pre.clientWidth)).toBe(true);
    expect(await css(cards.first().locator("pre code"), "font-size")).toBe("13px");
  });

  test("the last answer has its icons in sight", async ({ page, app }) => {
    await app.thread("short");
    const row = page.locator("[data-message-column=assistant]").last().locator(".absolute.w-max button:visible");
    await expect.poll(async () => (await row.evaluateAll((list) => list.map((item) => item.ariaLabel))).slice(0, 4)).toEqual(["Copy message", "Fork into new thread", "Add to chat", "Copy link"]);
  });

  test("an older message keeps “…”, without our actions a second time", async ({ page, app }) => {
    await app.thread("short");
    const dots = page.locator('[data-message-column=""] button[aria-label="Message actions"]').first();
    await dots.tap();
    const drawer = page.locator("[data-persistent-drawer-content]");
    await expect(drawer).toBeVisible();
    await settled(page);
    const labels = (await names(drawer.locator("[role=menuitem]:visible"))).map((label) => label.toLowerCase());
    expect(new Set(labels).size, labels.join(", ")).toBe(labels.length);
  });

  test("the marks of the providers are grey here too, until they are coloured", async ({ page, app, world }) => {
    await write(page, app);
    const mark = rings(page).locator("[data-provider-logo]").first();
    await expect(mark).toHaveCSS("color", await paint(page, "var(--foreground)"));
    await world.set({ monochromeIcons: false });
    await expect(mark).not.toHaveCSS("color", await paint(page, "var(--foreground)"));
  });
});

test("at work the end of the chat stands four lines higher", async ({ page, app, world }) => {
  await app.thread(await world.start("Works", `Keep working${"\nand one more line".repeat(30)}`));
  const working = page.getByText("Working...", { exact: true });
  await expect(page.locator("[data-scroll-attached]")).toHaveCount(1);
  const room = async () => (await box(shellOf(page))).y - (await box(working)).bottom;
  await expect.poll(room).toBeGreaterThan(105);
  expect(await room()).toBeLessThan(145);
});
