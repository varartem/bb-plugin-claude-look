import type { Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, settled, shapeOf, test } from "./fixtures.ts";

const button = (page: Page) => page.locator(".cl-model-button");
const menu = (page: Page) => page.locator(".cl-model-pop");
const model = (page: Page, name: string) => menu(page).locator("[aria-label=Model] > [role=menuitemradio]", { hasText: name });
const tab = (page: Page, name: string) => menu(page).locator(".cl-tabs button", { hasText: name });
const effort = (page: Page) => menu(page).locator(".cl-effort");
const level = (page: Page, name: string) => effort(page).getByRole("menuitemradio", { name: new RegExp(`^${name}`) });
const effortRow = (page: Page) => menu(page).getByRole("menuitem", { name: /^Effort/ });
const fast = (page: Page) => menu(page).getByRole("menuitemcheckbox", { name: "Fast mode" });
const ultracode = (page: Page) => effort(page).getByRole("menuitemcheckbox", { name: /^Ultracode/ });
const shownLevel = (page: Page) => button(page).locator(".cl-level").first();

async function open(page: Page) {
  await button(page).click();
  // Escape and the numbers work once the menu has the focus.
  await expect(menu(page).locator("[aria-label=Model]")).toBeFocused();
}
async function openEffort(page: Page) {
  await effortRow(page).hover();
  await expect(effort(page)).toBeVisible();
}

test.describe("the button", () => {
  test("names the model and the effort, in two tones", async ({ page, app }) => {
    await app.thread("short");
    await expect(button(page).locator(".cl-item-label")).toHaveText("Opus 5.6");
    await expect(shownLevel(page)).toHaveText("High");
    expect((await box(button(page))).height).toBe(28);
    expect(await css(button(page), "font-size")).toBe("13px");
    expect(await css(button(page), "font-weight")).toBe("435");
    expect(await css(shownLevel(page), "font-weight")).toBe("380");
    expect(await css(shownLevel(page), "color")).toBe(await paint(page, "var(--muted-foreground)"));
    expect(await css(button(page), "font-family")).toMatch(SANS);
  });

  test("has a flash when the thread runs in fast mode, and a clean GPT name", async ({ page, app }) => {
    await app.thread("codex");
    await expect(button(page).locator("svg[data-icon=Zap]")).toBeVisible();
    await expect(button(page).locator(".cl-item-label")).toHaveText("GPT-6.3 Astra");
  });

  test("shows Ultracode beside the effort it runs at", async ({ page, app }) => {
    await app.thread("ultracode");
    await expect(button(page).locator(".cl-level")).toHaveText(["Extra", "Ultracode"]);
    const dot = await button(page).locator(".cl-level").last().evaluate((element) => getComputedStyle(element, "::before").content);
    expect(dot).toBe('"·"');
  });

  test("is there on the New thread screen too", async ({ page, app }) => {
    await app.home();
    await expect(button(page)).toBeVisible();
    await open(page);
    await expect(model(page, "Opus 5.6")).toBeVisible();
  });
});

