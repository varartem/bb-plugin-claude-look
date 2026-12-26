import type { Page } from "@playwright/test";
import { box, css, expect, paint, test } from "./fixtures.ts";
import { answer, askThree, card, cornerRoom, own, step } from "./questions.ts";

const composer = (page: Page) => page.locator("[data-follow-up-composer] form[data-promptbox]");
const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
/** The arrows are named by the questions they lead to. */
const arrow = (page: Page, question: string) => card(page).locator("[data-question-tabs]").getByRole("button", { name: question });
/** What an answer to choose alone lies on. Its letter draws it, for a row of several has none. */
const ground = (page: Page, name: string) => css(answer(page, name).locator("> .rounded-full"), "background-color", "::after");
const FIRST = "How should events be sent";
const SECOND = "Which events are sent?";
const THIRD = "How is the status shown?";

test.describe("the card with questions", () => {
  test.beforeEach(async ({ page, app, world }) => void (await askThree({ page, app, world })));

  test("stands in the place of the message box, with no head and no tabs", async ({ page }) => {
    // The wish: no title and no dashes above, for the step is told below; and no message box beside it.
    await expect(composer(page)).toBeHidden();
    await expect(card(page)).toHaveCount(1);
    await expect(card(page).getByText("3 questions")).toBeHidden();
    await expect(card(page).getByText("Requested by")).toBeHidden();
    for (const name of ["Delivery", "Events", "Status"]) await expect(card(page).getByText(name, { exact: true })).toBeHidden();
    const [at, title, steps, first] = await Promise.all([box(card(page)), box(card(page).locator("[data-markdown-preview]")), box(step(page)), box(answer(page, "Outbox"))]);
    expect(title.y - at.y).toBeLessThan(10);
    expect(first.y).toBeGreaterThanOrEqual(title.bottom);
    expect(at.bottom - steps.centerY).toBeLessThan(26);
    await expect(step(page)).toHaveText("1 of 3");
  });

  test("looks like the message box and the card of Claude", async ({ page }) => {
    expect(await css(card(page), "background-color")).toBe("rgb(255, 255, 255)");
    expect(await css(card(page), "border-radius")).toBe("16px");
    expect(await css(card(page), "border-color")).toBe(await paint(page, "var(--cl-ring)"));
    const [celery, leave] = [await box(answer(page, "Celery")), await box(answer(page, "Leave it"))];
    expect(leave.y - celery.y).toBe(53);
    const tile = answer(page, "Celery").locator("> :first-child");
    expect([(await box(tile)).width, (await box(tile)).height]).toEqual([28, 28]);
    expect(await tile.evaluate((element) => getComputedStyle(element, "::before").content)).toContain("upper-alpha");
    const label = answer(page, "Celery").getByText("Celery with retries");
    expect([await css(label, "font-size"), await css(label, "font-weight")]).toEqual(["14px", "400"]);
    const more = answer(page, "Celery").getByText("Easier to add");
    expect([await css(more, "font-size"), await css(more, "color")]).toEqual(["13px", "rgb(102, 102, 102)"]);
    const title = card(page).locator("[data-markdown-preview]");
    expect([await css(title, "font-size"), await css(title, "font-weight")]).toEqual(["14px", "435"]);
    expect((await box(button(page, "Next"))).height).toBe(28);
    // A row under the pointer, and one that is chosen.
    await answer(page, "Celery").hover();
    expect(await ground(page, "Celery")).toBe("rgb(242, 242, 242)");
  });

  test("tells what is recommended with a badge", async ({ page }) => {
    const label = answer(page, "Outbox").locator("[data-cl-recommended]");
    await expect(label).toHaveText("Outbox table");
    expect(await label.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Recommended"');
    await expect(answer(page, "Celery").locator("[data-cl-recommended]")).toHaveCount(0);
  });

  test("the only answer leads to the next question, the arrows lead back and forth", async ({ page }) => {
    await expect(card(page)).toContainText(FIRST);
    await answer(page, "Celery").click();
    await expect(card(page)).toContainText(SECOND);
    await expect(step(page)).toHaveText("2 of 3");
    await expect(button(page, "Back")).toBeHidden();
    await arrow(page, FIRST).click();
    await expect(card(page)).toContainText(FIRST);
    await expect(answer(page, "Celery")).toHaveAttribute("aria-pressed", "true");
    // It was chosen before, so nothing carries one away from here.
    await page.waitForTimeout(400);
    await expect(step(page)).toHaveText("1 of 3");
    await arrow(page, SECOND).click();
    await arrow(page, THIRD).click();
    await expect(card(page)).toContainText(THIRD);
    const [back, number] = [await box(arrow(page, SECOND)), await box(step(page))];
    expect(back.right).toBeLessThanOrEqual(number.x);
    expect(number.x - back.right).toBeLessThan(6);
  });

  test("changing one's mind in time counts once", async ({ page }) => {
    await answer(page, "Celery").click();
    await answer(page, "Leave it").click({ timeout: 150 }).catch(() => {});
    await expect(step(page)).toHaveText("2 of 3");
    await page.waitForTimeout(400);
    await expect(step(page)).toHaveText("2 of 3");
  });

  test("several answers are counted and wait for Next", async ({ page }) => {
    await arrow(page, SECOND).click();
    const picked = () => card(page).locator("[data-question-form] > :last-child").getAttribute("data-cl-picked");
    expect(await picked()).toBeNull();
    await answer(page, "A new order").click();
    await answer(page, "A refund").click();
    await expect.poll(picked).toBe("2 selected");
    // Beside the number of the question, as in Claude.
    const footer = card(page).locator("[data-question-form] > :last-child");
    expect((await box(footer)).x - (await box(arrow(page, THIRD))).right).toBeLessThan(6);
    await page.waitForTimeout(400);
    await expect(step(page)).toHaveText("2 of 3");
    const mark = answer(page, "A refund").locator("> .rounded");
    expect([(await box(mark)).width, await css(mark, "background-color")]).toEqual([18, "rgb(37, 125, 224)"]);
    // As in Claude: the box is in the middle of its row, the number of answers beside that of the question.
    expect((await box(mark)).centerY).toBeCloseTo((await box(answer(page, "A refund"))).centerY, 0);
    await answer(page, "A refund").click();
    await expect.poll(picked).toBe("1 selected");
    await answer(page, "A new order").click();
    await expect.poll(picked).toBeNull();
    await answer(page, "A new order").click();
    await button(page, "Next").click();
    await expect(card(page)).toContainText(THIRD);
    await expect.poll(picked).toBeNull();
  });

  test("a chosen one of several has a bold check mark and no ground", async ({ page }) => {
    // The complaint: the mark was thinner than Claude's, and the grey rectangles were one sign too many.
    await arrow(page, SECOND).click();
    await answer(page, "A refund").click();
    const grounds = (name: string) => answer(page, name).evaluate((element) => [getComputedStyle(element).backgroundColor, ...[...element.children].flatMap((part) => ["::before", "::after"].map((pseudo) => getComputedStyle(part, pseudo)).filter(({ content, width }) => content !== "none" && parseFloat(width) > 40).map((style) => style.backgroundColor))]);
    for (const name of ["A new order", "A refund"]) {
      await answer(page, name).hover();
      expect(await grounds(name)).toEqual(["rgba(0, 0, 0, 0)"]);
    }
    const mark = answer(page, "A refund").locator("> .rounded");
    const shape = (row: string) => answer(page, row).locator("svg").evaluate((element) => { const { width, color } = getComputedStyle(element), { d, strokeWidth } = getComputedStyle(element.querySelector("path")!) as CSSStyleDeclaration & { d: string }; return { width, color, d, line: (parseFloat(strokeWidth) * parseFloat(width)) / 24 }; });
    const check = await shape("A refund");
    expect(check).toMatchObject({ width: "14px", color: "rgb(255, 255, 255)" });
    expect(check.line).toBeCloseTo(1.23, 1);
    // One of one still has its ground.
    await arrow(page, FIRST).click();
    await answer(page, "Celery").hover();
    expect(await grounds("Celery")).toEqual(["rgba(0, 0, 0, 0)", "rgb(242, 242, 242)"]);
    // Its check mark is the same one a size larger, in blue at the end of the row.
    await arrow(page, SECOND).click();
    await arrow(page, THIRD).click();
    await answer(page, "Card").click();
    expect(await shape("Card")).toMatchObject({ width: "16px", color: "rgb(23, 87, 172)", d: check.d });
    const [row, tick] = [await box(answer(page, "Card")), await box(answer(page, "Card").locator("svg"))];
    expect(tick.centerY).toBeCloseTo(row.centerY, 0);
    expect(row.right - tick.right).toBeCloseTo(10, 0);
  });

  test("letters choose, in any layout, and digits still do", async ({ page }) => {
    // The key of B in the Russian layout.
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyB", key: "и", bubbles: true, cancelable: true })));
    await expect(card(page)).toContainText(SECOND);
    await page.keyboard.press("a");
    await page.keyboard.press("KeyC");
    await expect(answer(page, "A new order")).toHaveAttribute("aria-pressed", "true");
    await expect(answer(page, "A refund")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("3");
    await expect(answer(page, "A refund")).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Meta+b");
    await expect(answer(page, "A cancelled order")).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(card(page)).toContainText(THIRD);
  });

  test("an answer of one's own is written in its row", async ({ page }) => {
    expect(await own(page).locator(".block").evaluate((element) => getComputedStyle(element, "::after").content)).toBe('"Something else"');
    const row = await box(own(page));
    await own(page).click();
    const field = card(page).locator("textarea");
    await expect(field).toBeFocused();
    expect((await box(own(page))).height).toBe(row.height);
    const [at, now] = [await box(field), await box(own(page))];
    expect(at.centerY).toBeCloseTo(now.centerY, 0);
    expect(at.x).toBeCloseTo((await box(answer(page, "Celery").getByText("Celery with retries"))).x, 0);
    await expect(own(page).locator(".block")).toBeHidden();
    // The microphone stands where the check mark would be.
    await expect(own(page).locator("svg")).toBeHidden();
    // Letters are letters here.
    await page.keyboard.type("abc");
    await expect(field).toHaveValue("abc");
    await expect(step(page)).toHaveText("1 of 3");
    await field.fill("one two three ".repeat(24));
    expect((await box(field)).height).toBeGreaterThan(at.height + 15);
    expect((await box(step(page))).y).toBeGreaterThanOrEqual((await box(field)).bottom);
    await page.keyboard.press("Enter");
    await expect(card(page)).toContainText(SECOND);
  });

  test("shows beside the answers what the chosen one looks like", async ({ page }) => {
    await arrow(page, SECOND).click();
    await arrow(page, THIRD).click();
    await answer(page, "Card").click();
    const preview = card(page).locator("pre");
    await expect(preview).toContainText("Order 1024");
    const [at, chosen, around] = [await box(preview), await box(answer(page, "Card")), await box(card(page))];
    expect(at.x).toBeGreaterThanOrEqual(chosen.right);
    expect(at.y).toBeCloseTo(chosen.y, 0);
    expect(at.right).toBeLessThanOrEqual(around.right);
    expect(chosen.height).toBe(53);
    await answer(page, "Steps").click();
    await expect(preview).toContainText("Packed");
    await page.waitForTimeout(300);
    await expect(step(page)).toHaveText("3 of 3");
  });

  test("is sent when everything is answered, and gives the message box back", async ({ page }) => {
    await answer(page, "Celery").click();
    await answer(page, "A new order").click();
    await arrow(page, THIRD).click();
    await expect(button(page, "Submit answer")).toBeDisabled();
    await answer(page, "JSON").click();
    await button(page, "Submit answer").click();
    await expect(card(page)).toHaveCount(0);
    await expect(composer(page)).toBeVisible();
  });

  test("in a low window its answers scroll and the buttons stay", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 380 });
    const scroller = card(page).locator("> :nth-child(2)");
    expect(await scroller.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(10);
    const at = await box(card(page));
    for (const part of [button(page, "Next"), step(page)]) expect((await box(part)).bottom).toBeLessThanOrEqual(at.bottom);
    for (const room of await cornerRoom(page, "section[data-expanded] > :nth-child(2)", "section")) expect(room).toBeGreaterThan(0);
  });

  test("Escape folds it into its title, to read the chat", async ({ page }) => {
    await answer(page, "Celery").focus();
    await page.keyboard.press("Escape");
    const title = page.locator("[data-testid=plugin-interaction-shell]");
    await expect(title.getByText("3 questions")).toBeVisible();
    expect((await box(title)).height).toBeLessThan(50);
    await title.getByRole("button", { name: "Show details" }).click();
    await expect(card(page)).toContainText(FIRST);
  });
});

test("one question of the agent itself has the same card, without a number", async ({ page, app, world }) => {
  await app.thread(await world.start("Asks one", "Ask me"));
  await expect(card(page)).toContainText("Which database should the tests use?");
  await expect(card(page).getByText("Question", { exact: true })).toBeHidden();
  await expect(card(page).getByText(/\d of \d/)).toHaveCount(0);
  expect(await css(card(page), "border-radius")).toBe("16px");
  // The last answer is not sent by itself.
  await answer(page, "PostgreSQL").click();
  await page.waitForTimeout(400);
  await expect(card(page)).toHaveCount(1);
  await button(page, "Submit answer").click();
  await expect(page.getByText("Then PostgreSQL it is.")).toBeVisible();
  await expect(composer(page)).toBeVisible();
});

test("is dark in the dark", async ({ page, app, world }) => {
  await app.dark();
  await askThree({ page, app, world });
  expect(await css(card(page), "background-color")).toBe("rgb(25, 25, 25)");
  await answer(page, "Celery").hover();
  expect(await ground(page, "Celery")).toBe("rgb(42, 42, 42)");
});
