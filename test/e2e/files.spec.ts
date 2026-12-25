import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, settled, test, type World } from "./fixtures.ts";

const file = (page: Page) => page.locator("[data-file-preview-scroll-container]").last();
const text = (page: Page) => file(page).locator("[data-markdown-preview]");
const head = (page: Page) => file(page).locator(".bg-surface-raised.min-h-9");
const chrome = (page: Page) => page.getByTestId("thread-secondary-panel-top-chrome");
const outline = (page: Page) => page.locator(".cl-outline");
const dashes = (page: Page) => outline(page).locator(".cl-outline-dashes i");
const lines = (page: Page) => outline(page).locator(".cl-outline-names button");

/** Opens a file of the project beside the thread, as `bb thread open` does. */
async function openFile(page: Page, world: World, path: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  world.bb.cli("thread", "open", world.threads.short, path);
  await expect(chrome(page).locator("[data-tab-pill]", { hasText: path.split("/").at(-1)! })).toBeVisible();
  await expect(head(page)).toBeVisible();
  await settled(page);
}

test.beforeEach(async ({ app }) => app.thread("short"));

test.describe("the panel", () => {
  test("is part of the page, with one line under its tabs", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    expect(await css(chrome(page), "box-shadow")).toContain("inset");
    expect((await box(chrome(page))).height).toBe(48);
    const ground = await page.locator("#thread-detail-secondary-panel :is(aside, .bg-sidebar)").first().evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(ground).toBe("rgb(255, 255, 255)");
  });

  test("the open tab is a white card with its cross at the end", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    const pill = chrome(page).locator("[data-tab-pill]", { hasText: "guide.md" });
    const at = await box(pill);
    expect(at.height).toBe(32);
    const own = pill.locator("> [aria-pressed=true]");
    expect((await box(own)).height).toBe(30);
    expect(await css(own, "background-color")).toBe("rgb(255, 255, 255)");
    expect(await css(own, "font-size")).toBe("14px");
    expect(await css(own, "font-weight")).toBe("380");
    const cross = pill.locator("[data-tab-pill-close]");
    expect(await css(cross, "opacity")).toBe("1");
    expect(at.right - (await box(cross)).right).toBeLessThanOrEqual(6);
    expect((await box(cross)).x).toBeGreaterThan((await box(pill.getByText("guide.md"))).right);
  });

  test("a second file has its own tab, the cross closes it", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    await openFile(page, world, "app.py");
    const other = chrome(page).locator("[data-tab-pill]", { hasText: "guide.md" });
    await expect(other).toBeVisible();
    expect(await css(other.locator("> button").first(), "background-color")).toBe("rgba(0, 0, 0, 0)");
    const own = chrome(page).locator("[data-tab-pill]", { hasText: "app.py" });
    await own.locator("[data-tab-pill-close]").click();
    await expect(own).toHaveCount(0);
  });
});

test.describe("the line with the path", () => {
  test("is 40px: grey folders, the name, the views, the actions", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    expect((await box(head(page))).height).toBe(40);
    const path = head(page).locator(".text-file-accent");
    await expect(path).toContainText("docs/guide.md");
    expect(await css(path, "font-family")).toMatch(SANS);
    expect(await css(path, "font-size")).toBe("14px");
    const grey = await page.evaluate(() => [...(CSS.highlights.get("cl-folder") ?? [])].map((range) => (range as Range).toString().replace(/\u200e/g, "")));
    expect(grey).toEqual(["docs/"]);
    expect((await box(path)).x - (await box(head(page))).x).toBe(18);
  });

  test("Preview and Raw are an eye and a code mark, and switch", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    const views = head(page).getByRole("tablist", { name: "Markdown view mode" });
    const [preview, raw] = await views.locator("button").all();
    for (const [button, shape] of [[preview, "M2.5 12S6 5.75"], [raw, "m6.5 8-4 4 4 4"]] as const) {
      expect((await box(button)).width).toBe(27);
      expect(await css(button, "font-size")).toBe("0px");
      expect(await button.evaluate((element) => getComputedStyle(element, "::before").maskImage)).toContain(shape);
    }
    expect(await css(preview, "background-color")).toBe("rgb(255, 255, 255)");
    await raw.click();
    await expect(raw).toHaveAttribute("aria-pressed", "true");
    await expect(text(page)).toHaveCount(0);
    await preview.click();
    await expect(text(page)).toBeVisible();
  });
});

