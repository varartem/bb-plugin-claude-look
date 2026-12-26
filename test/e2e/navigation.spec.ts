import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, settled, shapeOf, test, withUpdate } from "./fixtures.ts";

const rows = (page: Page) => page.locator(".cl-nav > .cl-nav-row");
const row = (page: Page, name: string) => page.locator(".cl-nav > .cl-nav-row", { hasText: name });
const more = (page: Page) => page.locator(".cl-nav-more");
const editor = (page: Page) => page.locator(".cl-edit");
const toggle = (page: Page, name: string) => editor(page).getByRole("switch", { name });

const START = ["New thread", "Settings", "Plugins", "Skills", "Automations", "More"];

async function customize(page: Page) {
  await row(page, "More").click();
  await more(page).getByRole("button", { name: "Customize" }).click();
  await expect(editor(page)).toBeVisible();
}

test.afterEach(({ world }) => {
  world.rpc("claude-look", "setNavigationLayout", { order: [], hidden: [] });
  for (const key of ["sidebar.visiblePluginPanels", "sidebar.pluginPanelOrder"]) world.bb.cli("settings", "ui", "reset", key);
});

test.describe("rows at the top of the sidebar", () => {
  test("Settings follow New thread, More closes the list", async ({ page, app }) => {
    await app.home();
    expect(await names(rows(page).locator(".cl-nav-label"))).toEqual(START);
  });

  test("are 32px tall, 2px apart, with 16px icons on one line", async ({ page, app }) => {
    await app.home();
    const boxes = await Promise.all((await rows(page).all()).map((item) => box(item)));
    for (const [index, { height, y, x }] of boxes.entries()) {
      expect(height).toBe(32);
      expect(x).toBe(boxes[0].x);
      if (index) expect(y - boxes[index - 1].bottom).toBe(2);
    }
    for (const item of await rows(page).all()) {
      const icon = await box(item.locator("svg"));
      const own = await box(item);
      expect([icon.width, icon.height]).toEqual([16, 16]);
      expect(icon.x - own.x).toBe(8);
      expect(icon.centerY).toBe(own.centerY);
      expect((await box(item.locator(".cl-nav-label"))).x - icon.right).toBe(10);
      expect(await css(item, "font-size")).toBe("14px");
      expect(await css(item, "border-radius")).toBe("8px");
    }
  });

  test("line up with the threads below", async ({ page, app }) => {
    await app.home();
    const own = await box(rows(page));
    const thread = await box(page.locator("[data-sidebar=panel] .group\\/thread-row"));
    expect([own.x, own.right]).toEqual([thread.x, thread.right]);
  });

  test("New thread has a plus, the others have their own icons", async ({ page, app }) => {
    await app.home();
    const icons = await rows(page).locator("svg").evaluateAll((list) => list.map((icon) => icon.getAttribute("data-icon")));
    expect(icons).toEqual(["Plus", "Settings", "Plug02", "Zap", "Repeat", "MoreHorizontal"]);
    expect(await shapeOf(row(page, "New thread").locator("svg"))).toContain("M 12 2.8 V 21.2 M 2.8 12 H 21.2".slice(0, 6));
  });

  test("scroll away together with the threads", async ({ page, app }) => {
    await app.home();
    const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
    const before = await box(row(page, "New thread"));
    const thread = page.locator("[data-sidebar=panel] .group\\/thread-row").nth(1);
    const threadBefore = await box(thread);
    await list.evaluate((element) => element.scrollBy(0, 120));
    expect((await box(row(page, "New thread"))).y).toBe(before.y - 120);
    expect((await box(thread)).y).toBe(threadBefore.y - 120);
  });

  test("show where one is, and what the pointer is on", async ({ page, app }) => {
    await app.home();
    await expect(row(page, "New thread")).toHaveAttribute("aria-current", "page");
    expect(await css(row(page, "New thread"), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
    await row(page, "Skills").hover();
    expect(await css(row(page, "Skills"), "background-color")).toBe(await paint(page, "var(--cl-hover)"));
    expect(await css(row(page, "Plugins"), "background-color")).toBe("rgba(0, 0, 0, 0)");
    await app.thread("short");
    await expect(row(page, "New thread")).not.toHaveAttribute("aria-current");
  });

  test("lead to their screens", async ({ page, app }) => {
    await app.thread("short");
    await row(page, "Settings").click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.goBack();
    await row(page, "New thread").click();
    await expect(page).toHaveURL((url) => url.pathname === "/" || url.pathname.startsWith("/new") || url.pathname.startsWith("/projects"));
    await expect(page.locator(".cl-greeting h1")).toBeVisible();
    await row(page, "Skills").click();
    await expect(page).toHaveURL(/skills/);
    await expect(row(page, "Skills")).toHaveAttribute("aria-current", "page");
  });

  test("a click with ⌘ opens beside the thread", async ({ page, app }) => {
    await app.thread("short");
    await expect(page.locator("[data-thread-window]")).toHaveCount(1);
    await row(page, "New thread").click({ modifiers: ["Meta"] });
    await expect(page.locator("[data-app-composer]")).toHaveCount(2);
    await expect(page.locator(".cl-greeting h1")).toBeVisible();
    await expect(page.locator("[data-follow-up-composer]")).toBeVisible();
  });

  test("show a ring for the keyboard, none for the mouse", async ({ page, app }) => {
    await app.home();
    await row(page, "Settings").focus();
    await page.keyboard.press("Tab");
    await expect(row(page, "Plugins")).toBeFocused();
    expect(await css(row(page, "Plugins"), "outline-style")).toBe("solid");
    expect(await css(row(page, "Plugins"), "outline-width")).toBe("2px");
    expect(await css(row(page, "Plugins"), "outline-color")).toBe(await paint(page, "var(--ring)"));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/plugins/);
  });

  test("the bottom bar is gone, and its buttons are under More", async ({ page, app }) => {
    // The complaint: a strip below the list, though all that bb puts there has a place elsewhere.
    await app.home();
    await expect(page.locator("[data-sidebar=footer]")).toBeHidden();
    const list = await box(page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]"));
    expect(list.bottom).toBe(900);
    await row(page, "More").click();
    await expect(more(page).locator(".cl-nav-label")).toHaveText(["Search threads", "Mobile apps", "Report a bug", "New folder", "Customize"]);
    // bb opens a page of its site. Nothing of a test goes there.
    await page.evaluate(() => {
      window.open = (url) => ((document.body.dataset.opened = String(url)), null);
    });
    await more(page).getByRole("button", { name: "Report a bug" }).click();
    await expect(more(page)).toBeHidden();
    await expect(page.locator("body")).toHaveAttribute("data-opened", /^https:/);
    await row(page, "More").click();
    await more(page).getByRole("button", { name: "Mobile apps" }).click();
    await expect(page).toHaveURL(/mobile/);
  });

  test("a button that was hidden in bb is not under More either", async ({ page, app, world }) => {
    world.prefer("sidebar.hiddenFooterItems", ["builtin:report-bug"]);
    await app.home();
    await expect(page.locator("[data-sidebar=footer]")).toBeHidden();
    await row(page, "More").click();
    await expect(more(page).locator(".cl-nav-label")).toHaveText(["Search threads", "Mobile apps", "New folder", "Customize"]);
  });

  test("the bottom bar stays for what other plugins put there, without the doubles", async ({ page, app }) => {
    await app.home();
    await page.locator('[data-footer-item="builtin:mobile"]').evaluate((item) => {
      const other = item.cloneNode(true) as HTMLElement;
      other.dataset.footerItem = "plugin:other/thing";
      item.after(other);
    });
    await expect(page.locator("[data-sidebar=footer]")).toBeVisible();
    await expect(page.locator('[data-footer-item="plugin:other/thing"]')).toBeVisible();
    for (const id of ["settings", "mobile", "report-bug"]) await expect(page.locator(`[data-footer-item="builtin:${id}"]`)).toBeHidden();
  });

  test("while ⌘ is held they show their shortcuts", async ({ page, app }) => {
    await app.home();
    await expect(rows(page).locator("kbd")).toHaveCount(0);
    await page.keyboard.down("Meta");
    await expect(row(page, "Settings").locator("kbd")).toHaveText("⌘,");
    await expect(row(page, "New thread").locator("kbd")).toBeVisible();
    await page.keyboard.up("Meta");
    await expect(rows(page).locator("kbd")).toHaveCount(0);
  });
});

test.describe("More", () => {
  test("opens beside its row and holds the hidden rows", async ({ page, app }) => {
    await app.home();
    await row(page, "More").click();
    await expect(more(page)).toBeVisible();
    await expect(row(page, "More")).toHaveAttribute("aria-expanded", "true");
    const own = await box(row(page, "More"));
    const menu = await box(more(page));
    expect(menu.x).toBeCloseTo(own.right + 6, 0);
    expect(menu.y).toBeCloseTo(own.y - 6, 0);
    expect(menu.width).toBe(248);
    expect(await names(more(page).locator(".cl-nav-label"))).toContain("Search threads");
    expect((await names(more(page).locator(".cl-nav-label"))).at(-1)).toBe("Customize");
    expect((await box(more(page).locator(".cl-nav-row"))).height).toBe(28);
  });

  test("stays in the window when it is low", async ({ page, app }) => {
    await page.setViewportSize({ width: 1200, height: 420 });
    await app.home();
    await customize(page);
    const menu = await box(more(page));
    expect(menu.y).toBeGreaterThanOrEqual(8);
    expect(menu.bottom).toBeLessThanOrEqual(420 - 8);
  });

  test("closes on Escape, on a press beside it and after a row was used", async ({ page, app }) => {
    await app.home();
    await row(page, "More").click();
    await page.keyboard.press("Escape");
    await expect(more(page)).toBeHidden();
    await row(page, "More").click();
    await page.mouse.click(900, 200);
    await expect(more(page)).toBeHidden();
    await row(page, "More").click();
    await more(page).getByRole("button", { name: "Search threads" }).click();
    await expect(more(page)).toBeHidden();
    await expect(page.locator("[data-testid=command-palette]")).toBeVisible();
  });
});

test.describe("Customize", () => {
  test("lists every row but New thread, with a switch each", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const labels = await names(editor(page).locator(".cl-item-label"));
    expect(labels.slice(0, 3)).toEqual(["Settings", "Available updates", "Search threads"]);
    expect(labels).toEqual(expect.arrayContaining(["Plugins", "Skills", "Automations"]));
    expect(labels).not.toContain("New thread");
    await expect(toggle(page, "Settings")).toBeChecked();
    await expect(toggle(page, "Search threads")).not.toBeChecked();
    expect((await box(toggle(page, "Settings"))).height).toBe(34);
    expect(await css(toggle(page, "Search threads").locator("svg"), "opacity")).toBe("0.5");
    expect(await css(toggle(page, "Settings").locator("svg"), "opacity")).toBe("1");
  });

  test("Search threads turns on and off in the sidebar at once", async ({ page, app }) => {
    await app.home();
    await customize(page);
    await toggle(page, "Search threads").click();
    await expect(row(page, "Search threads")).toBeVisible();
    await expect(toggle(page, "Search threads")).toBeChecked();
    await expect(editor(page), "the editor stays open").toBeVisible();
    await toggle(page, "Search threads").click();
    await expect(row(page, "Search threads")).toHaveCount(0);
    await expect(toggle(page, "Search threads")).not.toBeChecked();
  });

  test("Settings can be hidden, and are then under More", async ({ page, app }) => {
    await app.home();
    await customize(page);
    await toggle(page, "Settings").click();
    await expect(row(page, "Settings")).toHaveCount(0);
    await more(page).getByRole("button", { name: "Done" }).click();
    await expect(more(page)).toBeHidden();
    await row(page, "More").click();
    await expect(editor(page), "it opens on the list again").toHaveCount(0);
    await more(page).getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("the choice is still there after a reload, from the first frame", async ({ page, app }) => {
    await app.home();
    await customize(page);
    await toggle(page, "Settings").click();
    await toggle(page, "Search threads").click();
    await expect(row(page, "Search threads")).toBeVisible();
    await page.route("**/rpc/getNavigationLayout", () => {});
    await page.reload();
    await expect(row(page, "Search threads")).toBeVisible();
    await expect(row(page, "Settings")).toHaveCount(0);
  });

  test("the server's copy wins over an old one in the browser", async ({ page, app, world }) => {
    world.rpc("claude-look", "setNavigationLayout", { order: [], hidden: ["claude-look/settings"] });
    await page.addInitScript(() => localStorage.setItem("claude-look:navigation", JSON.stringify({ order: [], hidden: [] })));
    await app.home();
    await expect(row(page, "Settings")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("claude-look:navigation"))).toContain("claude-look/settings");
  });

  test("a broken copy in the browser does no harm", async ({ page, app }) => {
    await page.addInitScript(() => localStorage.setItem("claude-look:navigation", '{"order":5'));
    await app.home();
    expect(await names(rows(page).locator(".cl-nav-label"))).toEqual(START);
  });

  test("a change that could not be saved is taken back, with a word about it", async ({ page, app }) => {
    await app.home();
    await page.route("**/rpc/setNavigationLayout", (route) => route.fulfill({ status: 500, json: { ok: false, error: { code: "internal", message: "no" } } }));
    await customize(page);
    await toggle(page, "Settings").click();
    await expect(toggle(page, "Settings")).toBeChecked();
    await expect(row(page, "Settings")).toBeVisible();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  });

  test("a row is dragged to another place, and the others make way", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const items = editor(page).locator("> div");
    const grip = await box(editor(page).getByRole("button", { name: "Move Settings" }));
    const step = (await box(items)).height;
    await page.mouse.move(grip.centerX, grip.centerY);
    await page.mouse.down();
    await page.mouse.move(grip.centerX, grip.centerY + step * 2 + 4, { steps: 6 });
    await expect(editor(page)).toHaveAttribute("data-dragging", "");
    await expect(items.first()).toHaveAttribute("data-held", "true");
    expect(await items.first().evaluate((item) => item.style.translate)).toBe(`0px ${step * 2 + 4}px`);
    expect(await css(items.first(), "box-shadow")).not.toBe("none");
    expect(await items.nth(1).evaluate((item) => item.style.translate)).toBe(`0px -${step}px`);
    expect(await items.nth(2).evaluate((item) => item.style.translate)).toBe(`0px -${step}px`);
    expect(await items.nth(3).evaluate((item) => item.style.translate)).toBe("0px");
    expect(await css(items.nth(1), "transition-property")).toBe("translate");
    await page.mouse.up();
    await expect(editor(page)).not.toHaveAttribute("data-dragging");
    expect((await names(editor(page).locator(".cl-item-label"))).slice(0, 3)).toEqual(["Available updates", "Search threads", "Settings"]);
    await page.reload();
    await customize(page);
    expect((await names(editor(page).locator(".cl-item-label"))).slice(0, 3)).toEqual(["Available updates", "Search threads", "Settings"]);
  });

  test("the order of the editor is the order of the sidebar", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const grip = editor(page).getByRole("button", { name: "Move Skills" });
    await grip.focus();
    for (const place of [3, 2, 1, 0]) {
      await page.keyboard.press("ArrowUp");
      await expect(editor(page).locator(".cl-item-label").nth(place)).toHaveText("Skills");
      await expect(grip, "the keys go on with the same row").toBeFocused();
    }
    await page.keyboard.press("ArrowUp");
    await expect(editor(page).locator(".cl-item-label").first(), "it stops at the top").toHaveText("Skills");
    expect(await names(rows(page).locator(".cl-nav-label"))).toEqual(["New thread", "Skills", "Settings", "Plugins", "Automations", "More"]);
  });

  test("a drag that goes nowhere changes nothing", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const before = await names(editor(page).locator(".cl-item-label"));
    const grip = await box(editor(page).getByRole("button", { name: "Move Settings" }));
    await page.mouse.move(grip.centerX, grip.centerY);
    await page.mouse.down();
    await page.mouse.move(grip.centerX, grip.centerY + 80, { steps: 3 });
    await page.mouse.move(grip.centerX, grip.centerY + 3, { steps: 3 });
    await page.mouse.up();
    expect(await names(editor(page).locator(".cl-item-label"))).toEqual(before);
    await expect(editor(page)).not.toHaveAttribute("data-dragging");
  });

  test("dragging far past the end puts the row last", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const grip = await box(editor(page).getByRole("button", { name: "Move Settings" }));
    await page.mouse.move(grip.centerX, grip.centerY);
    await page.mouse.down();
    await page.mouse.move(grip.centerX, 890, { steps: 6 });
    await page.mouse.up();
    await expect(editor(page).locator(".cl-item-label").last()).toHaveText("Settings");
  });

  test("only the main button of the mouse drags", async ({ page, app }) => {
    await app.home();
    await customize(page);
    const grip = await box(editor(page).getByRole("button", { name: "Move Settings" }));
    await page.mouse.move(grip.centerX, grip.centerY);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(grip.centerX, grip.centerY + 80, { steps: 3 });
    await expect(editor(page)).not.toHaveAttribute("data-dragging");
    await page.mouse.up({ button: "right" });
  });
});

