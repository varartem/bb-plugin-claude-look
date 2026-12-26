import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SHOWN_AT, test } from "./fixtures.ts";

const rings = (page: Page) => page.locator(".cl-rings > button");
const card = (page: Page) => page.locator(".cl-limits-card");
const lines = (page: Page) => card(page).locator(".cl-limits > div");
const cover = (page: Page) => page.locator(".cl-meter-cover");
const hint = (page: Page) => page.locator(".cl-hint");
const meter = (page: Page) => page.locator('button[aria-label^="Context window"]');
const breakdown = (page: Page) => page.locator('[class~="@container/context-window"]');

const usage = (page: Page, providers: object[]) =>
  page.route("**/bb--provider-usage/rpc/getUsage", (route) => route.fulfill({ json: { ok: true, result: { machines: [{ id: "m", displayName: "m", status: "connected", error: null, providers }] } } }));
const plan = (providerId: string, windows: object[], status = "ok") => ({ id: providerId, providerId, displayName: providerId === "codex" ? "Codex" : "Claude Code", usage: { status, planLabel: "Max", windows } });

test.describe("plan limits as rings", () => {
  test("are always in sight: in a thread and on the New thread screen", async ({ page, app }) => {
    // The complaint: they were only inside of an opened thread.
    await app.home();
    await expect(rings(page).locator(".cl-ring")).toHaveCount(2);
    await app.thread("short");
    await expect(rings(page).locator(".cl-ring")).toHaveCount(2);
  });

  test("one per provider, filled by its fullest limit, with its mark inside", async ({ page, app }) => {
    await app.thread("short");
    await expect(rings(page)).toHaveAttribute("aria-label", "Plan limits: Claude 88%, Codex 97%");
    const arcs = await rings(page).locator("circle + circle").evaluateAll((list) => list.map((arc) => arc.getAttribute("stroke-dasharray")));
    expect(arcs).toEqual(["88 100", "97 100"]);
    for (const ring of await rings(page).locator(".cl-ring").all()) {
      const at = await box(ring);
      expect([at.width, at.height]).toEqual([22, 22]);
      const mark = await box(ring.locator("[data-provider-logo]"));
      expect([mark.width, mark.height]).toEqual([11, 11]);
      expect(mark.centerX).toBeCloseTo(at.centerX, 0);
      expect(mark.centerY).toBeCloseTo(at.centerY, 0);
    }
  });

  test("are yellow from 80% and red from 95%", async ({ page, app }) => {
    await app.thread("short");
    expect(await css(rings(page).locator(".cl-ring").first(), "color")).toBe("rgb(229, 165, 49)");
    expect(await css(rings(page).locator(".cl-ring").last(), "color")).toBe("rgb(208, 73, 61)");
  });

  test("are blue while there is enough, and empty at zero", async ({ page, app }) => {
    await usage(page, [plan("claude-code", [{ label: "Weekly limit", usedPercent: 40, resetsAt: null }]), plan("codex", [{ label: "Weekly limit", usedPercent: 0, resetsAt: null }])]);
    await app.thread("short");
    expect(await css(rings(page).locator(".cl-ring").first(), "color")).toBe(await paint(page, "var(--cl-blue)"));
    await expect(rings(page).locator(".cl-ring").last().locator("circle")).toHaveCount(1);
  });

  test("have no marks of the pace", async ({ page, app, world }) => {
    await world.set({ limitsPace: true });
    await app.thread("short");
    await expect(rings(page).locator("i")).toHaveCount(0);
  });

  test("leave no gap when bb has no numbers", async ({ page, app }) => {
    await usage(page, [plan("claude-code", [], "ok"), plan("codex", [], "unauthenticated")]);
    await app.thread("short");
    await page.waitForTimeout(300);
    await expect(page.locator(".cl-rings")).toHaveCount(0);
  });

  test("a provider that answers twice is shown once, odd numbers stay within 0 and 100", async ({ page, app }) => {
    await usage(page, [
      plan("claude-code", [{ label: "Weekly limit", usedPercent: 140.4, resetsAt: null }]),
      plan("claude-code", [{ label: "Weekly limit", usedPercent: 3, resetsAt: null }]),
      plan("codex", [{ label: "Weekly limit", usedPercent: -2, resetsAt: null }]),
    ]);
    await app.thread("short");
    await expect(rings(page)).toHaveAttribute("aria-label", "Plan limits: Claude 100%, Codex 0%");
  });

  test("are read anew every 30 seconds, but not in a hidden window", async ({ page, app }) => {
    const asked: boolean[] = [];
    let used = 40;
    await page.clock.install({ time: SHOWN_AT });
    await page.route("**/bb--provider-usage/rpc/getUsage", (route) => {
      const { force, providerIds } = route.request().postDataJSON() as { force: boolean; providerIds: string[] };
      // bb's own panel asks once as well, for all providers.
      if (providerIds.length) asked.push(force);
      return route.fulfill({ json: { ok: true, result: { machines: [{ id: "m", displayName: "m", status: "connected", error: null, providers: [plan("claude-code", [{ label: "Weekly limit", usedPercent: used, resetsAt: null }])] }] } } });
    });
    const hide = (isHidden: boolean) =>
      page.evaluate((isHidden) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
        document.dispatchEvent(new Event("visibilitychange"));
      }, isHidden);
    await app.thread("short");
    await expect(rings(page)).toHaveAttribute("aria-label", "Plan limits: Claude 40%");
    // The first is what bb remembers, for speed.
    expect(asked).toEqual([false]);
    used = 55;
    await page.clock.runFor(31_000);
    await expect(rings(page)).toHaveAttribute("aria-label", "Plan limits: Claude 55%");
    expect(asked).toEqual([false, true]);
    for (const count of [3, 4]) {
      await page.clock.runFor(30_000);
      await expect.poll(() => asked.length).toBe(count);
    }
    await hide(true);
    await page.clock.runFor(120_000);
    expect(asked.length).toBe(4);
    used = 70;
    await hide(false);
    await expect(rings(page)).toHaveAttribute("aria-label", "Plan limits: Claude 70%");
  });

  test("keep the message box working when the numbers fail", async ({ page, app }) => {
    await page.route("**/bb--provider-usage/rpc/getUsage", (route) => route.abort());
    await app.thread("short");
    await expect(page.locator(".cl-model-button")).toBeVisible();
    await expect(page.locator(".cl-rings")).toHaveCount(0);
  });
});

