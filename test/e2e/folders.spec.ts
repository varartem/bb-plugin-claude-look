import type { Locator, Page } from "@playwright/test";
import { box, css, expect, names, paint, panel, SANS, settled, test, threadRow, type World } from "./fixtures.ts";

const folder = (page: Page, name: string) => page.locator(".cl-folder", { has: page.getByRole("button", { name: `${name} folder actions` }) });
const head = (page: Page, name: string) => folder(page, name).locator(".cl-folder-name");
const title = (page: Page, name: string) => panel(page).locator("[data-sidebar=group-label]", { hasText: name });
const menu = (page: Page) => page.locator(".cl-nav-more:popover-open");
async function openMenu(page: Page, name: string) {
  await folder(page, name).hover();
  await page.getByRole("button", { name: `${name} folder actions` }).click();
  await expect(menu(page)).toBeVisible();
}
const press = (page: Page, name: string) => menu(page).getByRole("button", { name, exact: true }).click();
/** The list from top to bottom as one sees it. A section in a folder has a dash before it. */
const outline = (page: Page) =>
  page.locator("[data-cl-groups]").evaluate((list) =>
    ([...list.children] as HTMLElement[])
      .filter((child) => child.offsetHeight > 0 && child.className !== "cl-drop-line")
      .sort((one, other) => one.getBoundingClientRect().top - other.getBoundingClientRect().top)
      .map((child) => (child.className === "cl-folder" ? (child.querySelector(".cl-folder-title")?.textContent ?? "a folder being named") : `${child.hasAttribute("data-cl-in") ? "- " : ""}${child.querySelector("[data-sidebar=group-label] [title]")?.textContent}`)),
  );
const saved = (world: World) => world.rpc("claude-look", "getFolders", {}) as { folders: { name: string; sections: string[] }[]; order: string[] };
async function drag(page: Page, from: Locator, to: () => Promise<{ x: number; y: number }>, drop = true) {
  const { x, centerY } = await box(from);
  await page.mouse.move(x + 12, centerY);
  await page.mouse.down();
  await page.mouse.move(x + 16, centerY + 8, { steps: 2 });
  const place = await to();
  await page.mouse.move(place.x, place.y, { steps: 6 });
  await expect(page.locator(".cl-drop-line")).toBeVisible();
  await page.waitForTimeout(50);
  if (drop) await page.mouse.up();
}
// bb leaves a section that is far out of sight empty, so all of the list has to fit.
test.use({ viewport: { width: 1440, height: 1500 } });
const START = ["Pinned", "Job", "- Later", "- Work", "Ideas", "Threads"];

test("nothing changes in the list until there is a folder", async ({ page, app }) => {
  await app.home();
  await expect(title(page, "Work")).toBeVisible();
  await expect(page.locator(".cl-folder, [data-cl-groups], [data-cl-in]")).toHaveCount(0);
});

