import { box, expect, test } from "./fixtures.ts";
import { line, names, reply, reports } from "./told.ts";

test("on a phone one name is enough, the one that failed first, and rows are as wide as the chat", async ({ page, app }) => {
  await app.thread("team");
  await expect(line(page)).toHaveText("Reviewer 2 failed and 2 more · Worked for 2s");
  expect((await box(line(page))).height).toBeLessThanOrEqual(24);
  const edge = (await box(reply(page).locator("p").first())).x;
  expect((await box(line(page))).x).toBe(edge);
  await names(page).tap();
  await expect(reports(page)).toHaveCount(3);
  await expect(reports(page).locator("time")).toHaveCount(3);
  const first = reports(page).first();
  const [row, name, words, time] = [await box(first), await box(first.locator("strong")), await box(first.locator("span")), await box(first.locator("time"))];
  expect([row.x, name.x, words.x]).toEqual([edge, edge, edge]);
  expect(words.y).toBeGreaterThanOrEqual(name.bottom - 1);
  expect(Math.abs(time.right - words.right)).toBeLessThan(1);
  expect(time.centerY).toBeCloseTo(name.centerY, -1);
  expect(row.height).toBeGreaterThanOrEqual(44);
  expect(words.height).toBeLessThanOrEqual(46);
});

test("a tap on a report opens its thread", async ({ page, app, world }) => {
  await app.thread("lead");
  await names(page).tap();
  await expect(reports(page).locator("time")).toBeVisible();
  await reports(page).tap();
  await expect(page).toHaveURL(/msg=\d+/);
  expect(page.url()).not.toContain(world.threads.lead);
  await expect(page.locator('[data-message-column="assistant"]').first()).toContainText("No blockers.");
});