test.describe("the card of the limits", () => {
  test("opens under a resting pointer and goes when it leaves", async ({ page, app }) => {
    await app.thread("short");
    await rings(page).hover();
    await expect(card(page)).toBeVisible();
    const at = await box(card(page));
    expect(at.width).toBe(316);
    expect((await box(rings(page))).y - at.bottom).toBeCloseTo(6, 0);
    await card(page).hover();
    await page.waitForTimeout(350);
    await expect(card(page), "the pointer may go into it").toBeVisible();
    await page.mouse.move(600, 200);
    await expect(card(page)).toBeHidden();
  });

  test("opens at once for a click and for the keyboard", async ({ page, app }) => {
    await app.thread("short");
    await rings(page).focus();
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
    await expect(rings(page)).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeHidden();
  });

  test("does not open for a pointer that only passes by", async ({ page, app }) => {
    await app.thread("short");
    const at = await box(rings(page));
    await page.mouse.move(at.centerX, at.centerY);
    await page.mouse.move(600, 200);
    await page.waitForTimeout(300);
    await expect(card(page)).toBeHidden();
  });

  test("has every limit of both providers: name, bar, share, time", async ({ page, app }) => {
    await app.thread("short");
    await rings(page).hover();
    await expect(lines(page)).toHaveCount(5);
    expect(await names(card(page).locator("header"))).toEqual([expect.stringMatching(/Claude\s*Max 20x/), expect.stringMatching(/Codex\s*Pro/)]);
    expect((await names(lines(page))).map((line) => line.split(/\s*\n\s*/).join(" | "))).toEqual([
      "5 hours | 36% | 2h 30m",
      "Week | 62% | 2d 12h",
      "Fable | 88% | 2d 12h",
      "5 hours | 12% | 4h 0m",
      "Week | 97% | 20h 0m",
    ]);
    for (const line of await lines(page).all()) expect((await box(line)).height).toBe(24);
    const bars = await Promise.all((await lines(page).locator("progress").all()).map((bar) => box(bar)));
    for (const bar of bars) expect([bar.x, bar.width, bar.height]).toEqual([bars[0].x, bars[0].width, 5]);
    expect(await css(lines(page).nth(0), "color")).toBe(await paint(page, "var(--cl-blue)"));
    expect(await css(lines(page).nth(2), "color")).toBe("rgb(229, 165, 49)");
    expect(await css(lines(page).nth(4), "color")).toBe("rgb(208, 73, 61)");
    await expect(card(page).locator(".cl-key")).toHaveCount(0);
  });

  test("names are not cut", async ({ page, app }) => {
    await app.thread("short");
    await rings(page).hover();
    await expect(lines(page)).toHaveCount(5);
    const cut = await lines(page).locator("span:first-child").evaluateAll((list) => list.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent));
    expect(cut).toEqual([]);
  });

  test("with the pace on, a line says how much time has passed", async ({ page, app, world }) => {
    await world.set({ limitsPace: true });
    await app.thread("short");
    await rings(page).hover();
    const week = lines(page).nth(1);
    const mark = week.locator(".cl-meter i");
    await expect(mark).toBeVisible();
    // 60 of 168 hours are left.
    expect(await mark.evaluate((element) => parseFloat(element.style.getPropertyValue("--at")))).toBeCloseTo((1 - 60 / 168) * 100, 1);
    const at = await box(mark);
    expect([at.width, at.height]).toEqual([2, 11]);
    await expect(card(page).locator(".cl-key")).toContainText("Time passed");
  });

  test("with the pace on, a limit that will not last is yellow", async ({ page, app, world }) => {
    await world.set({ limitsPace: true });
    await usage(page, [plan("claude-code", [{ label: "Weekly limit", usedPercent: 60, resetsAt: "2026-03-07T12:30:40Z" }, { label: "Daily limit", usedPercent: 10, resetsAt: "2026-03-02T13:30:40Z" }])]);
    await app.thread("short");
    await rings(page).hover();
    await expect(lines(page).nth(0)).toHaveAttribute("data-level", "warning");
    await expect(lines(page).nth(1)).not.toHaveAttribute("data-level");
  });
});

