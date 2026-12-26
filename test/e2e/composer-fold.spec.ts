import { box, expect, test } from "./fixtures.ts";
import { attach, editor, fold, form, lines } from "./fold.ts";
import { cornerRoom } from "./questions.ts";

const SCROLL = "[data-follow-up-composer] [data-promptbox-editor-scroll]";

test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
});
test.beforeEach(async ({ app }) => app.thread("short"));

test("the arrow is there only while the box is taller than a third of the window", async ({ page }) => {
  // The wish: it must not be there all the time.
  await expect(fold(page)).toHaveCount(0);
  await editor(page).fill(lines(8));
  expect((await box(form(page))).height).toBeLessThan(300);
  await expect(fold(page)).toHaveCount(0);
  await editor(page).fill(lines(14));
  expect((await box(form(page))).height).toBeGreaterThan(300);
  await expect(fold(page)).toBeVisible();
  const [at, arrow] = [await box(form(page)), await box(fold(page))];
  // The complaint: the arrow and the scrollbar stood side by side. A scrollbar that is always shown takes 11px at the edge.
  expect(at.right - arrow.right).toBeGreaterThanOrEqual(18);
  expect(at.right - arrow.right).toBeLessThan(26);
  expect(await editor(page).evaluate((element) => element.getBoundingClientRect().right)).toBeLessThanOrEqual(arrow.x + 4);
  expect(arrow.y - at.y).toBeLessThan(12);
  // A little shorter, and it does not flicker away; much shorter, and it is gone.
  await editor(page).fill(lines(11));
  await expect(fold(page)).toBeVisible();
  await editor(page).fill(lines(5));
  await expect(fold(page)).toBeHidden();
});

test("how tall is too tall follows the window", async ({ page }) => {
  await editor(page).fill(lines(8));
  await expect(fold(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 560 });
  await expect(fold(page)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(fold(page)).toBeHidden();
});

test("pictures count, and one line is left of it all", async ({ page }) => {
  await attach(page, 3);
  await editor(page).fill(lines(10));
  await expect(fold(page)).toBeVisible();
  await fold(page).click();
  expect((await box(form(page))).height).toBe(45);
  await expect(editor(page)).toBeHidden();
  await expect(form(page).locator("img").first()).toBeHidden();
  await expect(fold(page)).toHaveText("Line 1 of the message Line 2 of the message Line 3 of the message Line 4 of the message Line 5 of the message Line 6 of the message Line 7 of the message Line 8 of the message Line 9 of the message Line 10 of the message3");
  await expect(fold(page)).toHaveAccessibleName("Unfold the message, 3 attached");
  await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
  // On the line of the buttons, over none of them.
  const [at, plus, mic, send] = [await box(fold(page)), await box(form(page).getByLabel("Prompt actions")), await box(form(page).getByLabel("Start voice input")), await box(form(page).locator("[data-promptbox-submit-action]"))];
  expect(plus.right).toBeLessThanOrEqual(at.x);
  expect(at.right).toBeLessThanOrEqual(mic.x);
  expect(at.centerY).toBeCloseTo(send.centerY, 0);
  // It takes its colour in a short transition.
  await expect(form(page).locator("[data-promptbox-send-menu]").first()).toHaveCSS("background-color", "rgb(198, 97, 63)");
});

test("a click on the line opens it as it was, to write on", async ({ page }) => {
  await attach(page, 1);
  await editor(page).fill(lines(40));
  await page.locator(SCROLL).evaluate((element) => void (element.scrollTop = 120));
  const before = await box(form(page));
  await fold(page).click();
  await fold(page).click({ position: { x: 40, y: 20 } });
  expect((await box(form(page))).height).toBe(before.height);
  expect(await page.locator(SCROLL).evaluate((element) => element.scrollTop)).toBe(120);
  await expect(form(page).locator("img")).toHaveCount(1);
  await expect(editor(page)).toBeFocused();
  await expect(fold(page)).toHaveAccessibleName("Fold the message");
  await expect(editor(page).locator("p").last()).toHaveText("Line 40 of the message");
});

test("a folded message is sent whole, and the next one starts open", async ({ page, app, world }) => {
  await app.thread(await world.start("To send", "ok"));
  await editor(page).fill(lines(16));
  await fold(page).click();
  await form(page).locator("[data-promptbox-submit-action]").click();
  await expect(page.locator('[data-message-column=""]').last()).toContainText("Line 16 of the message");
  await expect(editor(page)).toBeVisible();
  await expect(fold(page)).toBeHidden();
  expect((await box(form(page))).height).toBe(45);
});

test("another thread has its own message, not the folded one", async ({ page, app }) => {
  await editor(page).fill(lines(16));
  await fold(page).click();
  await app.thread("rich");
  await expect(editor(page)).toBeVisible();
  await expect(form(page)).not.toHaveAttribute("data-cl-folded");
});

test("a file added to a folded message opens it", async ({ page }) => {
  await editor(page).fill(lines(16));
  await fold(page).click();
  await attach(page, 1);
  await expect(editor(page)).toBeVisible();
  await expect(form(page).locator("img")).toBeVisible();
});

test("works with markdown-composer", async ({ page, world, app }) => {
  test.skip(!world.plugins.composer, "bb-plugin-markdown-composer is not beside this repository");
  await world.use("markdown-composer");
  await app.thread("rich");
  await expect(form(page).locator("[data-promptbox-markdown-toggle]")).toBeAttached();
  await editor(page).click();
  await page.keyboard.type("**bold** word");
  await expect(editor(page).locator("strong")).toHaveText("bold");
  for (let line = 1; line <= 18; line += 1) {
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type(`Line ${line}`);
  }
  await fold(page).click();
  await page.waitForTimeout(300);
  await expect(form(page)).toHaveAttribute("data-cl-folded", "");
  await expect(fold(page)).toHaveText(/^bold word ?Line 1 ?Line 2/);
  await fold(page).click();
  await expect(editor(page)).toContainText("Line 18");
});

test("the scrollbar of a long message stays inside of the round frame", async ({ page }) => {
  await editor(page).fill(lines(40));
  expect((await cornerRoom(page, SCROLL, "form"))[0]).toBeGreaterThan(0);
  // The first line stands where it did.
  await editor(page).fill(lines(3));
  expect((await box(editor(page))).y - (await box(form(page))).y).toBeCloseTo(13, 0);
});
