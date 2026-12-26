import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, settled, test } from "./fixtures.ts";
import { jumps } from "./fold.ts";

const form = (page: Page) => page.locator("form[data-promptbox]");
const editor = (page: Page) => form(page).locator(".ProseMirror");
const send = (page: Page) => form(page).locator("[data-promptbox-submit-action]");
const plus = (page: Page) => page.locator('button[aria-label="Prompt actions"]');
const WORDS = "a few words that go on and on until the line is full ";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const attach = (page: Page) => form(page).locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });

test.afterEach(async ({ page }) => {
  // Drafts are kept on the machine and would come back in the next test.
  await page.evaluate(() => localStorage.clear()).catch(() => {});
});

test.describe("the box in a thread", () => {
  test("is one line of 45px, as wide as the chat", async ({ page, app }) => {
    await app.thread("short");
    const at = await box(form(page));
    expect(at.height).toBe(45);
    expect(at.width).toBe(960);
    const column = await box(page.locator("[data-message-column=assistant] [data-markdown-preview]"));
    expect(at.x).toBeLessThan(column.x);
    expect(at.centerX).toBeCloseTo((await box(page.locator("[data-thread-window] [data-page-scroll-viewport]"))).centerX, -1);
    expect(await css(form(page), "border-radius")).toBe("14px");
    expect(await css(form(page), "border-color")).toBe(await paint(page, "var(--cl-ring)"));
  });

  test("has 28px round-cornered buttons on the line of the text", async ({ page, app }) => {
    await app.thread("short");
    const middle = (await box(form(page))).centerY;
    for (const button of [plus(page), form(page).locator('button[aria-label="Start voice input"]'), send(page)]) {
      const at = await box(button);
      expect([at.width, at.height]).toEqual([28, 28]);
      expect(at.centerY).toBeCloseTo(middle, 0);
      expect(await css(button, "border-radius")).toBe("8px");
      // The microphone is a size larger, as in Claude.
      expect((await box(button.locator("svg"))).width).toBe((await button.getAttribute("aria-label")) === "Start voice input" ? 18 : 16);
    }
    expect((await box(editor(page))).centerY).toBeCloseTo(middle, 0);
    expect((await box(plus(page))).x - (await box(form(page))).x).toBeCloseTo(9, 0);
    expect((await box(form(page))).right - (await box(send(page))).right).toBeCloseTo(9, 0);
  });

  test("writes in 15px of the system font", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).fill("hello");
    expect(await css(editor(page), "font-size")).toBe("15px");
    expect(await css(editor(page), "line-height")).toBe("21px");
    expect(await css(editor(page), "font-family")).toMatch(SANS);
  });

  test("a long hint is cut with dots, never wrapped", async ({ page, app }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await app.thread("short");
    const hint = await editor(page).locator("p").evaluate((line) => { const style = getComputedStyle(line, "::before"); return [style.whiteSpace, style.textOverflow, style.overflow, style.height]; });
    expect(hint).toEqual(["nowrap", "ellipsis", "hidden", "21px"]);
    expect((await box(form(page))).height).toBe(45);
  });

  test("becomes tall when the text needs it, and one line again after", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).click();
    await page.keyboard.insertText("short");
    await expect(form(page)).not.toHaveAttribute("data-cl-multi");
    await page.keyboard.insertText(` ${WORDS.repeat(3)}`);
    await expect(form(page)).toHaveAttribute("data-cl-multi", "");
    const text = await box(editor(page));
    expect((await box(plus(page))).y).toBeGreaterThanOrEqual(text.bottom);
    expect((await box(send(page))).centerY).toBeCloseTo((await box(plus(page))).centerY, 0);
    await page.keyboard.press("Meta+a");
    await page.keyboard.press("Backspace");
    await expect(form(page)).not.toHaveAttribute("data-cl-multi");
    expect((await box(form(page))).height).toBe(45);
  });

  test("changes its shape in the same frame as the text, without a jump", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).click();
    await page.keyboard.insertText(WORDS);
    const seen = await page.evaluate(async (words) => {
      const form = document.querySelector("form[data-promptbox]") as HTMLElement;
      document.execCommand("insertText", false, words.repeat(3));
      // The observer of the plugin runs before this microtask chain ends, and so before any frame.
      await Promise.resolve();
      await Promise.resolve();
      return form.hasAttribute("data-cl-multi");
    }, WORDS);
    expect(seen).toBe(true);
  });

  test("a second line makes it tall at once", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).click();
    await page.keyboard.type("one");
    await page.keyboard.press("Shift+Enter");
    await expect(form(page)).toHaveAttribute("data-cl-multi", "");
    await page.keyboard.press("Backspace");
    await expect(form(page)).not.toHaveAttribute("data-cl-multi");
  });

  test("a text of nearly one line does not flicker between the shapes", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).click();
    await page.evaluate(() => {
      const form = document.querySelector("form[data-promptbox]")!;
      const seen = window as never as { flips: number };
      seen.flips = 0;
      // Whether the other shape would fit is tried out and taken back at once, which nobody sees.
      let isMulti = form.hasAttribute("data-cl-multi");
      new MutationObserver(() => {
        if (form.hasAttribute("data-cl-multi") === isMulti) return;
        isMulti = !isMulti;
        seen.flips += 1;
      }).observe(form, { attributes: true, attributeFilter: ["data-cl-multi"] });
    });
    for (let index = 0; index < 160; index += 1) await page.keyboard.insertText("w ");
    expect(await page.evaluate(() => (window as never as { flips: number }).flips)).toBe(1);
  });

  test("in a squeezed window it still has its row below", async ({ page, app }) => {
    await page.setViewportSize({ width: 860, height: 700 });
    await app.thread("short");
    const row = page.locator("[data-follow-up-composer-footer]");
    expect((await box(row)).height).toBe(28);
    await expect(page.locator(".cl-model-button")).toBeVisible();
    const model = await box(page.locator(".cl-model"));
    const shell = await box(form(page));
    expect(model.x).toBeGreaterThanOrEqual(shell.x);
    expect(model.right).toBeLessThanOrEqual(shell.right);
  });
});

