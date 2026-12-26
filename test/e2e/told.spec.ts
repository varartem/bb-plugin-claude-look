import { box, css, expect, test } from "./fixtures.ts";
import { line, names, reply, reports, worked } from "./told.ts";

test.describe("one child has finished", () => {
  test.beforeEach(async ({ app }) => app.thread("lead"));

  test("there is one quiet line, and nothing is said twice", async ({ page }) => {
    // The complaint: "Reviewer 1 finished", and below it "Reviewer 1 completed:…".
    await expect(line(page)).toHaveText("Reviewer 1 · Worked for 2s");
    await expect(page.getByText("Reviewer 1")).toHaveCount(1 + 2);
    await expect(page.getByText("finished", { exact: true })).toBeHidden();
    await expect(page.getByText("completed:")).toBeHidden();
    await expect(page.getByText(/^Worked for/).filter({ visible: true })).toHaveCount(1);
    await expect(reports(page)).toHaveCount(0);
    expect((await box(line(page))).height).toBe(20);
    expect([await css(line(page), "font-size"), await css(names(page), "color")]).toEqual(["14px", "rgb(118, 118, 118)"]);
    // As far from the answer as "Worked for" is everywhere, and on its edge.
    const [at, answer] = [await box(line(page)), await box(reply(page).locator("p").first())];
    expect(at.x).toBe(answer.x);
    expect(answer.y - at.bottom).toBeLessThanOrEqual(14);
  });

  test("its name opens two lines of the report, however long that is, and the time it took", async ({ page }) => {
    await names(page).click();
    await expect(names(page)).toHaveAttribute("aria-expanded", "true");
    await expect(reports(page)).toHaveCount(1);
    // Only what stands before the first heading, as plain words. The name is in the line already.
    await expect(reports(page)).toHaveText("No blockers. Two small remarks: old orders may still be announced as new, and a comment in orders.py says more than is true.2 sec");
    expect((await box(reports(page))).height).toBeLessThanOrEqual(54);
    await names(page).click();
    await expect(reports(page)).toHaveCount(0);
  });

  test("Worked for still opens the steps of the parent, below", async ({ page }) => {
    const before = await box(reply(page));
    await worked(page).click();
    const step = page.getByText("git log --oneline -3");
    await expect(step).toBeVisible();
    await expect(worked(page)).toHaveAttribute("aria-expanded", "true");
    expect((await box(step)).y).toBeGreaterThan((await box(line(page))).bottom);
    await worked(page).click();
    await expect(step).toBeHidden();
    await expect.poll(async () => (await box(reply(page))).y).toBe(before.y);
  });

  test("a report leads to the very message in its thread", async ({ page, world }) => {
    await names(page).click();
    await expect(reports(page).locator("time")).toBeVisible();
    await reports(page).click();
    await expect(page).toHaveURL(/\/threads\/thr_\w+#msg=\d+$/);
    expect(page.url()).not.toContain(world.threads.lead);
    const report = page.locator('[data-message-column="assistant"]').first();
    await expect(report).toContainText("No blockers.");
    // The report is longer than the window, and one sees its beginning.
    await expect.poll(async () => (await box(report)).y).toBeGreaterThan(40);
    expect((await box(report)).height).toBeGreaterThan(700);
    await page.goBack();
    await expect(line(page)).toBeVisible();
  });
});

test.describe("three have finished at once", () => {
  test.beforeEach(async ({ app }) => app.thread("team"));

  test("all are named, and why one failed is told without asking", async ({ page }) => {
    await expect(line(page)).toContainText("Reviewer 2 failed");
    for (const name of ["Reviewer 1", "Developer"]) await expect(names(page)).toContainText(name);
    await expect(page.getByText("3 threads updated")).toBeHidden();
    await expect(page.getByText("Child thread updates:")).toBeHidden();
    const failed = names(page).locator('[data-outcome="failed"]');
    expect(await css(failed, "color")).toBe("rgb(179, 38, 30)");
    await expect(reports(page)).toHaveCount(1);
    await expect(reports(page)).toHaveText(/^Reviewer 2The quota of the provider is used up until 21:40\.\d sec$/);
    await expect(names(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("each has a row of its own: the name, two lines, the time", async ({ page }) => {
    // The complaint: they looked like one quotation.
    await names(page).click();
    await expect(reports(page)).toHaveCount(3);
    await expect(reports(page).locator("time")).toHaveText([/^\d sec$/, /^\d sec$/, /^\d sec$/]);
    const rows = await reports(page).evaluateAll((all) => all.map((row) => [...row.children].map((part) => { const { left, right, top } = part.getBoundingClientRect(); return { left, right, top }; })));
    for (const [name, words, time] of rows) {
      expect(name.right).toBeLessThan(words.left);
      expect(words.right).toBeLessThan(time.left);
      expect(words.left).toBe(rows[0][1].left);
      expect(time.right).toBe(rows[0][2].right);
      expect(Math.abs(name.top - words.top)).toBeLessThan(2);
    }
    expect(rows[0][0].left).toBe((await box(line(page))).x);
    expect((await box(reports(page).first())).height).toBeLessThanOrEqual(54);
    // No arrow, a ground under the pointer.
    await expect(reports(page).locator("svg, i")).toHaveCount(0);
    await reports(page).first().hover();
    await expect(reports(page).first()).toHaveCSS("background-color", "rgb(242, 242, 242)");
    await names(page).click();
    await expect(reports(page)).toHaveCount(1);
  });
});

test("while the parent is still at it the names stand alone, then the line is whole; a deleted thread leads nowhere", async ({ page, app, world }) => {
  test.setTimeout(45_000);
  const parent = await world.start("Leads", "ok");
  await app.thread(parent);
  await expect(page.getByText("Done.")).toBeVisible();
  const child = await world.start("Reviewer 7", "Review it", parent);
  await expect(line(page)).toHaveText("Reviewer 7", { timeout: 12_000 });
  await expect(page.getByText("git log --oneline -3")).toBeVisible();
  await expect(line(page)).toHaveText("Reviewer 7 · Worked for 2s", { timeout: 8_000 });
  await expect(page.locator(".cl-told")).toHaveCount(1);

  world.bb.cli("thread", "delete", child, "--yes");
  await app.thread(parent);
  await names(page).click();
  // Its words came with the message of bb.
  await expect(reports(page)).toContainText("No blockers.");
  await expect(reports(page)).toBeDisabled();
});

test("messages of bb about anything else stay as they are", async ({ page, app }) => {
  await app.thread("rich");
  await expect(page.getByRole("button", { name: /^Worked for/ })).toBeVisible();
  await expect(page.locator(".cl-told, [data-cl-told]")).toHaveCount(0);
});
