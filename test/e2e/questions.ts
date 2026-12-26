import type { Page } from "@playwright/test";
import type { App, World } from "./fixtures.ts";

/** What the tests of the card with questions have in common on both screens. */
export const card = (page: Page) => page.locator("[data-thread-window] section[data-expanded]");
export const answer = (page: Page, name: string | RegExp) => card(page).locator("fieldset fieldset button[aria-pressed], [data-question-form] > div > fieldset button[aria-pressed]").filter({ hasText: name });
export const own = (page: Page) => answer(page, "Other");
export const step = (page: Page) => card(page).locator("[data-question-form] > :first-child > .shrink-0");

export async function askThree({ page, app, world }: { page: Page; app: App; world: World }) {
  const id = await world.start("Asks", "Ask three things");
  await app.thread(id);
  await card(page).locator("[data-question-form]").waitFor();
  // The plugin has taken the card over: from now on letters choose.
  await card(page).locator("[data-cl-recommended]").waitFor();
  // The list hears of the new thread a moment later.
  await page.locator('a[aria-label="Open Asks"]').first().waitFor({ state: "attached" });
  return id;
}

/** How far a scrollbar at the edge of this element is from crossing the round corner of the frame, at the top and at the bottom. */
export const cornerRoom = (page: Page, scroller: string, frame: string) =>
  page.locator(scroller).first().evaluate((element, selector) => {
    const outer = element.closest(selector)!;
    const [inside, around] = [element.getBoundingClientRect(), outer.getBoundingClientRect()];
    const radius = parseFloat(getComputedStyle(outer).borderTopRightRadius);
    const right = around.right - inside.right;
    /** Where the frame is at this height, from its right side. */
    const frameAt = (height: number) => (height >= radius ? 0 : radius - Math.sqrt(radius ** 2 - (radius - height) ** 2));
    return [inside.top - around.top, around.bottom - inside.bottom].map((height) => right - frameAt(height));
  }, frame);
