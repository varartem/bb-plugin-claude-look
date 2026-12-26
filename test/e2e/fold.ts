import type { Page } from "@playwright/test";

export const form = (page: Page) => page.locator("[data-follow-up-composer] form[data-promptbox]");
export const editor = (page: Page) => form(page).locator(".ProseMirror");
export const fold = (page: Page) => form(page).locator(".cl-fold");
export const lines = (count: number) => Array.from({ length: count }, (_, index) => `Line ${index + 1} of the message`).join("\n");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
export async function attach(page: Page, count: number) {
  await form(page).locator("input[type=file]").setInputFiles(Array.from({ length: count }, (_, index) => ({ name: `shot${index}.png`, mimeType: "image/png", buffer: PNG })));
  await page.waitForFunction((wanted) => document.querySelectorAll('[data-follow-up-composer] button[aria-label^="Remove"]').length === wanted, count);
}