test.describe("the menu", () => {
  test("stands over the button, on its right edge, above everything", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    const at = await box(menu(page));
    const from = await box(button(page));
    expect(at.width).toBe(224);
    expect(at.right).toBeCloseTo(from.right, 0);
    expect(from.y - at.bottom).toBeCloseTo(6, 0);
    expect(await css(menu(page), "border-radius")).toBe("14px");
    expect(await css(button(page), "background-color")).toBe(await paint(page, "var(--cl-selected)"));
  });

  test("lists four models with their keys, the rest under More models", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    expect(await names(menu(page).locator("[aria-label=Model] > [role=menuitemradio] .cl-item-label"))).toEqual(["Opus 5.6", "Fable 5.2", "Sonnet 5.6", "Haiku 5.5"]);
    expect(await names(menu(page).locator("[aria-label=Model] > [role=menuitemradio] .cl-item-value"))).toEqual(["", "2", "3", "4"]);
    await expect(model(page, "Opus 5.6")).toHaveAttribute("aria-checked", "true");
    await expect(model(page, "Opus 5.6").locator("em")).toHaveText("Default");
    for (const item of await menu(page).locator("[aria-label=Model] > .cl-item").all()) expect((await box(item)).height).toBe(28);
    await menu(page).getByRole("menuitem", { name: "More models" }).hover();
    await expect(menu(page).locator(".cl-more-models")).toBeVisible();
    expect(await names(menu(page).locator(".cl-more-models .cl-item-label"))).toEqual(["Opus 5.5", "Sonnet 5"]);
  });

  test("the pointer reaches every model, nothing lies over them", async ({ page, app }) => {
    // The complaint: on the way up from Effort the menu went under the message box.
    await app.thread("short");
    await open(page);
    await openEffort(page);
    for (const name of ["Haiku 5.5", "Sonnet 5.6", "Fable 5.2", "Opus 5.6"]) {
      const at = await box(model(page, name));
      await page.mouse.move(at.centerX, at.centerY, { steps: 5 });
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".cl-item")?.textContent, [at.centerX, at.centerY]);
      expect(hit).toContain(name);
      await expect(menu(page)).toBeVisible();
      expect(await css(model(page, name), "background-color")).toBe(await paint(page, "var(--cl-hover)"));
    }
    await expect(effort(page), "the submenu goes once the pointer is elsewhere").toBeHidden();
  });

  test("stays open while one chooses a model, an effort and the speed", async ({ page, app }) => {
    // The complaint: every choice closed it.
    await app.thread("short");
    await open(page);
    await model(page, "Opus 5.6").click();
    await expect(menu(page)).toBeVisible();
    await fast(page).click();
    await expect(fast(page)).toHaveAttribute("aria-checked", "true");
    await expect(button(page).locator("svg[data-icon=Zap]")).toBeVisible();
    await openEffort(page);
    await level(page, "Low").click();
    await expect(menu(page)).toBeVisible();
    await expect(shownLevel(page)).toHaveText("Low");
    await model(page, "Sonnet 5.6").click();
    await expect(menu(page)).toBeVisible();
    await expect(button(page).locator(".cl-item-label")).toHaveText("Sonnet 5.6");
    await expect(fast(page), "Sonnet has no fast mode").toHaveCount(0);
  });

  test("closes on Escape and gives the keyboard back to the message", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(page.locator(".ProseMirror")).toBeFocused();
  });

  test("closes on a press beside it", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await page.mouse.click(700, 300);
    await expect(menu(page)).toBeHidden();
  });

  test("a number picks a model, the arrows walk", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await page.keyboard.press("3");
    await expect(button(page).locator(".cl-item-label")).toHaveText("Sonnet 5.6");
    await expect(model(page, "Sonnet 5.6")).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ArrowDown");
    await expect(model(page, "Opus 5.6"), "the first press lands on a model, not on a tab").toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(model(page, "Fable 5.2")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(model(page, "Opus 5.6")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(menu(page).locator(".cl-tabs button").last()).toBeFocused();
  });

  test("right goes into Effort", async ({ page, app }) => {
    test.fail(true, "Known defect: Effort opens, but the focus lands on the first provider tab");
    await app.thread("short");
    await open(page);
    await effortRow(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(effort(page)).toBeVisible();
    await expect(level(page, "Low")).toBeFocused({ timeout: 1_000 });
  });

  test("the arrows walk in Effort too, and left goes back", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await openEffort(page);
    await level(page, "Low").focus();
    await page.keyboard.press("ArrowDown");
    await expect(level(page, "Medium")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(effort(page)).toBeHidden();
    await expect(effortRow(page)).toBeFocused();
    await expect(menu(page)).toBeVisible();
  });

  test("has no handoff row of bb", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await expect(menu(page).getByText(/hand ?off/i)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".ProseMirror")).toBeFocused();
    await page.keyboard.press("Shift+Meta+m");
    const own = page.locator('[role=dialog]:has(> [aria-label="Providers"])');
    await expect(own).toBeVisible();
    await expect(own.getByText(/hand ?off/i), "nor in bb's own picker").toBeHidden();
  });

  test("draws nothing while it is closed", async ({ page, app }) => {
    await app.thread("short");
    await expect(menu(page).locator("> *")).toHaveCount(0);
    await open(page);
    await page.keyboard.press("Escape");
    await expect(menu(page).locator("> *")).toHaveCount(0);
  });
});