test("whatever stands beside the text, the box finds its shape and keeps it", async ({ page, app }) => {
  await app.thread("short");
  await editor(page).click();
  // Another plugin may put a button of any width there.
  await form(page).locator("[data-promptbox-submit-group]").evaluate((element) => {
    const other = document.createElement("span");
    other.style.cssText = "width: 120px; height: 28px; flex: none";
    element.before(other);
  });
  const shapes = new Set<boolean>();
  for (let length = 90; length <= 124; length += 2) {
    await editor(page).fill(WORDS.repeat(4).slice(0, length));
    expect(await jumps(page, 120), `${length} letters`).toBe(0);
    const isMulti = (await form(page).getAttribute("data-cl-multi")) !== null;
    shapes.add(isMulti);
    // On one line the text has not been broken.
    if (!isMulti) expect((await box(form(page))).height).toBe(45);
  }
  expect(shapes.size, "both shapes were seen").toBe(2);
});

test.describe("with something attached", () => {
  test("the buttons are below, however short the text is", async ({ page, app }) => {
    // The complaint: with a screenshot they were beside a short text and jumped down for a long one.
    await app.thread("short");
    await attach(page);
    await expect(form(page)).toHaveAttribute("data-cl-multi", "");
    const below = async () => {
      const text = await box(editor(page));
      for (const button of [plus(page), send(page)]) expect((await box(button)).y).toBeGreaterThanOrEqual(text.bottom);
      return (await box(form(page))).bottom - (await box(send(page))).bottom;
    };
    const empty = await below();
    await editor(page).click();
    await page.keyboard.insertText("hi");
    expect(await below()).toBe(empty);
    await page.keyboard.insertText(` ${WORDS.repeat(4)}`);
    expect(await below()).toBe(empty);
  });

  test("taking the picture away gives the one line back", async ({ page, app }) => {
    await app.thread("short");
    await attach(page);
    await expect(form(page)).toHaveAttribute("data-cl-multi", "");
    await form(page).locator('button[aria-label*="emove"]').first().click();
    await expect(form(page)).not.toHaveAttribute("data-cl-multi");
    expect((await box(form(page))).height).toBe(45);
  });
});

test.describe("Send", () => {
  test("is clay only when there is something to send", async ({ page, app }) => {
    await app.thread("short");
    const button = form(page).locator("[data-promptbox-send-menu]");
    expect(await css(button, "background-color")).toBe("rgba(0, 0, 0, 0)");
    await editor(page).fill("hello");
    await expect(button).toHaveCSS("background-color", "rgb(198, 97, 63)");
    expect(await css(button, "color")).toBe("rgb(255, 255, 255)");
    await button.hover();
    await expect(button).toHaveCSS("background-color", "rgb(217, 119, 87)");
  });

  test("shows an arrow up", async ({ page, app }) => {
    await app.thread("short");
    expect(await css(send(page).locator("svg"), "mask-image")).toContain("M8 13.25V2.75");
  });

  test("keeps Save draft and Send later in its menu", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).fill("hello");
    await page.locator('button[aria-label="Send options"]').click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await settled(page);
    const items = await names(menu.getByRole("menuitem"));
    expect(items.join(" ")).toMatch(/save draft/i);
    expect(items.join(" ")).toMatch(/later/i);
    for (const item of await menu.getByRole("menuitem").all()) {
      expect(await css(item, "font-size")).toBe("14px");
      expect(await css(item, "font-weight")).toBe("435");
      expect(await css(item, "border-radius")).toBe("8px");
      expect((await box(item)).height).toBeGreaterThanOrEqual(28);
    }
  });

  test("sends with Enter, and the box is one line again", async ({ page, app }) => {
    await app.thread("short");
    await editor(page).click();
    await page.keyboard.insertText(`Again ${WORDS.repeat(3)}`);
    await expect(form(page)).toHaveAttribute("data-cl-multi", "");
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-message-column=""]').last()).toContainText("Again");
    await expect(form(page)).not.toHaveAttribute("data-cl-multi");
    await expect.poll(async () => (await box(form(page))).height).toBe(45);
  });

  test("“New thread” fits into the button when another provider is chosen", async ({ page, app }) => {
    await app.thread("short");
    await page.locator(".cl-model-button").click();
    await page.locator(".cl-tabs button", { hasText: "Codex" }).click();
    await page.getByRole("menuitemradio", { name: /GPT-6.3 Sol/ }).click();
    await page.keyboard.press("Escape");
    const label = form(page).locator("[data-promptbox-submit-label]");
    await expect(label).toBeVisible();
    await settled(page);
    await expect.poll(async () => (await box(send(page))).right - (await box(label)).right).toBeGreaterThanOrEqual(8);
    const inner = await box(label);
    const outer = await box(send(page));
    expect(inner.x - outer.x).toBeGreaterThanOrEqual(8);
    expect(outer.right - inner.right).toBeGreaterThanOrEqual(8);
    expect(outer.height).toBe(28);
    expect(await css(send(page), "font-size")).toBe("13px");
    expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  });
});