test.describe("folders", () => {
  test.beforeEach(async ({ app, world, page }) => {
    world.folders();
    await app.home();
    await expect(page.locator(".cl-folder")).toHaveCount(2);
  });

  test("hold their sections, each where its first section is", async ({ page }) => {
    expect(await outline(page)).toEqual(START);
    await expect(head(page, "Job")).toHaveText("Job2");
    await expect(head(page, "Ideas")).toHaveText("Ideas0");
    await expect(folder(page, "Ideas").locator("p")).toHaveText(/Drag sections here/);
    await expect(folder(page, "Job").locator("p")).toHaveCount(0);
  });

  test("nothing in the sidebar can be scrolled sideways", async ({ page }) => {
    // The complaint: the ground stuck out by 4px, and the whole list moved under two fingers.
    const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
    const spare = () => list.evaluate((element) => { element.scrollLeft = 50; return [element.scrollWidth - element.clientWidth, element.scrollLeft]; });
    expect(await spare()).toEqual([0, 0]);
    await head(page, "Ideas").click();
    await drag(page, title(page, "Work"), async () => { const { x, centerY } = await box(head(page, "Ideas")); return { x: x + 40, y: centerY }; }, false);
    expect(await spare(), "while something is dragged").toEqual([0, 0]);
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });

  test("the ground has the same edge on both sides of what is in it", async ({ page }) => {
    const row = await box(threadRow(page, "Update the changelog"));
    const ground = await page.locator('[data-cl-in="job"]').last().evaluate((part) => { const { left, right } = part.getBoundingClientRect(); const style = getComputedStyle(part, "::after"); return { left: left + parseFloat(style.left), right: right - parseFloat(style.right) }; });
    expect([row.x - ground.left, ground.right - row.right]).toEqual([4, 4]);
    const name = await box(head(page, "Job"));
    expect([name.x, name.right]).toEqual([row.x, row.right]);
  });

  test("the chevron stands and looks as that of a section", async ({ page }) => {
    // The complaint: a thin one stood far away at the right edge.
    const look = async (row: Locator, text: Locator) => {
      const chevron = row.locator('[data-icon="ChevronRight"]');
      const [icon, words] = [await box(chevron), await text.evaluate((element) => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().right; })];
      return { size: icon.width, gap: Math.round(icon.x - words), color: await css(chevron, "color"), line: await css(chevron.locator("path"), "stroke-width"), turned: await css(chevron, "rotate") };
    };
    const { turned, ...folderLook } = await look(head(page, "Job"), head(page, "Job").locator(".cl-folder-title"));
    const { turned: _, ...sectionLook } = await look(title(page, "Work").locator("button[aria-expanded]").first(), title(page, "Work").locator("[title]"));
    expect(folderLook).toEqual(sectionLook);
    expect(turned).toBe("90deg");
    // At the right edge only the number.
    expect((await box(head(page, "Job").locator(".cl-folder-count"))).right).toBe((await box(head(page, "Job"))).right - 8);
  });

  test("have a bold name, the number of sections and a chevron", async ({ page }) => {
    const name = head(page, "Job");
    expect((await box(name)).height).toBe(32);
    expect([await css(name, "font-size"), await css(name, "font-weight")]).toEqual(["14px", "600"]);
    expect(await css(name, "font-family")).toMatch(SANS);
    expect(await css(name.locator(".cl-folder-count"), "font-size")).toBe("12px");
    expect(await css(title(page, "Work"), "font-size")).toBe("12px");
    // Names of folders and sections start at the same line.
    const left = async (target: Locator) => (await box(target)).x;
    expect(await left(name.locator(".cl-folder-title"))).toBe(await left(title(page, "Work").locator("[title]")));
    expect((await box(name.locator("svg"))).right).toBeLessThan((await box(panel(page))).right);
  });

  test("closed sections stand as close outside of a folder as in it, an open one ends with room", async ({ page }) => {
    const top = async (name: string) => (await box(title(page, name))).y;
    for (const name of ["Later", "Work"]) await title(page, name).locator("[title]").click();
    const step = (await top("Work")) - (await top("Later"));
    expect(step).toBe(32);
    await openMenu(page, "Job");
    await press(page, "Delete folder");
    await press(page, "Delete folder");
    await expect(page.locator(".cl-folder")).toHaveCount(1);
    expect((await top("Work")) - (await top("Later"))).toBe(step);
    await title(page, "Later").locator("[title]").click();
    await title(page, "Work").locator("[title]").click();
    await expect(threadRow(page, "Update the changelog")).toBeVisible();
    expect((await box(folder(page, "Ideas"))).y - (await box(threadRow(page, "Update the changelog"))).bottom).toBeGreaterThanOrEqual(8);
  });

  test("have no ground at rest, one around all of it under the mouse", async ({ page }) => {
    const parts = page.locator('[data-cl-in="job"]');
    await page.mouse.move(900, 500);
    for (const part of await parts.all()) expect(await css(part, "opacity", "::after")).toBe("0");
    await title(page, "Work").hover();
    await settled(page);
    for (const part of await parts.all()) {
      expect(Number(await css(part, "opacity", "::after"))).toBeCloseTo(0.04, 3);
      expect(await css(part, "background-color", "::after")).toBe(await paint(page, "var(--foreground)"));
    }
    // One piece: no part leaves a line of white between itself and the next.
    const boxes = await parts.evaluateAll((all) => all.map((part) => part.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]));
    for (const [index, [, bottom]] of boxes.slice(0, -1).entries()) expect(boxes[index + 1][0]).toBeCloseTo(bottom, 1);
    expect(await css(parts.first(), "border-top-left-radius", "::after")).toBe("12px");
    expect(await css(parts.last(), "border-bottom-left-radius", "::after")).toBe("12px");
    expect(await css(folder(page, "Ideas"), "opacity", "::after")).toBe("0");
    await threadRow(page, "Migrate every suite").hover();
    await settled(page);
    expect(await css(parts.first(), "opacity", "::after")).toBe("0");
  });

  test("the ground never catches a click", async ({ page }) => {
    await threadRow(page, "Update the changelog").click();
    await expect(page).toHaveURL(/thr_/);
  });

  test("open and close by the name, and stay so after a reload", async ({ page, app }) => {
    await head(page, "Job").click();
    await expect(head(page, "Job")).toHaveAttribute("aria-expanded", "false");
    expect(await outline(page)).toEqual(["Pinned", "Job", "Ideas", "Threads"]);
    await app.home();
    await expect(head(page, "Job")).toHaveAttribute("aria-expanded", "false");
    expect(await outline(page)).toEqual(["Pinned", "Job", "Ideas", "Threads"]);
    await head(page, "Job").click();
    expect(await outline(page)).toEqual(START);
  });

  test("a closed one shows that something in it is unread", async ({ page, world }) => {
    await head(page, "Job").click();
    await world.bb.sdk.threads.markUnread({ threadId: world.threads.section });
    await page.reload();
    await expect(head(page, "Job").getByLabel(/unread/i)).toBeVisible();
    await head(page, "Job").click();
    await expect(head(page, "Job").getByLabel(/unread/i)).toHaveCount(0);
  });

  test("a closed one opens when a thread in it does", async ({ page, world }) => {
    await head(page, "Job").click();
    await expect(threadRow(page, "Update the changelog")).toBeHidden();
    await page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, `/threads/${world.threads.section}`);
    await expect(head(page, "Job")).toHaveAttribute("aria-expanded", "true");
    await expect(threadRow(page, "Update the changelog")).toBeVisible();
    // And yet it can be closed with that thread in it.
    await head(page, "Job").click();
    await expect(threadRow(page, "Update the changelog")).toBeHidden();
  });

  test("a section opens and closes by its whole name", async ({ page }) => {
    await title(page, "Work").locator("[title]").click();
    await expect(threadRow(page, "Update the changelog")).toBeHidden();
    await title(page, "Work").click({ position: { x: 150, y: 14 } });
    await expect(threadRow(page, "Update the changelog")).toBeVisible();
    await title(page, "Work").locator("[title]").dblclick();
    await expect(panel(page).getByRole("textbox")).toHaveValue("Work");
    await page.keyboard.press("Escape");
    await expect(threadRow(page, "Update the changelog")).toBeVisible();
  });

  test.describe("the menu", () => {
    test("is in the place of the number, and has everything", async ({ page }) => {
      const more = page.getByRole("button", { name: "Job folder actions" });
      await page.mouse.move(900, 500);
      expect(await css(more, "opacity")).toBe("0");
      await openMenu(page, "Job");
      expect(await css(more, "opacity")).toBe("1");
      expect(await css(head(page, "Job").locator(".cl-folder-count"), "opacity")).toBe("0");
      await expect.poll(() => names(menu(page).getByRole("button"))).toEqual(["New section", "Choose sections", "Rename", "Move up", "Move down", "New folder", "Delete folder"]);
      expect((await box(menu(page))).x).toBeGreaterThan((await box(head(page, "Job"))).right);
      await page.keyboard.press("Escape");
      await head(page, "Job").click({ button: "right" });
      await expect(menu(page)).toBeVisible();
    });

    test("renames", async ({ page, world }) => {
      await openMenu(page, "Job");
      await press(page, "Rename");
      const field = page.getByRole("textbox", { name: "Folder name" });
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("Job");
      expect((await box(field)).height).toBe(32);
      // The title below covered its lower edge once.
      expect(await field.evaluate((input) => { const { left, bottom } = input.getBoundingClientRect(); return document.elementFromPoint(left + 40, bottom - 1) === input; })).toBe(true);
      await page.keyboard.type("Office");
      await page.keyboard.press("Enter");
      await expect(head(page, "Office")).toBeVisible();
      await expect.poll(() => saved(world).folders.map(({ name }) => name)).toEqual(["Office", "Ideas"]);
      await head(page, "Office").dblclick();
      await page.keyboard.type("Nothing");
      await page.keyboard.press("Escape");
      await expect(head(page, "Office")).toBeVisible();
      await expect(head(page, "Office")).toHaveAttribute("aria-expanded", "true");
      // An empty name is no name.
      await head(page, "Office").dblclick();
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Enter");
      await expect(head(page, "Office")).toBeVisible();
    });

    test("makes a folder below, ready to be named", async ({ page, world }) => {
      await openMenu(page, "Job");
      await press(page, "New folder");
      await page.keyboard.type("Reading");
      await page.keyboard.press("Enter");
      await expect(head(page, "Reading")).toBeVisible();
      expect(await outline(page)).toEqual(["Pinned", "Job", "- Later", "- Work", "Reading", "Ideas", "Threads"]);
      await expect.poll(() => saved(world).folders.map(({ name }) => name)).toEqual(["Job", "Reading", "Ideas"]);
    });

    test("chooses the sections", async ({ page, world }) => {
      await openMenu(page, "Ideas");
      await press(page, "Choose sections");
      const switches = menu(page).getByRole("switch");
      expect((await names(switches)).sort()).toEqual(["Later", "Work"]);
      await expect(switches.first()).not.toBeChecked();
      await menu(page).getByRole("switch", { name: "Later" }).click();
      await expect(menu(page).getByRole("switch", { name: "Later" })).toBeChecked();
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Work", "Ideas", "- Later", "Threads"]);
      await menu(page).getByRole("switch", { name: "Later" }).click();
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Work", "Ideas", "Later", "Threads"]);
      await press(page, "Done");
      await expect(menu(page)).toBeHidden();
      await expect.poll(() => saved(world).folders.map(({ sections }) => sections.length)).toEqual([1, 0]);
    });

    test("makes a section inside", async ({ page, world }) => {
      await openMenu(page, "Ideas");
      await press(page, "New section");
      await page.getByRole("textbox", { name: "Section name" }).fill("Someday");
      await page.keyboard.press("Enter");
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Later", "- Work", "Ideas", "- Someday", "Threads"]);
      const [made] = saved(world).folders[1].sections;
      world.bb.cli("thread", "section", "delete", made.replace("section:", ""), "--yes");
      await expect.poll(() => outline(page)).toEqual(START);
    });

    test("moves the folder with all in it", async ({ page }) => {
      await openMenu(page, "Job");
      await press(page, "Move down");
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Ideas", "Job", "- Later", "- Work", "Threads"]);
      await openMenu(page, "Job");
      await press(page, "Move down");
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Ideas", "Threads", "Job", "- Later", "- Work"]);
      await openMenu(page, "Job");
      await expect(menu(page).getByRole("button", { name: "Move down" })).toHaveCount(0);
      await press(page, "Move up");
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Ideas", "Job", "- Later", "- Work", "Threads"]);
    });

    test("deletes an empty folder at once, asks about a full one and keeps its sections", async ({ page, world }) => {
      await openMenu(page, "Ideas");
      await press(page, "Delete folder");
      await expect(folder(page, "Ideas")).toHaveCount(0);
      await openMenu(page, "Job");
      await press(page, "Delete folder");
      await expect(menu(page)).toContainText("stay in the list");
      await press(page, "Keep it");
      await expect(folder(page, "Job")).toBeVisible();
      await openMenu(page, "Job");
      await press(page, "Delete folder");
      await press(page, "Delete folder");
      await expect(page.locator(".cl-folder, [data-cl-in], [data-cl-groups]")).toHaveCount(0);
      await expect(threadRow(page, "Update the changelog")).toBeVisible();
      await expect.poll(() => saved(world).folders).toEqual([]);
    });
  });

  test.describe("dragging", () => {
    test("puts a section into another folder, for good", async ({ page, app, world }) => {
      await drag(page, title(page, "Later"), async () => { const { x, bottom } = await box(folder(page, "Ideas")); return { x: x + 40, y: bottom - 3 }; });
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Work", "Ideas", "- Later", "Threads"]);
      await expect.poll(() => saved(world).folders.map(({ sections }) => sections.length)).toEqual([1, 1]);
      await app.home();
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Work", "Ideas", "- Later", "Threads"]);
      await expect(page.locator(".cl-drop-line, .cl-drag-chip, [data-cl-held]")).toHaveCount(0);
    });

    test("changes the order inside of a folder, and bb knows it too", async ({ page, world }) => {
      await drag(page, title(page, "Later"), async () => { const { x, bottom } = await box(page.locator('[data-cl-in="job"]').last()); return { x: x + 40, y: bottom - 2 }; });
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Work", "- Later", "Ideas", "Threads"]);
      const order = () => (JSON.parse(world.bb.cli("thread-list", "prefs", "get", "manualSectionOrder", "--json")) as { value?: string[] }).value;
      await expect.poll(order).toEqual(["pinned", `section:${world.sections.work}`, `section:${world.sections.empty}`, "threads"]);
      // Once bb has it, nothing has to be drawn out of order any more.
      await expect.poll(() => page.locator("[data-cl-groups]").evaluate((list) => ([...list.children] as HTMLElement[]).every((child) => child.style.order === ""))).toBe(true);
    });

    test("takes a section out of a folder", async ({ page }) => {
      await drag(page, title(page, "Work"), async () => { const { x, y } = await box(title(page, "Pinned")); return { x: x + 40, y: y + 1 }; });
      await expect.poll(() => outline(page)).toEqual(["Work", "Pinned", "Job", "- Later", "Ideas", "Threads"]);
    });

    test("drops into a closed folder by its name", async ({ page, world }) => {
      await head(page, "Ideas").click();
      await drag(page, title(page, "Work"), async () => { const { x, centerY } = await box(head(page, "Ideas")); return { x: x + 40, y: centerY }; }, false);
      await expect(page.locator(".cl-drop-line")).toHaveAttribute("data-in", "closed");
      await page.mouse.up();
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Later", "Ideas", "Threads"]);
      await expect(head(page, "Ideas")).toHaveText("Ideas1");
      await expect(head(page, "Ideas")).toHaveAttribute("aria-expanded", "false");
      expect(saved(world).folders[1].sections).toEqual([`section:${world.sections.work}`]);
    });

    test("moves a whole folder, never into another one", async ({ page }) => {
      await drag(page, head(page, "Ideas"), async () => { const { x, y } = await box(title(page, "Work")); return { x: x + 40, y }; }, false);
      await expect(page.locator(".cl-drop-line")).toHaveAttribute("data-in", "");
      await page.mouse.up();
      const after = await outline(page);
      expect(after.filter((name) => name === "Ideas" || name === "Job").length).toBe(2);
      expect(after.indexOf("- Later")).toBe(after.indexOf("Job") + 1);
      await drag(page, head(page, "Ideas"), async () => { const { x, y } = await box(head(page, "Job")); return { x: x + 40, y: y - 4 }; });
      await expect.poll(() => outline(page)).toEqual(["Pinned", "Ideas", "Job", "- Later", "- Work", "Threads"]);
    });

    test("shows what is held and where it goes, and Escape puts it back", async ({ page }) => {
      await drag(page, title(page, "Later"), async () => { const { x, bottom } = await box(folder(page, "Ideas")); return { x: x + 40, y: bottom - 3 }; }, false);
      await expect(page.locator(".cl-drag-chip")).toHaveText("Later");
      await expect(page.locator("[data-cl-held]")).toHaveCount(1);
      // What is held fades, not the ground below it: that would leave a hole.
      expect(await css(page.locator("[data-cl-held]"), "opacity")).toBe("1");
      expect(await css(page.locator("[data-cl-held] > *"), "opacity")).toBe("0.4");
      await expect(folder(page, "Ideas")).toHaveAttribute("data-cl-over", "");
      // bb's own dragging stays out of it.
      await expect(page.locator("[data-dnd-dragging], [aria-pressed=true][aria-roledescription=sortable]")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.locator(".cl-drop-line, .cl-drag-chip, [data-cl-held]")).toHaveCount(0);
      await page.mouse.up();
      expect(await outline(page)).toEqual(START);
    });

    test("scrolls the list at its edge", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 800 });
      const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
      const { x, bottom } = await box(list);
      await drag(page, title(page, "Later"), async () => ({ x: x + 40, y: bottom - 10 }), false);
      await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
      await page.mouse.move(x + 40, bottom - 200);
      const { scrollTop } = await list.evaluate((element) => ({ scrollTop: element.scrollTop }));
      await page.waitForTimeout(100);
      expect(Math.abs((await list.evaluate((element) => element.scrollTop)) - scrollTop)).toBeLessThan(20);
      await page.keyboard.press("Escape");
      await page.mouse.up();
    });

    test("does not open or close what it ends on", async ({ page }) => {
      await drag(page, title(page, "Later"), async () => { const { x, centerY } = await box(title(page, "Later")); return { x: x + 30, y: centerY + 6 }; });
      await expect.poll(() => outline(page)).toEqual(START);
      await drag(page, head(page, "Job"), async () => { const { x, centerY } = await box(head(page, "Job")); return { x: x + 30, y: centerY - 6 }; });
      await expect(head(page, "Job")).toHaveAttribute("aria-expanded", "true");
    });

    test("bb's own dragging of threads into a section still works", async ({ page, world }) => {
      const row = panel(page).locator(".group\\/thread-row", { has: page.locator(`[data-sidebar-thread-id="${world.threads.short}"]`) });
      await row.scrollIntoViewIfNeeded();
      const { x, centerY } = await box(row);
      await page.mouse.move(x + 60, centerY);
      await page.mouse.down();
      await page.mouse.move(x + 60, centerY - 20, { steps: 4 });
      const list = page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]");
      await list.evaluate((element) => element.scrollTo(0, 0));
      const place = await box(threadRow(page, "Update the changelog"));
      await page.mouse.move(place.x + 60, place.bottom - 2, { steps: 8 });
      await page.waitForTimeout(150);
      await page.mouse.up();
      const { threads } = world.bb.sdk;
      await expect.poll(async () => (await threads.get({ threadId: world.threads.short })).sectionId).toBe(world.sections.work);
      await threads.update({ threadId: world.threads.short, sectionId: null } as never);
    });
  });

  test("a section made next to one in a folder gets into it", async ({ page, world }) => {
    await title(page, "Later").hover();
    await title(page, "Later").getByRole("button", { name: "Later section actions" }).click();
    await page.getByRole("menuitem", { name: "New section" }).click();
    await page.getByRole("textbox", { name: "Section name" }).fill("Soon");
    await page.keyboard.press("Enter");
    await expect.poll(() => outline(page)).toEqual(["Pinned", "Job", "- Later", "- Soon", "- Work", "Ideas", "Threads"]);
    const made = saved(world).folders[0].sections[1];
    world.bb.cli("thread", "section", "delete", made.replace("section:", ""), "--yes");
  });

  test("a change in one window shows in another", async ({ page, context, world }) => {
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(folder(other, "Job")).toBeVisible();
    await openMenu(page, "Ideas");
    await press(page, "Delete folder");
    await expect(folder(other, "Ideas")).toHaveCount(0);
    void world;
  });

  test("are gone in the list by project, and back with the sections", async ({ page, world }) => {
    world.bb.cli("thread-list", "prefs", "set", "organizationMode", "project");
    await expect(page.locator(".cl-folder, [data-cl-in], [data-cl-groups]")).toHaveCount(0);
    world.bb.cli("thread-list", "prefs", "reset", "organizationMode");
    await expect.poll(() => outline(page)).toEqual(START);
  });

  test("look right in the dark", async ({ page, app }) => {
    await app.dark();
    await title(page, "Work").hover();
    await settled(page);
    expect(await css(head(page, "Job"), "color")).toBe(await paint(page, "var(--sidebar-foreground)"));
    expect(await css(folder(page, "Job"), "background-color", "::after")).toBe(await paint(page, "var(--foreground)"));
  });
});

test("the first folder is made under More", async ({ page, app, world }) => {
  world.folders([]);
  await app.home();
  await page.locator(".cl-nav > .cl-nav-row", { hasText: "More" }).click();
  await page.locator(".cl-nav-more:popover-open").getByRole("button", { name: "New folder" }).click();
  await expect(page.getByRole("textbox", { name: "Folder name" })).toBeFocused();
  await page.keyboard.type("Work things");
  await page.keyboard.press("Enter");
  expect(await outline(page)).toEqual(["Pinned", "Work things", "Later", "Work", "Threads"]);
  await expect.poll(() => saved(world).folders.map(({ name }) => name)).toEqual(["Work things"]);
});
