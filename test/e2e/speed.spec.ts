import type { Page } from "@playwright/test";
import { expect, test, threadRow } from "./fixtures.ts";

/**
 * Counts, not times: a busy machine makes everything slow, but it does not make
 * Chrome restyle more elements. The rules that led to this are described in
 * test/unit/theme.test.ts.
 */
async function restyled(page: Page, act: () => Promise<void>): Promise<number> {
  const session = await page.context().newCDPSession(page);
  let elements = 0;
  session.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value as unknown as { name: string; args?: { elementCount?: number } }[]) {
      if (event.name === "UpdateLayoutTree") elements += event.args?.elementCount ?? 0;
    }
  });
  const isDone = new Promise((done) => session.once("Tracing.tracingComplete", done));
  await session.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["devtools.timeline"] } });
  await act();
  await session.send("Tracing.end");
  await isDone;
  await session.detach();
  return elements;
}

/** Takes every rule of the plugin and of its theme off the page. */
const undress = (page: Page) =>
  page.evaluate(() => {
    let gone = 0;
    for (const sheet of document.styleSheets) {
      if (!/cl-clay|\.cl-nav-row|\.cl-pop/.test([...sheet.cssRules].slice(0, 300).map((rule) => rule.cssText.slice(0, 200)).join(""))) continue;
      while (sheet.cssRules.length > 0) {
        sheet.deleteRule(0);
        gone += 1;
      }
    }
    return gone;
  });

test("opening a thread restyles hardly more than bb does without the look", async ({ page, app }) => {
  await app.home();
  const threads = ["Migrate every suite", "How to run the checks"];
  const visit = async () => {
    for (const title of [...threads, ...threads]) {
      await threadRow(page, title).click();
      await page.locator("[data-timeline-row-id]").first().waitFor();
      await page.waitForTimeout(250);
    }
  };
  await visit();
  const dressed = await restyled(page, visit);
  expect(await undress(page)).toBeGreaterThan(200);
  await visit();
  const bare = await restyled(page, visit);
  // It was fifteen times as much before those rules were rewritten.
  expect(dressed).toBeLessThan(bare * 1.6 + 200);
});