test.describe("plan limits as bars", () => {
  test.beforeEach(async ({ world }) => world.set({ limitsStyle: "bars" }));

  test("one small bar per limit, in the same place as the rings", async ({ page, app }) => {
    await app.thread("short");
    await expect(rings(page).locator(".cl-ring")).toHaveCount(0);
    await expect(rings(page).locator(".cl-steps")).toHaveCount(2);
    const bars = rings(page).locator(".cl-column");
    await expect(bars).toHaveCount(5);
    const at = await box(bars.first());
    expect([at.width, at.height]).toEqual([4, 14]);
    const filled = await bars.evaluateAll((list) => list.map((bar) => (bar as HTMLElement).style.getPropertyValue("--used")));
    expect(filled, "a little is still seen").toEqual(["36%", "62%", "88%", "14%", "97%"]);
    expect((await box(rings(page))).right).toBeLessThanOrEqual((await box(page.locator(".cl-model-button"))).x);
  });

  test("the card has them upright, providers side by side", async ({ page, app }) => {
    await app.thread("short");
    await rings(page).hover();
    await expect(card(page)).toHaveAttribute("data-style", "bars");
    const columns = card(page).locator(".cl-column");
    await expect(columns).toHaveCount(5);
    const boxes = await Promise.all((await columns.all()).map((column) => box(column)));
    for (const [index, column] of boxes.entries()) {
      expect([column.width, column.height, column.y]).toEqual([26, 72, boxes[0].y]);
      if (index) expect(column.x).toBeGreaterThan(boxes[index - 1].right);
    }
    const fill = await columns.nth(1).evaluate((column) => parseFloat(getComputedStyle(column, "::before").height));
    expect(fill).toBeCloseTo(72 * 0.62, 0);
  });

  test("have marks of the pace when that is on", async ({ page, app, world }) => {
    await world.set({ limitsPace: true });
    await app.thread("short");
    await rings(page).hover();
    // Every limit has one, also those bb calls "Current session" and "Fable".
    await expect(card(page).locator(".cl-column > i")).toHaveCount(5);
  });
});

