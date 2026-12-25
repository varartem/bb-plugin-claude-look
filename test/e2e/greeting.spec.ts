import type { Browser, Page } from "@playwright/test";
import { GREETINGS } from "../../src/greetings.ts";
import { expect, SHOWN_AT, test, type World } from "./fixtures.ts";

/** Without a greeting of one's own bb draws one from the list, every time it is opened. */
const greeting = (page: Page) => page.locator(".cl-greeting h1");
const plain = GREETINGS.filter((line) => !line.includes("{name}"));
const said = async (page: Page) => {
  await expect(greeting(page)).not.toHaveText("");
  return (await greeting(page).innerText()).trim();
};

/** A window of bb of its own, as after closing the app and opening it again. */
async function openBb(browser: Browser, world: World, storage?: Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: storage });
  const page = await context.newPage();
  await page.clock.setFixedTime(SHOWN_AT);
  await page.goto(world.bb.url);
  const line = await said(page);
  // What outlives a window: the local storage, not that of the session.
  const left = await context.storageState();
  await context.close();
  return { line, left };
}

test("without a name bb greets with a line that needs none", async ({ page, app, world }) => {
  await world.set({ greeting: "" });
  await app.home();
  const line = await said(page);
  expect(plain).toContain(line);
  expect(line).not.toMatch(/\{|undefined|null/);
});

test("the line stays while bb is open: after a reload, a thread and another screen", async ({ page, app, world }) => {
  await world.set({ greeting: "" });
  await app.home();
  const line = await said(page);
  for (let index = 0; index < 4; index += 1) {
    await page.reload();
    expect(await said(page)).toBe(line);
  }
  await app.thread("short");
  await page.locator(".cl-nav > .cl-nav-row", { hasText: "New thread" }).click();
  expect(await said(page)).toBe(line);
  await page.locator(".cl-nav > .cl-nav-row", { hasText: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.goBack();
  expect(await said(page)).toBe(line);
});

test("opened again bb says something else", async ({ browser, world }) => {
  await world.set({ greeting: "" });
  let { line, left } = await openBb(browser, world);
  for (let index = 0; index < 4; index += 1) {
    const next = await openBb(browser, world, left);
    expect(plain).toContain(next.line);
    expect(next.line, "never the same twice in a row").not.toBe(line);
    ({ line, left } = next);
  }
});

test("a line with a name says the name from the settings", async ({ page, app, world }) => {
  await world.set({ greeting: "", name: "  Sam " });
  await page.addInitScript(() => sessionStorage.setItem("claude-look:greeting", "Where to, {name}?"));
  await app.home();
  await expect(greeting(page)).toHaveText("Where to, Sam?");
});

test("when the name is changed or taken away the greeting follows at once", async ({ page, app, world }) => {
  await world.set({ greeting: "", name: "Sam" });
  await app.home();
  await said(page);
  await page.evaluate(() => sessionStorage.setItem("claude-look:greeting", "Think big, {name}."));
  await page.reload();
  await expect(greeting(page)).toHaveText("Think big, Sam.");
  await world.set({ name: "Maria" });
  await expect(greeting(page)).toHaveText("Think big, Maria.");
  await world.set({ name: "" });
  await expect(greeting(page)).not.toContainText("Maria");
  expect(plain).toContain(await said(page));
});

test("a greeting of one's own is said instead of the drawn ones", async ({ page, app, world }) => {
  await world.set({ greeting: "Back to work", name: "Sam" });
  await app.home();
  await expect(greeting(page)).toHaveText("Back to work");
  await world.set({ greeting: "   " });
  await expect(greeting(page), "only spaces count as none").not.toHaveText("Back to work");
  expect((await said(page)).length).toBeGreaterThan(5);
});

test("a line that is not in the list any more is drawn anew", async ({ page, app, world }) => {
  await world.set({ greeting: "" });
  await page.addInitScript(() => sessionStorage.setItem("claude-look:greeting", "A line of an older version"));
  await app.home();
  expect(plain).toContain(await said(page));
});