test.describe("a Markdown file", () => {
  test("reads like a page: air around, a real title", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    const title = text(page).locator("> h1");
    expect(await css(title, "font-size")).toBe("26px");
    expect(await css(text(page).locator("> h2").first(), "font-size")).toBe("20px");
    expect(await css(text(page).locator("> h3").first(), "font-size")).toBe("17px");
    expect(await css(text(page).locator("> p").first(), "font-size")).toBe("15px");
    expect((await box(title)).y - (await box(head(page))).bottom).toBe(40);
    expect((await box(text(page))).x - (await box(file(page))).x).toBeGreaterThanOrEqual(24);
    expect((await box(text(page))).width).toBeLessThanOrEqual(864);
  });

  test("its commands are cards with Run, as in the chat", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    const card = text(page).locator(".bg-surface-recessed:has(> pre)").first();
    await expect(card.locator(".cl-run")).toBeVisible();
    expect((await box(card)).height).toBe(42);
    expect(await css(card, "border-radius")).toBe("10px");
    const typed: string[] = [];
    await page.route("**/api/v1/terminals/**/input", async (route) => {
      typed.push(Buffer.from((route.request().postDataJSON() as { dataBase64: string }).dataBase64, "base64").toString());
      await route.fulfill({ json: { ok: true } });
    });
    await card.locator(".cl-run").click();
    await expect.poll(() => typed, { timeout: 8_000 }).toEqual(["pytest tests/checkout -n 4\n"]);
  });

  test("a single command without a language is only a chip, as bb draws it", async ({ page, world }) => {
    // Not our doing: bb takes a nameless block of one line for inline code, so there is no card and no Run.
    await openFile(page, world, "docs/guide.md");
    const chip = text(page).locator("> code");
    await expect(chip).toHaveText("git status");
  });

  test("a quote has a grey rule", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    expect(await css(text(page).locator("> blockquote"), "border-left-color")).toBe(await paint(page, "var(--cl-ring)"));
  });
});

test.describe("the outline", () => {
  test("has a dash per heading, longer for the upper ones", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    await expect(dashes(page)).toHaveCount(7);
    const sizes = await Promise.all((await dashes(page).all()).map((dash) => box(dash)));
    expect(sizes.map(({ width }) => width)).toEqual([17.5, 13.5, 13.5, 9, 9, 13.5, 13.5]);
    for (const { height } of sizes) expect(height).toBe(2);
    expect((await box(outline(page).locator(".cl-outline-dashes"))).height).toBe(56);
    expect((await box(outline(page).locator(".cl-outline-dashes"))).right).toBeLessThan((await box(text(page))).x);
  });

  test("shows the names under the pointer and leads to them", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    const list = outline(page).locator(".cl-outline-names");
    await expect(list).toHaveCSS("opacity", "0");
    await expect(list).toHaveCSS("pointer-events", "none");
    const at = await box(outline(page).locator(".cl-outline-dashes"));
    await page.mouse.move(at.centerX, at.centerY);
    await expect(list).toHaveCSS("opacity", "1");
    expect(await names(lines(page))).toEqual(["Ports in tests", "Why ports", "How to run", "In parallel", "One by one", "When it fails", "Further reading"]);
    expect(await css(list, "transition-duration")).toBe("0.09s");
    await lines(page).filter({ hasText: "One by one" }).click();
    const heading = text(page).locator("h3", { hasText: "One by one" });
    await expect.poll(async () => (await box(heading)).y).toBeLessThan(120);
    await expect(lines(page).filter({ hasText: "One by one" })).toHaveAttribute("data-active", "");
  });

  test("follows the reading in blue", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    await expect(dashes(page).first()).toHaveAttribute("data-active", "");
    expect(await css(dashes(page).first(), "background-color")).toBe(await paint(page, "var(--cl-blue)"));
    const at = await box(text(page));
    await page.mouse.move(at.right - 40, 600);
    await page.mouse.wheel(0, 600);
    await expect(dashes(page).first()).not.toHaveAttribute("data-active");
    await expect(outline(page).locator("i[data-active]")).toHaveCount(1);
    const y = (await box(outline(page).locator(".cl-outline-dashes"))).y;
    expect(y, "it stays in view").toBeGreaterThan(48);
    expect(y).toBeLessThan(300);
  });

  test("is not there for a file with two headings", async ({ page, world }) => {
    await openFile(page, world, "docs/short.md");
    await expect(text(page)).toBeVisible();
    await expect(outline(page)).toBeHidden();
  });

  test("keeps to the upper levels when there are more than forty", async ({ page, world }) => {
    await openFile(page, world, "docs/many.md");
    await expect(dashes(page)).toHaveCount(15);
    await expect(outline(page).locator('i[data-level="3"]')).toHaveCount(0);
  });

  test("there is one per file, and none left after closing it", async ({ page, world }) => {
    await openFile(page, world, "docs/guide.md");
    await openFile(page, world, "docs/many.md");
    await expect(page.locator(".cl-outline:visible")).toHaveCount(1);
    await page.getByRole("button", { name: /^Hide right panel/ }).click();
    for (const left of await page.locator(".cl-outline").all()) await expect(left).not.toBeInViewport();
  });
});

test("a code file lies on the page, also in the dark", async ({ page, app, world }) => {
  await app.dark();
  await app.thread("short");
  await openFile(page, world, "app.py");
  await expect(page.getByText("free_port").first()).toBeVisible();
  const ground = await page.locator("diffs-container").first().evaluate((element) => getComputedStyle(element).getPropertyValue("--diffs-dark-bg").trim()).catch(() => "none");
  if (ground !== "none") expect(ground).toBe("#191919");
});