test.describe("the context", () => {
  test("is a bar of 24 by 10, filled as far as the context is", async ({ page, app }) => {
    await app.thread("rich");
    await expect(meter(page)).toHaveAttribute("aria-label", /42%/);
    const bar = meter(page).locator("svg");
    const at = await box(bar);
    expect([at.width, at.height]).toEqual([24, 10]);
    expect(await css(bar, "border-radius")).toBe("5px");
    expect(await css(bar, "color")).toBe(await paint(page, "var(--cl-blue)"));
    await expect(bar.locator("circle").first()).toBeHidden();
  });

  test("is yellow when it fills up", async ({ page, app }) => {
    await app.thread("filling");
    await expect(meter(page)).toHaveAttribute("aria-label", /85%/);
    expect(await css(meter(page).locator("svg"), "color")).toBe("rgb(240, 182, 67)");
  });

  test("is red when nearly full", async ({ page, app }) => {
    await app.thread("full");
    await expect(meter(page)).toHaveAttribute("aria-label", /96%/);
    expect(await css(meter(page).locator("svg"), "color")).toBe(await paint(page, "var(--destructive)"));
  });

  test("a resting pointer gets one short line, not a window", async ({ page, app }) => {
    // The complaints: the window was too large for that, and later there were two.
    await app.thread("rich");
    await cover(page).hover();
    await expect(hint(page)).toBeVisible();
    await expect(hint(page)).toHaveText("Context 84K / 200K (42%)");
    await page.waitForTimeout(400);
    await expect(breakdown(page)).toHaveCount(0);
    expect((await box(hint(page))).height).toBe(28);
    expect(await css(hint(page), "background-color")).toBe("rgb(11, 11, 11)");
    expect((await box(meter(page))).y - (await box(hint(page))).bottom).toBeCloseTo(6, 0);
    await page.mouse.move(600, 300);
    await expect(hint(page)).toBeHidden();
  });

  test("a click opens the whole breakdown at once, without the hint", async ({ page, app }) => {
    await app.thread("rich");
    await cover(page).hover();
    await cover(page).click();
    await expect(breakdown(page)).toBeVisible();
    await expect(breakdown(page).getByText("System tools")).toBeVisible();
    await expect(breakdown(page).getByText("Messages")).toBeVisible();
    await expect(breakdown(page).getByRole("button", { name: /details/i })).toBeHidden();
    await expect(hint(page)).toBeHidden();
    expect(await css(breakdown(page), "border-radius")).toBe("14px");
    expect(await css(breakdown(page).locator(".text-xs"), "font-size")).toBe("13px");
  });

  test("a second click closes it", async ({ page, app }) => {
    await app.thread("rich");
    await cover(page).click();
    await expect(breakdown(page)).toBeVisible();
    await cover(page).click();
    await expect(breakdown(page)).toBeHidden();
    await cover(page).click();
    await expect(breakdown(page)).toBeVisible();
    await page.mouse.click(700, 250);
    await expect(breakdown(page)).toBeHidden();
  });

  test("the button lies exactly over the bar", async ({ page, app }) => {
    await app.thread("rich");
    const over = await box(cover(page));
    const under = await box(meter(page));
    expect(over.centerX).toBeCloseTo(under.centerX, 0);
    expect(over.centerY).toBeCloseTo(under.centerY, 0);
    expect([over.width, over.height]).toEqual([32, 24]);
  });

  test("the hint still has the share when the numbers do not come", async ({ page, app }) => {
    await page.route("**/api/v1/threads/*/context", (route) => route.fulfill({ status: 500, body: "" }));
    await app.thread("rich");
    await cover(page).hover();
    await expect(hint(page)).toHaveText("Context 42%");
  });
});
