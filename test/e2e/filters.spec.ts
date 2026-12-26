import type { Locator, Page } from "@playwright/test";
import { box, css, expect, names, paint, panel, SANS, settled, test, threadRow, type World } from "./fixtures.ts";

/** A thread at work, or one that asks something, for one test. */
async function start({ bb, project }: World, title: string, prompt: string) {
  const { threads } = bb.sdk;
  const { id: threadId } = await threads.spawn({ projectId: project, environment: { type: "project-default" }, providerId: "claude-code", title, prompt } as never);
  return { threadId, end: () => bb.cli("thread", "delete", threadId, "--yes") };
}
/** The filters above the thread list, and the lists they open in its place. */
const bar = (page: Page) => page.locator(".cl-filters");
const filter = (page: Page, name: string) => bar(page).getByRole("button", { name: new RegExp(`^${name}`) });
const list = (page: Page) => page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
const results = (page: Page) => page.locator(".cl-results");
const row = (page: Page, title: string) => results(page).locator(".cl-thread", { hasText: title });

test.beforeEach(({ app }) => app.home());

test("are five in one row, and All is on", async ({ page }) => {
  expect((await names(bar(page).getByRole("button"))).map((name) => name.replace(/\d+$/, "").trim())).toEqual(["All", "Recent", "Active", "Input", "Unread"]);
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "true");
  expect((await box(bar(page).getByRole("button").last())).right).toBeLessThan((await box(panel(page))).right);
  await expect(results(page)).toBeHidden();
});

test("one shows its threads in the place of the list, All brings that back", async ({ page }) => {
  await filter(page, "Unread").click();
  await expect(filter(page, "Unread")).toHaveAttribute("aria-pressed", "true");
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, "Things to remember")).toBeVisible();
  await expect(threadRow(page, "Migrate every suite")).toBeHidden();
  await filter(page, "All").click();
  await expect(threadRow(page, "Migrate every suite")).toBeVisible();
  await expect(results(page)).toBeHidden();
});

test("each picks the right threads, under the names of their sections, and counts them", async ({ page, world }) => {
  await world.bb.sdk.threads.markUnread({ threadId: world.threads.section });
  await page.reload();
  const busy = await start(world, "Busy one", "Keep working");
  const asking = await start(world, "Asking one", "Ask me");
  try {
    await filter(page, "Input").click();
    // The first thread of a bb also starts the agent, which takes its time on a busy machine.
    await expect(row(page, "Asking one")).toBeVisible({ timeout: 15_000 });
    await expect(row(page, "Busy one")).toHaveCount(0);
    await filter(page, "Active").click();
    await expect(row(page, "Busy one")).toBeVisible();
    await expect(row(page, "Asking one")).toHaveCount(0);
    await filter(page, "Unread").click();
    await expect(row(page, "Update the changelog")).toBeVisible();
    await expect(results(page).locator("section", { has: page.locator(".cl-thread", { hasText: "Update the changelog" }) }).locator("h3")).toHaveText("Work");
    for (const name of ["Active", "Input", "Unread"]) {
      await filter(page, name).click();
      await expect.poll(async () => (await filter(page, name).locator("span").innerText()) === String(await results(page).locator(".cl-thread").count())).toBe(true);
    }
    expect(await css(filter(page, "Unread").locator("span"), "font-size")).toBe("11px");
    await expect(filter(page, "Recent").locator("span")).toHaveCount(0);
  } finally {
    busy.end();
    asking.end();
  }
});

test("a thread leaves Unread, and its count, once it is read", async ({ page, world }) => {
  const { threads } = world.bb.sdk;
  const { threadId, end } = await start(world, "Fresh news", "ok");
  try {
    await threads.wait({ threadId, status: "idle", timeoutMs: 10_000 });
    await threads.markUnread({ threadId });
    await page.reload();
    await filter(page, "Unread").click();
    await expect(row(page, "Fresh news")).toBeVisible();
    const count = Number(await filter(page, "Unread").locator("span").innerText());
    await row(page, "Fresh news").click();
    await expect(row(page, "Fresh news")).toHaveCount(0);
    await expect(filter(page, "Unread").locator("span")).toHaveText(String(count - 1));
  } finally {
    end();
  }
});

test("an empty list says so", async ({ page }) => {
  await expect(filter(page, "Input").locator("span")).toHaveCount(0);
  await filter(page, "Input").click();
  await expect(results(page).getByRole("status")).toHaveText("Nothing waits for you");
  await expect(threadRow(page, "Migrate every suite")).toBeHidden();
});

test("Recent has every thread, the newest first, under days", async ({ page, world }) => {
  await filter(page, "Recent").click();
  await expect(results(page).locator(".cl-thread").first()).toBeVisible();
  const all = await world.bb.sdk.threads.list({} as never) as { id: string; updatedAt: number }[];
  await expect(results(page).locator(".cl-thread")).toHaveCount(all.length);
  const ids = await results(page).locator("[data-sidebar-thread-id]").evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.sidebarThreadId!));
  const times = ids.map((id) => all.find((thread) => thread.id === id)!.updatedAt);
  expect(times).toEqual([...times].sort((one, other) => other - one));
  await expect(results(page).locator("h3").first()).toHaveText("Today");
});

test("a group folds by its name", async ({ page }) => {
  await filter(page, "Unread").click();
  await results(page).locator("h3 button").first().click();
  await expect(row(page, "Things to remember")).toHaveCount(0);
  await expect(results(page).locator("h3 button").first()).toHaveAttribute("aria-expanded", "false");
});

