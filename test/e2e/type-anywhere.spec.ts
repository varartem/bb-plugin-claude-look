import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { answer, askThree, card } from "./questions.ts";
import { fold, lines } from "./fold.ts";

const editor = (page: Page) => page.locator("form[data-promptbox] .ProseMirror").first();
/** Nothing has the focus, as after a press on the chat. */
const leave = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const hasFocus = (page: Page) => editor(page).evaluate((element) => element === document.activeElement);

test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
});

for (const place of ["a thread", "the start page"] as const) {
  test(`what one types goes to the message box of ${place}, from the first letter`, async ({ page, app }) => {
    // The wish: no press on the box first.
    await (place === "a thread" ? app.thread("short") : app.home());
    await leave(page);
    expect(await hasFocus(page)).toBe(false);
    await page.keyboard.type("Hello, you two");
    await expect(editor(page)).toHaveText("Hello, you two");
    expect(await hasFocus(page)).toBe(true);
  });
}

test("after a press on the chat or on a button as well", async ({ page, app }) => {
  await app.thread("rich");
  await editor(page).click();
  await page.locator('[data-message-column="assistant"] p').last().click();
  expect(await hasFocus(page)).toBe(false);
  await page.keyboard.type("one");
  await expect(editor(page)).toHaveText("one");
  await page.getByRole("button", { name: /^Worked for/ }).focus();
  await page.keyboard.type(" two");
  // The space presses the button, as it always did.
  await expect(editor(page)).toHaveText("onetwo");
});

test("letters of any alphabet come through", async ({ page, app }) => {
  await app.thread("short");
  await leave(page);
  // The key of F in the Russian layout. The focus must be there before the browser writes the letter.
  const isThere = await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "а", code: "KeyF", bubbles: true, cancelable: true }));
    return document.activeElement?.matches(".ProseMirror");
  });
  expect(isThere).toBe(true);
});

test("a draft goes on at its end, a caret that was put somewhere stays there", async ({ page, app }) => {
  await app.thread("short");
  await editor(page).fill("A draft");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(editor(page)).toHaveText("A draft");
  await leave(page);
  await page.keyboard.type("!");
  await expect(editor(page)).toHaveText("A draft!");
  // Up to 30 ms after it got the focus the editor puts the caret back, and nobody presses arrows that soon.
  await page.waitForTimeout(150);
  for (let step = 0; step < 7; step += 1) await page.keyboard.press("ArrowLeft");
  // The editor hears of a moved caret from the browser, a moment later.
  await page.waitForTimeout(150);
  await leave(page);
  await page.keyboard.type("n old");
  await expect(editor(page)).toHaveText("An old draft!");
});

test("shortcuts, Space and keys that write nothing do not take the focus", async ({ page, app }) => {
  await app.thread("short");
  await leave(page);
  for (const key of ["Meta+c", "Control+a", "Alt+x", "Space", "Escape", "ArrowDown", "Shift", "PageUp", "Tab"]) {
    await page.keyboard.press(key);
    expect(await hasFocus(page), key).toBe(false);
    await leave(page);
  }
  await expect(editor(page)).toHaveText("");
});

test("other fields and open menus keep their letters", async ({ page, app }) => {
  await app.thread("short");
  await page.keyboard.press("Meta+k");
  await expect(page.getByTestId("command-palette").locator("input")).toBeFocused();
  await page.keyboard.type("mig");
  await expect(page.getByTestId("command-palette").locator("input")).toHaveValue("mig");
  // The first empties the field, the second closes the search.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("command-palette")).toBeHidden();
  await leave(page);
  await page.locator(".cl-model-button").click();
  await leave(page);
  await page.keyboard.type("x");
  await expect(editor(page)).toHaveText("");
  await page.keyboard.press("Escape");
});

test("letters right after a shortcut are for what it opens", async ({ page, app }) => {
  // The search takes a moment to come up. Whoever is faster must not write into the message.
  await app.thread("short");
  await leave(page);
  const focused = await page.evaluate(async () => {
    const press = (init: KeyboardEventInit) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const isIn = () => document.activeElement?.matches(".ProseMirror") ?? false;
    addEventListener("keydown", (event) => event.metaKey && event.key === "F6" && event.preventDefault());
    const seen: boolean[] = [];
    press({ key: "F6", metaKey: true });
    await wait(20);
    press({ key: "m" });
    seen.push(isIn());
    await wait(600);
    press({ key: "m" });
    seen.push(isIn());
    // One that the page does nothing with, such as a copy, holds up nothing.
    (document.activeElement as HTMLElement).blur();
    press({ key: "c", metaKey: true });
    await wait(20);
    press({ key: "m" });
    seen.push(isIn());
    return seen;
  });
  expect(focused).toEqual([false, true, true]);
});

test("a question of the agent keeps its letters", async ({ page, app, world }) => {
  await askThree({ page, app, world });
  await page.keyboard.press("KeyB");
  await expect(card(page)).toContainText("Which events are sent?");
  await page.keyboard.press("KeyZ");
  await expect(answer(page, "A new order")).toHaveAttribute("aria-pressed", "false");
});

test("a folded message opens and goes on", async ({ page, app }) => {
  await app.thread("short");
  await editor(page).fill(lines(16));
  await page.keyboard.press("Meta+ArrowDown");
  await fold(page).click();
  await leave(page);
  await page.keyboard.type("!");
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toContainText("Line 16 of the message!");
});

test("works with markdown-composer", async ({ page, app, world }) => {
  test.skip(!world.plugins.composer, "bb-plugin-markdown-composer is not beside this repository");
  await world.use("markdown-composer");
  await app.thread("short");
  await expect(page.locator("form[data-promptbox] [data-promptbox-markdown-toggle]")).toBeAttached();
  await leave(page);
  await page.keyboard.type("**bold** word");
  await expect(editor(page)).toHaveText("bold word");
  await expect(editor(page).locator("strong")).toHaveText("bold");
});

test("of two threads side by side it is the one where one was", async ({ page, app, world }) => {
  await page.setViewportSize({ width: 1700, height: 900 });
  await app.thread("short");
  await page.locator('a[aria-label="Open Fix the flaky checkout test"]').click({ modifiers: ["Meta"] });
  const panes = page.locator("[data-split-pane-id]").filter({ has: page.locator("form[data-promptbox]") });
  await expect(panes).toHaveCount(2);
  const written = () => panes.locator("form[data-promptbox] .ProseMirror").allInnerTexts();
  for (const [index, word] of ["left", "right"].entries()) {
    await panes.nth(index).locator('[data-message-column="assistant"] p').last().click();
    await leave(page);
    await page.keyboard.type(word);
    expect((await written())[index].trim()).toBe(word);
  }
  expect((await written()).map((text) => text.trim())).toEqual(["left", "right"]);
  void world;
});
