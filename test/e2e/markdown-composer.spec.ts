import type { Page } from "@playwright/test";
import { box, css, expect, paint, SANS, test } from "./fixtures.ts";
import { jumps } from "./fold.ts";

/** The user's own message box, markdown-composer, has to go on working inside of this look. */
const form = (page: Page) => page.locator("form[data-promptbox]");
const editor = (page: Page) => form(page).locator(".ProseMirror");

test.beforeEach(async ({ world, app }) => {
  test.skip(!world.plugins.composer, "the plugin markdown-composer is not on this machine");
  await world.use("markdown-composer");
  await app.thread("short");
});

test.afterEach(async ({ page }) => page.evaluate(() => localStorage.clear()).catch(() => {}));

test("has the shape and the font of the look", async ({ page }) => {
  await expect(page.locator('[data-bb-plugin="markdown-composer"] form[data-promptbox], form[data-promptbox] [data-promptbox-markdown-toggle]').first()).toBeAttached();
  expect((await box(form(page))).height).toBe(45);
  expect((await box(form(page))).width).toBe(960);
  expect(await css(editor(page), "font-size")).toBe("15px");
  expect(await css(editor(page), "font-family")).toMatch(SANS);
  await expect(page.locator(".cl-model-button")).toBeVisible();
  await expect(page.locator(".cl-rings > button")).toBeVisible();
});

test("formats while one writes, and grows for a list", async ({ page }) => {
  await editor(page).click();
  await page.keyboard.type("**bold** word");
  await expect(editor(page).locator("strong")).toHaveText("bold");
  await expect(form(page)).not.toHaveAttribute("data-cl-multi");
  await page.keyboard.press("Shift+Enter");
  await expect(form(page)).toHaveAttribute("data-cl-multi", "");
});

test("inline code does not make the line taller", async ({ page }) => {
  await editor(page).click();
  await page.keyboard.type("run ");
  const before = (await box(form(page))).height;
  await page.keyboard.type("`npm test` now");
  await expect(editor(page).locator("code")).toHaveText("npm test");
  expect((await box(form(page))).height).toBe(before);
});

test("a quote has a grey rule, not a blue one", async ({ page }) => {
  await editor(page).click();
  await page.keyboard.type("> quoted");
  expect(await css(editor(page).locator("blockquote"), "border-left-color")).toBe(await paint(page, "var(--cl-ring)"));
});

test("a line that just does not fit beside the buttons keeps the box still", async ({ page }) => {
  // The complaint: with this very text the box went to and fro between one line and two, without end.
  // The button for the source took room that was not counted.
  await expect(form(page).locator("[data-promptbox-markdown-toggle]")).toBeAttached();
  await editor(page).fill("давай снова. но мне надо больше текста. в каждом варианте рандомно где-то делать побольше текст, где");
  expect(await jumps(page, 1_000)).toBe(0);
  const text = await editor(page).innerText();
  // Around it as well, one letter at a time.
  for (let length = text.length - 4; length <= text.length + 6; length += 1) {
    await editor(page).fill(`${text}, а где-то`.slice(0, length));
    expect(await jumps(page, 200), `${length} letters`).toBe(0);
  }
});

test("its button for the source fits the row", async ({ page }) => {
  await editor(page).click();
  await page.keyboard.type("# Title");
  const toggle = form(page).locator("[data-promptbox-markdown-toggle]");
  if (await toggle.isVisible()) {
    const at = await box(toggle);
    expect([at.width, at.height]).toEqual([28, 28]);
  }
});

test("select all, copy and paste add no line break", async ({ page }) => {
  // The complaint: one word came back with an empty line around it. The clipboard here is only the page's.
  await editor(page).click();
  await page.keyboard.type("word");
  await page.keyboard.press("Meta+a");
  const text = await page.evaluate(() => {
    const target = document.querySelector(".ProseMirror")!;
    const clipboardData = new DataTransfer();
    target.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
    getSelection()!.collapseToEnd();
    return { plain: clipboardData.getData("text/plain"), html: clipboardData.getData("text/html") };
  });
  expect(text.plain).toBe("word");
  await page.keyboard.press("End");
  await page.evaluate(({ plain, html }) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", plain);
    clipboardData.setData("text/html", html);
    document.querySelector(".ProseMirror")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text);
  await expect(editor(page)).toHaveText("wordword");
  await expect(form(page)).not.toHaveAttribute("data-cl-multi");
});

test("the model menu gives the keyboard back to it", async ({ page }) => {
  await page.locator(".cl-model-button").click();
  await expect(page.locator(".cl-model-pop [aria-label=Model]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toBeFocused();
});