test.describe("below the box", () => {
  test("a thread shows only limits, model and context, on one line", async ({ page, app }) => {
    await app.thread("short");
    const footer = page.locator("[data-follow-up-composer-footer]");
    await expect(footer.locator('button[aria-label="Permission mode"]')).toBeHidden();
    await expect(footer.getByText("Project checkout").first()).toBeHidden();
    await expect(footer.getByText("main", { exact: true })).toBeHidden();
    const parts = [page.locator(".cl-rings > button"), page.locator(".cl-model-button"), footer.locator('button[aria-label^="Context window"]')];
    await expect(parts[0]).toBeVisible();
    const boxes = await Promise.all(parts.map((part) => box(part)));
    for (const [index, { centerY, x }] of boxes.entries()) {
      expect(centerY).toBeCloseTo(boxes[0].centerY, 0);
      if (index) expect(x).toBeGreaterThanOrEqual(boxes[index - 1].right - 2);
    }
    expect(boxes[0].y).toBeGreaterThan((await box(form(page))).bottom);
    expect(boxes[2].right).toBeLessThanOrEqual((await box(form(page))).right);
  });

  test("bb's own model button waits unseen, so its shortcut still works", async ({ page, app }) => {
    await app.thread("short");
    const own = page.locator('button[aria-label^="Provider, model"]');
    await expect(own).toHaveCSS("visibility", "hidden");
    await editor(page).click();
    await page.keyboard.press("Shift+Meta+m");
    await expect(page.locator('[role=dialog]:has(> [aria-label="Providers"])')).toBeVisible();
  });

  test("a new thread shows its project as well", async ({ page, app }) => {
    await app.home();
    const project = page.locator("[data-new-thread-footer] button[data-promptbox-project-control]");
    await expect(project).toBeVisible();
    expect((await box(project)).height).toBe(28);
    expect(await css(project, "font-size")).toBe("14px");
    await expect(page.locator('[data-new-thread-footer] button[aria-label="Permission mode"]')).toBeHidden();
    expect((await box(project)).centerY).toBeCloseTo((await box(page.locator(".cl-model-button"))).centerY, 0);
  });
});

test.describe("the menu under +", () => {
  test("has the rows of every other menu", async ({ page, app }) => {
    await app.thread("short");
    await plus(page).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await settled(page);
    expect(await css(menu, "border-radius")).toBe("14px");
    expect(await css(menu, "padding-top")).toBe("6px");
    const items = await menu.getByRole("menuitem").all();
    expect(items.length).toBeGreaterThan(1);
    for (const item of items) {
      expect((await box(item)).height).toBe(28);
      expect(await css(item, "font-size")).toBe("14px");
      expect(await css(item, "font-weight")).toBe("435");
      expect(await css(item, "font-family")).toMatch(SANS);
      const icon = item.locator("> svg[data-icon-root]").first();
      if (await icon.count()) expect((await box(icon)).width).toBe(16);
    }
  });
});

test("pasting a word again and again keeps every one of them", async ({ page, app, context }) => {
  await app.thread("short");
  await editor(page).click();
  const spent = await page.evaluate(async () => {
    const target = document.querySelector(".ProseMirror")!;
    const costs: number[] = [];
    for (let index = 0; index < 150; index += 1) {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "word ");
      const start = performance.now();
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      costs.push(performance.now() - start);
      if (index % 5 === 0) await new Promise(requestAnimationFrame);
    }
    const half = costs.length / 2;
    const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
    return { early: middle(costs.slice(0, half)), late: middle(costs.slice(half)) };
  });
  expect((await editor(page).innerText()).match(/word/g)?.length).toBe(150);
  // A generous limit: what it guards against is a paste that costs more the longer the message is.
  expect(spent.late).toBeLessThan(spent.early * 4 + 4);
  void context;
});