test.describe("a waiting update", () => {
  const notice = (page: Page) => page.locator(".cl-nav > .cl-nav-row", { hasText: /updat/i });

  test("is a row under Settings with an orange dot, a little off the edge", async ({ page, app }) => {
    await withUpdate(page);
    await app.home();
    await expect(notice(page)).toBeVisible();
    expect((await names(rows(page).locator(".cl-nav-label")))[2]).toMatch(/update/i);
    await expect(notice(page).locator("svg")).toHaveAttribute("data-icon", "Download");
    const dot = notice(page).locator(".cl-nav-dot");
    const at = await box(dot);
    expect([at.width, at.height]).toEqual([6, 6]);
    expect((await box(notice(page))).right - at.right).toBe(8 + 5);
    expect(await css(dot, "background-color")).toBe("rgb(233, 162, 59)");
    expect(await css(dot, "animation-name")).toBe("none");
  });

  test("while it is being installed the dot breathes", async ({ page, app }) => {
    await withUpdate(page, { phase: "preparing", output: [], startedAt: "2026-03-02T12:30:00Z", step: "Installing", targetVersion: "0.53.0" });
    await app.home();
    const dot = notice(page).locator(".cl-nav-dot");
    await expect(dot).toHaveAttribute("data-busy", "true");
    expect(await css(dot, "animation")).toContain("cl-pulse");
    expect(await css(dot, "animation-duration")).toBe("1s");
  });

  test("leads to the updates in Settings", async ({ page, app }) => {
    await withUpdate(page);
    await app.home();
    await notice(page).click();
    await expect(page).toHaveURL(/\/settings\/updates/);
  });

  test("can be hidden, and is then under More without the dot", async ({ page, app }) => {
    await withUpdate(page);
    await app.home();
    await customize(page);
    await toggle(page, "Available updates").click();
    await expect(notice(page)).toHaveCount(0);
    await more(page).getByRole("button", { name: "Done" }).click();
    await row(page, "More").click();
    const hidden = more(page).locator(".cl-nav-row", { hasText: /updat/i });
    await expect(hidden).toBeVisible();
    await expect(hidden.locator(".cl-nav-dot")).toHaveCount(0);
  });

  test("takes no room while there is none, even under More", async ({ page, app }) => {
    await app.home();
    await customize(page);
    await toggle(page, "Available updates").click();
    await more(page).getByRole("button", { name: "Done" }).click();
    await row(page, "More").click();
    await expect(more(page).locator(".cl-nav-row", { hasText: /updat/i })).toHaveCount(0);
  });

  test("bb's own button is not shown twice", async ({ page, app }) => {
    await withUpdate(page);
    await app.home();
    await expect(notice(page)).toBeVisible();
    await expect(page.getByTestId("sidebar-update-button")).toBeHidden();
  });
});

test("nothing moves once the page has settled", async ({ page, app }) => {
  await app.home();
  await settled(page);
  const before = await box(row(page, "More"));
  await page.waitForTimeout(400);
  expect(await box(row(page, "More"))).toEqual(before);
});
