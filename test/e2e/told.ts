import type { Page } from "@playwright/test";

/** The line about threads that finished, and what opens under it. */
export const line = (page: Page) => page.locator(".cl-told-line");
export const names = (page: Page) => line(page).locator("> button");
export const worked = (page: Page) => line(page).locator("> span > button");
export const reports = (page: Page) => page.locator(".cl-told-list > button");
export const reply = (page: Page) => page.locator('[data-message-column="assistant"]').last();