test.describe("Effort", () => {
  test("opens to the left, with its bottom at the row", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await openEffort(page);
    const at = await box(effort(page));
    const main = await box(menu(page));
    expect(at.width).toBe(318);
    expect(main.x - at.right).toBeCloseTo(1, 0);
    expect(at.bottom).toBeCloseTo((await box(effortRow(page))).bottom + 7, 0);
    expect(await names(effort(page).locator("[role=menuitemradio] .cl-item-label"))).toEqual(["Low", "Medium", "High", "Extra", "Max"]);
    await expect(level(page, "High")).toHaveAttribute("aria-checked", "true");
    await expect(level(page, "High").locator("em")).toHaveText("Default");
    await expect(level(page, "Max").locator("em")).toHaveText("Uses limits fastest");
    expect(await css(effortRow(page), "background-color")).toBe(await paint(page, "var(--cl-hover)"));
  });

  test("and More models open by a click as well, one at a time", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await effortRow(page).click();
    await expect(effort(page)).toBeVisible();
    await menu(page).getByRole("menuitem", { name: "More models" }).click();
    await expect(menu(page).locator(".cl-more-models")).toBeVisible();
    await expect(effort(page)).toBeHidden();
    await expect(menu(page)).toBeVisible();
  });

  test("survives a slanted way to it over other rows", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await openEffort(page);
    const from = await box(effortRow(page));
    const to = await box(level(page, "Low"));
    await page.mouse.move(from.x + 20, from.centerY);
    await page.mouse.move(to.right - 20, to.centerY, { steps: 6 });
    await page.waitForTimeout(300);
    await expect(effort(page)).toBeVisible();
    await level(page, "Low").click();
    await expect(shownLevel(page)).toHaveText("Low");
  });

  test("Ultracode is a switch of its own and leaves the effort alone", async ({ page, app }) => {
    // The complaint: Ultracode was one more effort, and always ran at Extra.
    await app.thread("short");
    await open(page);
    await openEffort(page);
    await level(page, "Medium").click();
    await ultracode(page).click();
    await expect(ultracode(page)).toHaveAttribute("aria-checked", "true");
    await expect(level(page, "Medium")).toHaveAttribute("aria-checked", "true");
    await expect(button(page).locator(".cl-level")).toHaveText(["Medium", "Ultracode"]);
    await level(page, "Max").click();
    await expect(ultracode(page), "another effort does not switch it off").toHaveAttribute("aria-checked", "true");
    await expect(button(page).locator(".cl-level")).toHaveText(["Max", "Ultracode"]);
    await ultracode(page).click();
    await expect(button(page).locator(".cl-level")).toHaveText(["Max"]);
  });

  test("beside Ultracode reaches Claude Code itself", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await openEffort(page);
    await level(page, "Low").click();
    const saved = page.waitForResponse("**/rpc/setUltracodeEffort");
    await ultracode(page).click();
    await expect(button(page).locator(".cl-level")).toHaveText(["Low", "Ultracode"]);
    await saved;
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator(".ProseMirror").fill("Which effort is this?");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-message-column=assistant]").last()).toContainText("effort: low", { timeout: 8_000 });
  });

  test("is remembered by the thread after a reload", async ({ page, app }) => {
    await app.thread("ultracode");
    await open(page);
    await openEffort(page);
    await level(page, "High").click();
    await expect(button(page).locator(".cl-level")).toHaveText(["High", "Ultracode"]);
    await page.reload();
    await expect(button(page).locator(".cl-level")).toHaveText(["High", "Ultracode"]);
  });

  test("that could not be saved is taken back, with a word about it", async ({ page, app }) => {
    await app.thread("ultracode");
    await page.route("**/rpc/setUltracodeEffort", (route) => route.fulfill({ status: 500, json: { ok: false, error: { code: "internal", message: "no" } } }));
    await open(page);
    await openEffort(page);
    const before = await shownLevel(page).innerText();
    await level(page, before === "Low" ? "Max" : "Low").click();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
    await expect(shownLevel(page)).toHaveText(before);
  });

  test("the switch is 30 by 18 and blue when on", async ({ page, app }) => {
    await app.thread("ultracode");
    await open(page);
    await openEffort(page);
    const lever = ultracode(page).locator("i");
    const at = await box(lever);
    expect([at.width, at.height]).toEqual([30, 18]);
    await expect(lever).toHaveCSS("background-color", await paint(page, "var(--cl-blue)"));
    const knob = await lever.evaluate((element) => { const { width, translate, transitionDuration } = getComputedStyle(element, "::after"); return { width, translate, transitionDuration }; });
    expect(knob).toEqual({ width: "14px", translate: "12px", transitionDuration: "0.12s" });
  });
});

