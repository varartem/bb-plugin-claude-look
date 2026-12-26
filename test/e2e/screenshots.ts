import type { Page } from "@playwright/test";
import { join } from "node:path";
import { ROOT } from "../stand/bb.ts";
import { expect, test, type App, type World } from "./fixtures.ts";
import { answer, card } from "./questions.ts";

/** Pictures of the real plugin in a real bb, with made-up threads. */
type Stage = { page: Page; app: App; world: World };

/** In the project's own folder, so that no line tells of a worktree being made. */
async function begin({ world }: Stage, title: string, prompt: string, parent?: string) {
  const { bb, dir, project } = world;
  const [machine] = await bb.sdk.hosts.list();
  const args = ["thread", "spawn", "--project", project, "--environment", join(dir, "shop"), "--machine", machine.id, "--provider", "claude-code", "--model", "opus", "--reasoning-level", "high", "--title", title, "--prompt", prompt, "--json", ...(parent ? ["--parent-thread", parent] : [])];
  return (JSON.parse(bb.cli(...args)) as { id: string }).id as `thr_${string}`;
}
async function take(page: Page, name: string) {
  // The app that opens the folder is that of this machine.
  await page.addStyleTag({ content: "[data-thread-header-workflow-actions] { visibility: hidden !important; } * { caret-color: transparent !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(ROOT, "screenshots", `${name}.png`) });
}
const toTop = async (page: Page) => {
  await page.mouse.move(800, 400);
  await page.mouse.wheel(0, -20_000);
  await page.waitForTimeout(300);
};

test.describe.configure({ mode: "serial", timeout: 60_000 });

test("thread", async ({ page, app, world }) => {
  world.folders([{ id: "job", name: "Release", sections: [`section:${world.sections.work}`, `section:${world.sections.empty}`] }]);
  const id = await begin({ page, app, world }, "Flaky checkout test", "Why is the checkout test flaky? Start with `conftest.py`.");
  await app.thread(id);
  await expect(page.getByText("Shall I move their ports")).toBeVisible({ timeout: 15_000 });
  await world.bb.sdk.threads.markRead({ threadId: id });
  await toTop(page);
  await page.mouse.move(1275, 60);
  await take(page, "thread");
  await page.locator(".cl-rings > button").hover();
  await take(page, "limits");
});

test("terminal", async ({ page, app, world }) => {
  await app.thread(await begin({ page, app, world }, "Port 8080", "Is port 8080 free on this machine?"));
  await page.locator(".cl-run").first().click();
  await expect(page.getByText("You can run the whole suite.")).toBeVisible({ timeout: 15_000 });
  await page.mouse.move(1275, 60);
  await take(page, "terminal");
});

test("questions", async ({ page, app, world }) => {
  await app.thread(await begin({ page, app, world }, "Order events", "Send events about orders to the delivery service."));
  await answer(page, "Celery").click();
  await answer(page, "A new order").click();
  await answer(page, "A refund").click();
  await expect(card(page)).toContainText("2 of 3");
  await page.mouse.move(1275, 60);
  await take(page, "questions");
});

test("children", async ({ page, app, world }) => {
  await app.dark();
  const parent = await begin({ page, app, world }, "Release 2.4", "Get the release reviewed before Friday.");
  await app.thread(parent);
  await expect(page.getByText("I will come back")).toBeVisible();
  for (const [name, prompt] of [["Reviewer 1", "Review it"], ["Reviewer 2", "Break off"], ["Developer", "Review last"]]) await begin({ page, app, world }, name, prompt, parent);
  await page.locator(".cl-told-line > button").click({ timeout: 20_000 });
  await expect(page.locator(".cl-told-line")).toContainText("Worked for", { timeout: 10_000 });
  await expect(page.locator(".cl-told-list time")).toHaveCount(3);
  await page.mouse.move(1275, 60);
  await take(page, "children");
});
