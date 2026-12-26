import { box, expect, settled, test } from "./fixtures.ts";
import { attach, editor, fold, form, lines } from "./fold.ts";
import { cornerRoom } from "./questions.ts";

test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
});
test.beforeEach(async ({ app }) => app.thread("short"));

test("a long message folds into the one line of the phone and comes back", async ({ page }) => {
  await attach(page, 2);
  await editor(page).fill(lines(20));
  await expect(fold(page)).toBeVisible();
  const arrow = await box(fold(page));
  expect([arrow.width, arrow.height]).toEqual([40, 40]);
  const before = await box(form(page));
  await fold(page).tap();
  await settled(page);
  const [at, line] = [await box(form(page)), await box(fold(page))];
  expect(at.height).toBe(50);
  expect(at.bottom).toBe(before.bottom);
  expect(line.x).toBeGreaterThanOrEqual((await box(form(page).getByLabel("Prompt actions"))).right);
  expect(line.right).toBeLessThanOrEqual((await box(form(page).getByLabel("Start voice input"))).x);
  await expect(fold(page)).toHaveAccessibleName("Unfold the message, 2 attached");
  await expect(page.locator(".cl-model-button")).toBeVisible();
  await fold(page).tap();
  // To be read, so no keyboard comes up over it.
  await expect(editor(page)).not.toBeFocused();
  expect((await box(form(page))).height).toBe(before.height);
});

test("a short message has no arrow", async ({ page }) => {
  await editor(page).fill(lines(4));
  await expect(fold(page)).toHaveCount(0);
});

test("the scrollbar of a long message stays inside of the round frame", async ({ page }) => {
  // The complaint about the mock-up: the scrollbar went over the frame.
  await editor(page).fill(lines(40));
  expect((await cornerRoom(page, "[data-follow-up-composer] [data-promptbox-editor-scroll]", "form"))[0]).toBeGreaterThan(0);
});