test.describe("providers", () => {
  test("are tabs with grey marks", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    expect(await names(menu(page).locator(".cl-tabs button"))).toEqual(["Claude", "Codex"]);
    await expect(tab(page, "Claude")).toHaveAttribute("aria-pressed", "true");
    const mark = await box(tab(page, "Claude").locator(".cl-provider, [data-provider-logo]"));
    expect([mark.width, mark.height]).toEqual([14, 14]);
    expect(await css(tab(page, "Codex").locator("[data-provider-logo]"), "color")).toBe(await paint(page, "var(--foreground)"));
  });

  test("each tab has its own effort and speed, before anything is chosen on it", async ({ page, app }) => {
    // The complaint: on the tab of the other provider Effort and Fast mode were missing.
    await app.thread("short");
    await open(page);
    await tab(page, "Codex").click();
    await expect(model(page, "GPT-6.3 Astra")).toBeVisible();
    await expect(effortRow(page)).toBeVisible();
    await expect(fast(page)).toBeVisible();
    await expect(menu(page).getByText("Continues in a new thread.")).toBeVisible();
    await expect(model(page, "GPT-6.3 Astra"), "nothing is chosen yet").toHaveAttribute("aria-checked", "false");
    await expect(model(page, "GPT-6.3 Astra").locator(".cl-would")).toBeVisible();
    await tab(page, "Claude").click();
    await expect(effortRow(page)).toBeVisible();
    await expect(fast(page)).toBeVisible();
    await expect(model(page, "Opus 5.6")).toHaveAttribute("aria-checked", "true");
  });

  test("a model of another provider can be chosen and taken back", async ({ page, app }) => {
    await app.thread("short");
    await open(page);
    await tab(page, "Codex").click();
    await model(page, "GPT-6.3 Sol").click();
    await expect(button(page).locator(".cl-item-label")).toHaveText("GPT-6.3 Sol");
    await expect(menu(page)).toBeVisible();
    await openEffort(page);
    expect(await names(effort(page).locator("[role=menuitemradio] .cl-item-label"))).toContain("Ultra");
    await level(page, "Max").click();
    await expect(shownLevel(page)).toHaveText("Max");
    await expect(tab(page, "Codex")).toHaveAttribute("aria-pressed", "true");
    await tab(page, "Claude").click();
    await model(page, "Opus 5.6").click();
    await expect(button(page).locator(".cl-item-label")).toHaveText("Opus 5.6");
    await expect(page.locator('button[aria-label="Exit handoff"]')).toHaveCount(0);
  });

  test("a pick shows at once, even when bb is slow to confirm", async ({ page, app }) => {
    await app.home();
    await open(page);
    await model(page, "Fable 5.2").click();
    expect(await model(page, "Fable 5.2").getAttribute("aria-checked")).toBe("true");
  });
});

test("a model from the long list joins the short one", async ({ page, app }) => {
  await app.thread("short");
  await open(page);
  await menu(page).getByRole("menuitem", { name: "More models" }).hover();
  await menu(page).locator(".cl-more-models").getByRole("menuitemradio", { name: "Sonnet 5" }).click();
  await expect(button(page).locator(".cl-item-label")).toHaveText("Sonnet 5");
  await expect(model(page, "Sonnet 5").last()).toHaveAttribute("aria-checked", "true");
});

test("the check is the plugin's own, in blue", async ({ page, app }) => {
  await app.thread("short");
  await open(page);
  await settled(page);
  const check = model(page, "Opus 5.6").locator("svg[data-icon=Check]");
  expect(await css(check, "color")).toBe(await paint(page, "var(--cl-blue)"));
  expect((await box(check)).width).toBe(16);
  expect(await shapeOf(check)).toMatch(/^path\("M 3\.8 13\.2/);
});

test("in the dark the menu is a lighter card with visible rows", async ({ page, app }) => {
  await app.dark();
  await app.thread("short");
  await open(page);
  expect(await css(menu(page), "background-color")).toBe("rgb(48, 48, 48)");
  await model(page, "Fable 5.2").hover();
  expect(await css(model(page, "Fable 5.2"), "background-color")).toBe("rgb(61, 61, 61)");
  expect(await css(tab(page, "Claude"), "background-color")).toBe("rgb(61, 61, 61)");
});
