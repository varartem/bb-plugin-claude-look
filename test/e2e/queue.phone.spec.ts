import type { Page } from "@playwright/test";
import { box, css, expect, paint, QUEUE, settled, test, type App, type World } from "./fixtures.ts";

const card = (page: Page) => page.getByRole("region", { name: "Queued messages" });
const title = (page: Page) => page.getByRole("button", { name: "Toggle queued messages" });
const rows = (page: Page) => page.locator("[data-queued-message-row]");

async function open(page: Page, app: App, world: World) {
  await app.thread((await world.queue()) as `thr_${string}`);
  if ((await title(page).getAttribute("aria-expanded")) !== "true") await title(page).tap();
  await expect(rows(page)).toHaveCount(QUEUE.length);
  await settled(page);
}

test("the queue is a card above the message box, with rows for a finger", async ({ page, app, world }) => {
  await open(page, app, world);
  const [queue, shell] = [await box(card(page)), await box(page.locator("form[data-promptbox]"))];
  expect([queue.x, queue.width]).toEqual([shell.x, shell.width]);
  expect(queue.bottom).toBeLessThan(shell.y);
  expect(await css(card(page), "background-color")).toBe(await css(page.locator("form[data-promptbox]"), "background-color"));
  expect(await css(rows(page).first().locator(".truncate"), "font-size")).toBe("16px");
  for (const row of await rows(page).all()) expect((await box(row)).height).toBeGreaterThanOrEqual(40);
  // The number of attachments gives way to "…"; it once stuck out beside it.
  await expect(rows(page).nth(1).locator("[data-queued-message-attachment]")).toHaveCSS("opacity", "0");
  await expect(rows(page).nth(1).getByRole("button", { name: /actions$/ })).toBeVisible();
});

test("the handle between the messages covers neither of them", async ({ page, app, world }) => {
  await open(page, app, world);
  const handle = await box(page.locator("[data-queued-message-group-divider] button"));
  expect(handle.y).toBeGreaterThanOrEqual((await box(rows(page).nth(0).locator(".truncate"))).bottom - 1);
  expect(handle.bottom).toBeLessThanOrEqual((await box(rows(page).nth(1).locator(".truncate"))).y + 1);
});

test("the time is changed in a sheet with large fields", async ({ page, app, world }) => {
  await open(page, app, world);
  await page.getByRole("button", { name: "Queued message 4 actions" }).tap();
  await page.getByRole("button", { name: /^Change when/ }).tap();
  const sheet = page.getByRole("dialog", { name: "Change send time" });
  await expect(sheet).toBeVisible();
  await settled(page);
  for (const field of [sheet.getByRole("combobox"), sheet.getByLabel("Date"), sheet.getByLabel("Time", { exact: true }), sheet.getByRole("button", { name: "Save" })]) {
    expect((await box(field)).height).toBe(44);
    expect(await css(field, "border-radius")).toBe("12px");
    expect(await css(field, "font-size"), "smaller, and the phone zooms in").toBe("16px");
  }
  await sheet.getByRole("combobox").tap();
  const chosen = page.getByRole("option", { name: "Custom date and time" });
  await expect(chosen).toBeVisible();
  expect(await css(chosen.locator("[data-icon=Check]"), "color")).toBe(await paint(page, "var(--cl-blue)"));
});
