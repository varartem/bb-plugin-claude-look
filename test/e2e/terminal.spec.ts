import type { Page } from "@playwright/test";
import { box, css, expect, paint, test, type App, type World } from "./fixtures.ts";

/** Commands of an answer run in a real shell, right under their card. */
const fence = (page: Page, index = 0) => page.locator("[data-inline-terminal-fence]").nth(index);
const run = (page: Page, index = 0) => fence(page, index).locator(".cl-run");
const terminal = (page: Page, index = 0) => fence(page, index).locator(".cl-terminal");
const answer = (page: Page) => page.locator('[data-message-column="assistant"]').last();

async function ask({ page, app, world }: { page: Page; app: App; world: World }) {
  await app.thread(await world.start("Commands", "Give me a command"));
  await expect(run(page)).toBeEnabled();
}

test("every named shell block has one Run, beside Copy, and nothing below it before it is pressed", async ({ page, app }) => {
  await app.thread("commands");
  const named = page.locator("[data-inline-terminal-fence]");
  await expect(named).toHaveCount(4);
  for (const one of await named.all()) {
    const buttons = one.locator("[data-clipboard-ignore] button:visible");
    await expect(buttons).toHaveCount(2);
    await expect(buttons.first()).toHaveClass(/cl-run/);
    await expect(one.locator(".cl-terminal")).toHaveCount(0);
  }
  await expect(run(page)).toHaveAccessibleName("Run: npm test");
});

test("Run opens a terminal under the card, and the agent hears what came of it", async ({ page, app, world }) => {
  await ask({ page, app, world });
  const card = await box(fence(page).locator(".bg-surface-recessed").first());
  await run(page).click();
  await expect(terminal(page).locator(".xterm-rows")).toContainText("two", { timeout: 10_000 });
  const below = await box(terminal(page));
  expect(below.x).toBe(card.x);
  expect(below.y).toBeGreaterThanOrEqual(card.bottom);
  expect(below.y - card.bottom).toBeLessThan(12);
  expect(await css(terminal(page), "border-radius")).toBe("10px");
  expect(await css(terminal(page), "border-top-color")).toBe(await paint(page, "var(--cl-line)"));
  // Not a word of it in the chat but the answer.
  await expect(answer(page)).toHaveText(/The command ended with 0 and said “one\s*two”\./, { timeout: 10_000 });
  await expect(page.getByText("[inline-terminal]")).toHaveCount(0);
  await expect(page.locator("#thread-detail-secondary-panel .xterm")).toHaveCount(0);
});

test("one can answer what the command asks, and run it again once the shell is gone", async ({ page, app, world }) => {
  await ask({ page, app, world });
  await run(page, 1).click();
  await expect(run(page, 1)).toBeDisabled();
  await expect(terminal(page, 1).locator(".xterm-rows")).toContainText("read name", { timeout: 10_000 });
  await terminal(page, 1).click();
  await page.keyboard.type("Ann");
  await page.keyboard.press("Enter");
  await expect(answer(page)).toContainText("ended with 3", { timeout: 10_000 });
  await expect(terminal(page, 1).locator(".xterm-rows")).toContainText("hi Ann");
  await expect(run(page, 1)).toBeEnabled({ timeout: 10_000 });
  await expect(run(page, 1)).toHaveAccessibleName(/^Run again: /);
  await expect(run(page, 1).locator('[data-icon="RotateCcw"]')).toBeVisible();
  // Letters typed in the terminal are not for the message box.
  await expect(page.locator("form[data-promptbox] .ProseMirror")).toHaveText("");
});

test("the result stays in the terminal if one wants so", async ({ page, app, world }) => {
  await world.set({ autoSendResult: false });
  await ask({ page, app, world });
  await run(page).click();
  await expect(terminal(page).locator(".xterm-rows")).toContainText("two", { timeout: 10_000 });
  await page.waitForTimeout(1_500);
  await expect(answer(page)).toContainText("Here it is:");
});

test("its icon opens the same session in the panel on the right", async ({ page, app, world }) => {
  await world.set({ autoSendResult: false });
  await ask({ page, app, world });
  await run(page).click();
  await expect(terminal(page).locator(".xterm-rows")).toContainText("two", { timeout: 10_000 });
  await terminal(page).getByRole("button", { name: "Open in the terminal panel" }).click();
  const panel = page.locator("#thread-detail-secondary-panel");
  await expect(panel.locator(".xterm").first()).toBeVisible({ timeout: 8_000 });
  await expect(panel).toContainText("echo one; echo two");
});

test("says so under the card when no terminal could be opened", async ({ page, app }) => {
  await page.route("**/api/v1/terminals**", (route) => route.fulfill({ status: 500, json: { code: "internal", message: "No terminals today" } }));
  await app.thread("commands");
  await run(page).click();
  await expect(fence(page).getByRole("alert")).toBeVisible();
  await expect(run(page)).toBeEnabled();
});

test("takes the colours of the dark", async ({ page, app, world }) => {
  await world.set({ autoSendResult: false });
  await app.dark();
  await ask({ page, app, world });
  await run(page).click();
  await expect(terminal(page).locator(".xterm-rows")).toContainText("two", { timeout: 10_000 });
  const card = await paint(page, "var(--card)");
  expect(await css(terminal(page), "background-color")).toBe(card);
  expect(await css(terminal(page).locator(".xterm-scrollable-element, .xterm-viewport"), "background-color")).toMatch(new RegExp(`${card.replace(/[()]/g, "\\$&")}|rgba\\(0, 0, 0, 0\\)`));
});
