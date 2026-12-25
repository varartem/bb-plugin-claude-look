import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, settled, test } from "./fixtures.ts";

const palette = (page: Page) => page.getByTestId("command-palette");
const tab = (page: Page, name: string) => palette(page).locator(".cl-palette-tabs button", { hasText: name });
const field = (page: Page) => palette(page).locator("[data-palette-input-band] input");
const rows = (page: Page) => palette(page).locator("[data-palette-results-clip] [role=option]");

async function open(page: Page, what: "Threads" | "Commands" = "Threads") {
  await page.keyboard.press("Meta+k");
  await expect(palette(page)).toBeVisible();
  if ((await tab(page, what).getAttribute("aria-pressed")) !== "true") await tab(page, what).click();
  await expect(tab(page, what)).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page).first()).toBeVisible();
  await settled(page);
}

test("looks like the search of Claude: wide, round, with a line under the field", async ({ page, app }) => {
  await app.home();
  await open(page);
  const at = await box(palette(page));
  expect(at.width).toBe(736);
  expect(at.centerX).toBe(720);
  expect(at.y).toBeCloseTo(900 * 0.16, 0);
  expect(await css(palette(page), "border-radius")).toBe("18px");
  expect(await css(palette(page), "font-family")).toMatch(SANS);
  expect(await css(field(page), "font-size")).toBe("15px");
  expect(await css(field(page), "font-weight")).toBe("380");
  expect(await css(field(page), "color", "::placeholder")).toBe(await paint(page, "var(--subtle-foreground)"));
  expect(await css(palette(page).locator("[data-palette-input-band]"), "border-bottom-color")).toBe(await paint(page, "var(--cl-line)"));
  await expect(palette(page).locator("[data-palette-mode-chip]"), "the tabs say it now").toBeHidden();
});

test("Threads and Commands are tabs, and typing goes on after a switch", async ({ page, app }) => {
  await app.home();
  await open(page);
  expect(await names(palette(page).locator(".cl-palette-tabs button"))).toEqual(["Threads", "Commands"]);
  expect((await box(tab(page, "Threads"))).height).toBe(30);
  expect(await css(tab(page, "Threads"), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
  await tab(page, "Commands").click();
  await expect(tab(page, "Commands")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Threads")).toHaveAttribute("aria-pressed", "false");
  await expect(field(page)).toBeFocused();
  await expect(palette(page).locator(".cl-palette-tabs")).toHaveCount(1);
  await expect(palette(page).locator(".cl-palette-keys")).toHaveCount(1);
  await tab(page, "Threads").click();
  await expect(tab(page, "Threads")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("migration");
  await expect(rows(page).first()).toContainText("migration");
});

test("a press on the tab one is on changes nothing", async ({ page, app }) => {
  await app.home();
  await open(page);
  await page.keyboard.type("release");
  await tab(page, "Threads").click();
  await expect(field(page)).toHaveValue("release");
  await expect(field(page)).toBeFocused();
});

test("a thread is one line of 40px: bubble, name, project and age in grey", async ({ page, app }) => {
  await app.home();
  await open(page);
  await page.keyboard.type("migrate every");
  const row = palette(page).locator("[role=group] > .flex", { hasText: "Migrate every suite" });
  expect((await box(row)).height).toBe(40);
  const name = row.locator(".bb-thread-title");
  const details = row.locator("[data-palette-thread-details]");
  expect((await box(name)).centerY).toBeCloseTo((await box(details)).centerY, 0);
  expect((await box(details)).x).toBeGreaterThanOrEqual((await box(name)).right - 0.5);
  expect(await css(details, "color")).toBe(await paint(page, "var(--subtle-foreground)"));
  await expect(details).toContainText("Shop");
  await expect(details.locator("[data-icon=Folder]")).toBeHidden();
  expect(await css(name, "font-size")).toBe("15px");
  const bubble = await row.locator("[role=option]").evaluate((option) => ({ width: getComputedStyle(option, "::before").width, mask: getComputedStyle(option, "::before").maskImage }));
  expect(bubble.width).toBe("17px");
  expect(bubble.mask).toContain("svg");
});

test("the row that Enter opens shows it", async ({ page, app }) => {
  await app.home();
  await open(page);
  const chosen = palette(page).locator("[role=group] > .bg-state-hover");
  await expect(chosen).toHaveCount(1);
  const key = await chosen.evaluate((row) => { const { content, width, height, borderRadius } = getComputedStyle(row, "::after"); return { content, width, height, borderRadius }; });
  expect(key).toEqual({ content: '""', width: "26px", height: "26px", borderRadius: "7px" });
  await page.keyboard.press("ArrowDown");
  await expect(chosen).toHaveCount(1);
  const name = (await chosen.locator(".bb-thread-title").innerText()).trim();
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(page.locator("header .bb-thread-title")).toHaveText(name);
});

test("found words are bold, not marked with a colour", async ({ page, app }) => {
  await app.home();
  await open(page);
  await page.keyboard.type("release");
  const found = palette(page).locator("mark, .font-semibold", { hasText: /release/i }).first();
  await expect(found).toBeVisible();
  expect(await css(found, "background-color")).toBe("rgba(0, 0, 0, 0)");
  expect(await css(found, "font-weight")).toBe("600");
});

test("the keys at the bottom say what they do here", async ({ page, app }) => {
  await app.home();
  await open(page);
  const keys = palette(page).locator(".cl-palette-keys");
  expect(await names(keys.locator("> span"))).toEqual(["Open\n↵", "Open in split\n⌘\n↵", "Commands\nEsc"].map((text) => expect.stringMatching(new RegExp(text.split("\n").join("\\s*")))));
  const at = await box(keys);
  const dialog = await box(palette(page));
  expect(at.height).toBe(45);
  expect(dialog.bottom - at.bottom).toBe(1);
  await tab(page, "Commands").click();
  await expect(keys.locator("> span").first()).toContainText("Run");
  await expect(keys.locator("> span").last()).toContainText("Close");
});

test("a command is a row like the others", async ({ page, app }) => {
  await app.home();
  await open(page, "Commands");
  const row = palette(page).locator("[data-palette-action-kind]").first();
  expect((await box(row)).height).toBe(40);
  expect(await css(row, "font-size")).toBe("15px");
  expect(await css(row, "border-radius")).toBe("8px");
});

test("the cross closes it from either tab", async ({ page, app }) => {
  await app.home();
  for (const what of ["Threads", "Commands"] as const) {
    await open(page, what);
    await palette(page).getByRole("button", { name: "Close", exact: true }).click();
    await expect(palette(page)).toBeHidden();
  }
});

test("Escape goes from the threads to the commands, then out", async ({ page, app }) => {
  await app.home();
  await open(page);
  await page.keyboard.press("Escape");
  await expect(tab(page, "Commands")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
});

test("Search threads of the sidebar opens it on the threads", async ({ page, app }) => {
  await app.home();
  await page.locator(".cl-nav > .cl-nav-row", { hasText: "More" }).click();
  await page.locator(".cl-nav-more").getByRole("button", { name: "Search threads" }).click();
  await expect(tab(page, "Threads")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page)).toBeFocused();
});

test("in the dark it is a lighter card", async ({ page, app }) => {
  await app.dark();
  await app.home();
  await open(page);
  expect(await css(palette(page), "background-color")).toBe("rgb(48, 48, 48)");
  expect(await css(tab(page, "Threads"), "background-color")).toBe("rgb(71, 71, 71)");
});