test.describe("a row", () => {
  // By its id: another test may have left a thread of the same name.
  const one = (page: Page, world: World) => results(page).locator(".cl-thread", { has: page.locator(`[data-sidebar-thread-id="${world.threads.short}"]`) });

  test("looks as in the list", async ({ page }) => {
    const own = threadRow(page, "Things to remember");
    const look = async (target: typeof own) => ({
      height: (await box(target)).height,
      x: (await box(target)).x,
      width: (await box(target)).width,
      title: (await box(target.locator(".bb-thread-title"))).x,
      font: await css(target.locator(".bb-thread-title"), "font-size"),
      weight: await css(target.locator(".bb-thread-title"), "font-weight"),
      color: await css(target.locator(".bb-thread-title"), "color"),
      mark: await css(target.locator("[data-provider-logo]"), "color"),
      markSize: (await box(target.locator("[data-provider-logo]"))).width,
      markX: (await box(target.locator("[data-provider-logo]"))).x,
    });
    const before = await look(own);
    const dot = (await box(own.getByLabel(/unread/i))).centerX;
    await filter(page, "Unread").click();
    await expect(row(page, "Things to remember")).toBeVisible();
    expect(await look(row(page, "Things to remember"))).toEqual(before);
    expect(Math.abs((await box(row(page, "Things to remember").getByLabel(/unread/i))).centerX - dot)).toBeLessThan(1);
  });

  test("is as far from the next as in the list", async ({ page }) => {
    const step = async (rows: Locator) => (await box(rows.nth(1))).y - (await box(rows.nth(0))).y;
    const own = await step(panel(page).locator("[data-sidebar-visibility-group=threads] .group\\/thread-row"));
    await filter(page, "Recent").click();
    expect(await step(results(page).locator(".cl-thread"))).toBe(own);
  });

  test("opens its thread and stays marked", async ({ page, world }) => {
    await filter(page, "Recent").click();
    await one(page, world).click();
    await expect(page).toHaveURL(new RegExp(world.threads.short));
    await expect(one(page, world).locator("a")).toHaveAttribute("aria-current", "page");
    expect(await css(one(page, world), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
    await expect(filter(page, "Recent")).toHaveAttribute("aria-pressed", "true");
  });

  test("has bb's menu and buttons under the mouse", async ({ page, world }) => {
    await filter(page, "Recent").click();
    const buttons = one(page, world).locator(".cl-thread-buttons");
    expect(await css(buttons, "opacity")).toBe("0");
    await one(page, world).hover();
    await settled(page);
    expect(await css(buttons, "opacity")).toBe("1");
    expect(await css(one(page, world), "background-color")).toBe(await paint(page, "var(--cl-hover)"));
    await buttons.getByRole("button", { name: "Thread actions" }).click();
    await expect(page.getByRole("menuitem", { name: /Rename/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await one(page, world).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /Rename/ })).toBeVisible();
  });
});

test("have the font of the sections", async ({ page }) => {
  const title = page.locator("[data-sidebar=panel] [data-sidebar=group-label]");
  for (const name of ["font-size", "font-weight", "font-family", "color"]) expect(await css(filter(page, "Recent"), name), name).toBe(await css(title, name));
  expect(await css(filter(page, "Recent"), "font-family")).toMatch(SANS);
  expect(await css(filter(page, "All"), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
  expect((await box(filter(page, "All"))).height).toBe(28);
});

test("scroll up with the rows and then stay at the top, over the threads", async ({ page }) => {
  const top = (await box(list(page))).y;
  expect((await box(bar(page))).y).toBeGreaterThan(top + 100);
  await list(page).evaluate((element) => element.scrollTo(0, 400));
  expect((await box(bar(page))).y).toBe(top);
  expect((await box(bar(page))).height).toBe(40);
  expect(await css(bar(page), "background-color")).toBe(await paint(page, "var(--sidebar)"));
  const above = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".cl-filters"), [60, top + 20]);
  expect(above, "nothing lies over them").toBe(true);
});

test("the names of sections stop below them", async ({ page }) => {
  await list(page).evaluate((element) => element.scrollTo(0, 500));
  await page.waitForTimeout(200);
  const edge = (await box(bar(page))).bottom;
  const title = page.locator("[data-sidebar=group-label]", { hasText: "Threads" });
  expect((await box(title)).y).toBeGreaterThanOrEqual(edge - 1);
});

test("a filtered list starts below them too, also when the other one was scrolled away", async ({ page }) => {
  await list(page).evaluate((element) => element.scrollTo(0, 600));
  await filter(page, "Recent").click();
  const heading = results(page).locator("h3").first();
  await expect(heading).toBeVisible();
  const edge = (await box(bar(page))).bottom;
  expect((await box(heading)).y).toBeGreaterThanOrEqual(edge - 1);
  expect((await box(heading)).y).toBeLessThan(edge + 12);
  expect((await box(results(page).locator(".cl-thread").first())).y).toBeGreaterThanOrEqual((await box(heading)).bottom - 1);
  expect([await css(heading, "font-size"), await css(heading, "font-weight")]).toEqual(["12px", "500"]);
});

test("the chevron of a group is that of a section", async ({ page }) => {
  const look = async (icon: Locator) => [(await box(icon)).width, await css(icon, "color"), await css(icon.locator("path"), "stroke-width")];
  const own = await look(panel(page).locator('[data-sidebar=group-label] [data-icon="ChevronRight"]').first());
  await filter(page, "Recent").click();
  await expect(results(page).locator("h3").first()).toBeVisible();
  expect(await look(results(page).locator('h3 [data-icon="ChevronRight"]').first())).toEqual(own);
});

test("a filtered list cannot be scrolled sideways", async ({ page }) => {
  await filter(page, "Recent").click();
  await expect(results(page).locator(".cl-thread").first()).toBeVisible();
  expect(await list(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});
