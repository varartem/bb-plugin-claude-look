import type { Locator, Page } from "@playwright/test";
import { asDesktopApp, box, css, expect, paint, panel, test, threadRow } from "./fixtures.ts";

/**
 * Sizes, weights and distances taken from screenshots of the Claude app and
 * matched by drawing the same words: text is 400, controls are 435, small
 * labels 500, bold is 580. Greys are #666 and #767676.
 */
const type = async (target: Locator, pseudo?: string) => `${await css(target, "font-size", pseudo)}/${await css(target, "font-weight", pseudo)}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const nav = (page: Page) => page.locator(".cl-nav-row").first();

test("text and controls have the weights of Claude", async ({ page, app }) => {
  await app.thread("rich");
  expect(await type(page.locator("[data-message-column=assistant] p").first())).toBe("15px/400");
  expect(await type(nav(page))).toBe("14px/435");
  expect(await type(threadRow(page, "Say it is done").locator(".bb-thread-title"))).toBe("14px/400");
  expect(await type(panel(page).locator("[data-sidebar=group-label]").first())).toBe("12px/500");
  expect(await type(page.locator("header .bb-thread-title"))).toBe("14px/435");
  expect(await type(page.locator(".cl-model-button"))).toBe("13px/435");
  expect(await type(page.locator(".cl-model-button .cl-level").first())).toBe("13px/435");
  await page.locator(".cl-model-button").click();
  const menu = page.locator(".cl-model-pop");
  expect(await type(menu.locator(".cl-item").first())).toBe("14px/435");
  expect(await type(menu.locator(".cl-item-value").nth(1))).toBe("13px/435");
  expect(await type(menu.locator(".cl-item em").first())).toBe("11px/500");
});

test("the hint in the message box is as dark as in Claude", async ({ page, app }) => {
  // It was thinner than the text and see-through.
  await app.thread("short");
  const hint = page.locator("form[data-promptbox] p.is-editor-empty");
  expect(await type(hint, "::before")).toBe("15px/400");
  expect(await css(hint, "opacity", "::before")).toBe("1");
  expect(await css(hint, "color", "::before")).toBe("rgb(118, 118, 118)");
  expect(await paint(page, "var(--muted-foreground)")).toBe("rgb(102, 102, 102)");
});

test.describe("the start page", () => {
  const form = (page: Page) => page.locator("form[data-promptbox]");
  const parts = (page: Page) => ({
    hint: form(page).locator("p.is-editor-empty"),
    plus: form(page).locator('button[aria-label="Prompt actions"]'),
    voice: form(page).locator('button[aria-label="Start voice input"]'),
    send: form(page).locator("button[data-promptbox-submit-action]"),
    project: page.locator("button[data-promptbox-project-control]"),
    model: page.locator(".cl-model-button"),
  });

  for (const isApp of [false, true]) {
    test(`has the empty box of 105px in the middle of the ${isApp ? "app’s window" : "page"}`, async ({ page, app }) => {
      if (isApp) await asDesktopApp(page);
      await app.home();
      const shell = await box(form(page));
      expect([shell.width, shell.height]).toEqual([656, 105]);
      expect(Math.abs(shell.centerY - 450 - 1)).toBeLessThanOrEqual(1);
    });
  }

  test("the box keeps its place while the message grows", async ({ page, app }) => {
    await app.home();
    const { y } = await box(form(page));
    await form(page).locator(".ProseMirror").fill("Add a retry to the payment client");
    expect((await box(form(page))).height).toBe(105);
    await form(page).locator(".ProseMirror").fill("Add a retry to the payment client. ".repeat(12));
    expect((await box(form(page))).height).toBeGreaterThan(105);
    expect((await box(form(page))).y).toBe(y);
  });

  for (const { width, height } of [{ width: 1440, height: 900 }, { width: 1100, height: 520 }]) {
    test(`a very long message scrolls in its box, and the page stands still at ${width}x${height}`, async ({ page, app }) => {
      // The complaint: with much text the page itself could be scrolled, and the box went below the window.
      await page.setViewportSize({ width, height });
      await app.home();
      const greeting = page.locator(".cl-greeting h1");
      const [before, title] = [await box(form(page)), await box(greeting)];
      const moving = () =>
        form(page).evaluate((element) => {
          const found: string[] = [];
          for (let outer = element.parentElement; outer; outer = outer.parentElement) {
            outer.scrollTop = 50;
            if (outer.scrollTop > 0 || (outer.scrollHeight > outer.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(outer).overflowY))) found.push(outer.className);
            outer.scrollTop = 0;
          }
          return found;
        });
      await form(page).locator(".ProseMirror").fill("текст ".repeat(1_500));
      expect(await moving()).toEqual([]);
      const long = await box(form(page));
      expect(long.y).toBe(before.y);
      expect(long.height).toBeGreaterThan(before.height + 50);
      expect((await box(greeting)).y).toBe(title.y);
      // The row below it is there as well, with a little air.
      const { project } = parts(page);
      expect((await box(project)).bottom).toBeLessThanOrEqual(height - 8);
      expect((await box(project)).bottom).toBeGreaterThan(height - 40);
      const text = form(page).locator("[data-promptbox-editor-scroll]");
      expect(await text.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(100);
      // Pictures take their room from the text, not from the page.
      await form(page).locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
      await expect(form(page).locator("img")).toBeVisible();
      expect(await moving()).toEqual([]);
      const full = await box(form(page));
      expect(full.bottom).toBeCloseTo(long.bottom, 0);
      expect((await box(form(page).locator("img"))).bottom).toBeLessThan((await box(parts(page).send)).y);
      await page.mouse.move(width / 2, long.y - 40);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(150);
      expect((await box(form(page))).y).toBe(before.y);
    });
  }

  test("what a plugin puts below the box can still be reached", async ({ page, app }) => {
    await app.home();
    await page.locator('[data-testid="root-compose-compact-home"]').evaluate((home) => {
      const section = document.createElement("section");
      section.id = "other";
      section.innerHTML = '<div style="height: 1500px"></div><p>The last line</p>';
      home.append(section);
    });
    const { y } = await box(form(page));
    await page.getByText("The last line").scrollIntoViewIfNeeded();
    expect((await box(page.getByText("The last line"))).bottom).toBeLessThanOrEqual(900);
    expect((await box(form(page))).y).toBe(y);
  });

  test("in a low window the greeting still fits above the box", async ({ page, app }) => {
    await page.setViewportSize({ width: 1200, height: 300 });
    await app.home();
    expect((await box(page.locator(".cl-greeting h1"))).y).toBeGreaterThanOrEqual(0);
  });

  test("has icons 36px apart, and a row of 14px below", async ({ page, app }) => {
    await app.home();
    const { hint, plus, voice, send, project, model } = parts(page);
    const shell = await box(form(page));
    expect((await box(hint)).y - shell.y).toBe(12);
    expect(shell.bottom - (await box(plus)).centerY).toBe(23);
    expect((await box(send)).centerX - (await box(voice)).centerX).toBe(36);
    expect(shell.right - (await box(send)).centerX).toBe(23);
    expect((await box(voice.locator("svg"))).width).toBe(18);
    expect(await type(project)).toBe("14px/435");
    expect(await type(model)).toBe("14px/435");
    for (const row of [project, model]) {
      expect((await box(row)).centerY - shell.bottom).toBe(21);
      await expect(row.locator('[data-icon="ChevronDown"]')).toBeVisible();
    }
    expect(shell.right - (await box(model.locator('[data-icon="ChevronDown"]'))).right).toBe(16);
  });

  test("greets 31px above the box", async ({ page, app }) => {
    await app.home();
    const base = await page.locator(".cl-greeting h1").evaluate((line) => {
      const mark = document.createElement("span");
      mark.style.cssText = "display:inline-block;width:0;height:0";
      line.append(mark);
      const { bottom } = mark.getBoundingClientRect();
      mark.remove();
      return bottom;
    });
    expect(Math.abs((await box(form(page))).y - base - 31)).toBeLessThanOrEqual(1);
  });

  test("has a title in the bar, where a thread has its name", async ({ page, app }) => {
    await asDesktopApp(page);
    const toggle = page.locator("[data-testid=app-window-title-bar] [data-sidebar=trigger]");
    const strip = page.getByTestId("root-compose-main-window-drag-strip");
    const left = async () => parseFloat(await css(strip, "left", "::before")) + (await box(strip)).x;
    await app.thread("short");
    const open = (await box(page.locator("header .bb-thread-title"))).x;
    await toggle.click();
    await page.mouse.move(900, 500);
    const folded = (await box(page.locator("header .bb-thread-title"))).x;
    await app.home();
    expect(await css(strip, "content", "::before")).toBe('"New thread"');
    expect(await type(strip, "::before")).toBe("14px/435");
    const now = await left();
    expect([open, folded]).toContain(now);
    await toggle.click();
    await expect.poll(left).not.toBe(now);
    expect([open, folded]).toContain(await left());
  });
});
