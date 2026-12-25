import type { Page } from "@playwright/test";
import { box, css, expect, paint, QUEUE, SANS, settled, test, type App, type World } from "./fixtures.ts";

type Id = `thr_${string}`;
const card = (page: Page) => page.getByRole("region", { name: "Queued messages" });
const title = (page: Page) => page.getByRole("button", { name: "Toggle queued messages" });
const rows = (page: Page) => page.locator("[data-queued-message-row]");
const form = (page: Page) => page.locator("form[data-promptbox]").last();
const textOf = (page: Page, row: number) => rows(page).nth(row).locator(".truncate").first();
const away = (page: Page) => page.mouse.move(900, 120);

async function open(page: Page, app: App, world: World, texts?: string[]) {
  const id = (await world.queue(texts)) as Id;
  await app.thread(id);
  if ((await title(page).getAttribute("aria-expanded")) !== "true") await title(page).click();
  await expect(rows(page)).toHaveCount((texts ?? QUEUE).length);
  await away(page);
  await settled(page);
  return id;
}

test.describe("the queue", () => {
  test("is a white card of its own, as wide as the message box", async ({ page, app, world }) => {
    // The complaint: a grey drawer that sticks out from under the message box.
    await open(page, app, world);
    const [queue, shell] = [await box(card(page)), await box(form(page))];
    expect([queue.x, queue.width]).toEqual([shell.x, shell.width]);
    expect(shell.y - queue.bottom).toBe(8);
    expect(await css(card(page), "background-color")).toBe(await css(form(page), "background-color"));
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(await css(card(page), `border-${side}-color`)).toBe(await css(form(page), `border-${side}-color`));
      expect(await css(card(page), `border-${side}-width`)).toBe("1px");
    }
    for (const corner of ["top-left", "bottom-right"]) expect(await css(card(page), `border-${corner}-radius`)).toBe("14px");
  });

  test("has the number beside the word and one arrow", async ({ page, app, world }) => {
    await open(page, app, world);
    const word = await box(title(page).getByText("Queue"));
    const number = await box(page.locator("[data-queued-messages-count]"));
    expect(number.x - word.right).toBeLessThanOrEqual(8);
    expect(number.x).toBeGreaterThan(word.right);
    expect(await css(page.locator("[data-queued-messages-count]"), "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await css(title(page), "mask-image", "::after")).toContain("m4 6.25 4 4 4-4");
    // bb's second arrow, in a strip of its own at the bottom.
    await expect(page.locator('button[aria-label="Collapse queued messages"]')).toBeHidden();
  });

  test("the title folds it and opens it again", async ({ page, app, world }) => {
    await open(page, app, world);
    const { height } = await box(card(page));
    await title(page).click();
    await expect(rows(page).first()).toBeHidden();
    expect((await box(card(page))).height).toBe(38);
    expect(await css(title(page), "rotate", "::after")).toBe("180deg");
    // Folded it still says what comes at a set time.
    await expect(title(page)).toContainText(/Scheduled for/);
    const number = await box(page.locator("[data-queued-messages-count]"));
    expect((await box(title(page).locator("[data-queued-message-wait]"))).x).toBeGreaterThan(number.right);
    await title(page).click();
    await expect(rows(page).first()).toBeVisible();
    expect((await box(card(page))).height).toBe(height);
  });

  test("is as high as what is in it", async ({ page, app, world }) => {
    await open(page, app, world, ["One", "Two"]);
    expect((await box(card(page))).bottom - (await box(rows(page).last())).bottom).toBeLessThanOrEqual(6);
  });

  test("scrolls when it is long, and leaves room for the chat", async ({ page, app, world }) => {
    await open(page, app, world, Array.from({ length: 14 }, (_, index) => `Step ${index + 1}`));
    expect((await box(card(page))).height).toBe(360);
    await rows(page).last().scrollIntoViewIfNeeded();
    const last = await box(rows(page).last());
    expect(last.bottom).toBeLessThanOrEqual((await box(card(page))).bottom);
  });
});

test.describe("a message in the queue", () => {
  test("starts on the edge of the title, without lines between messages", async ({ page, app, world }) => {
    // The complaint: an empty space on the left and a grid of lines.
    await open(page, app, world);
    const edge = (await box(title(page).getByText("Queue"))).x;
    for (let row = 0; row < QUEUE.length; row += 1) {
      expect((await box(textOf(page, row))).x).toBe(edge);
      expect(await css(rows(page).nth(row), "border-bottom-width")).toBe("0px");
    }
    await expect(page.locator("[data-queued-message-group-divider] button")).toHaveCSS("opacity", "0");
  });

  test("is set like the rest of the look, on one line", async ({ page, app, world }) => {
    await open(page, app, world);
    expect(await css(textOf(page, 0), "font-size")).toBe("14px");
    expect(await css(textOf(page, 0), "line-height")).toBe("20px");
    expect(await css(textOf(page, 0), "font-family")).toMatch(SANS);
    expect((await box(rows(page).nth(0))).height).toBe(32);
    expect(await css(textOf(page, 1).locator("code"), "font-size")).toBe("13px");
  });

  test("with a time says it on a second line", async ({ page, app, world }) => {
    await open(page, app, world);
    const wait = rows(page).last().locator("[data-queued-message-wait]");
    await expect(wait).toContainText(/Scheduled for .*2:15/);
    expect(await css(wait, "font-size")).toBe("12px");
    expect(await css(wait, "color")).toBe(await paint(page, "var(--subtle-foreground)"));
    expect((await box(wait)).x).toBe((await box(textOf(page, 3))).x);
  });

  test("under the pointer: a shade, a handle in the margin, what can be done", async ({ page, app, world }) => {
    await open(page, app, world);
    const row = rows(page).nth(1);
    const before = await box(textOf(page, 1));
    await expect(row.locator("[data-queued-message-attachment]")).toHaveCSS("opacity", "1");
    await row.hover();
    await settled(page);
    expect(await css(row, "background-color")).toBe(await paint(page, "var(--cl-hover)"));
    expect(await css(row, "border-radius")).toBe("8px");
    const handle = await box(row.getByRole("button", { name: /^Reorder/ }));
    expect(handle.right).toBeLessThanOrEqual(before.x);
    expect((await box(textOf(page, 1))).x, "nothing moves").toBe(before.x);
    const actions = row.locator("[data-queued-message-actions]");
    await expect(actions).toHaveCSS("opacity", "1");
    // The buttons lie on the shade, not on a patch of another colour.
    expect(await css(actions, "background-color")).toBe(await css(row, "background-color"));
    for (const button of await actions.getByRole("button").all()) {
      expect([(await box(button)).width, (await box(button)).height]).toEqual([28, 28]);
      expect(await css(button, "border-radius")).toBe("7px");
    }
    await expect(row.locator("[data-queued-message-attachment]")).toHaveCSS("opacity", "0");
  });

  test("can be dragged to another place", async ({ page, app, world }) => {
    const threadId = await open(page, app, world);
    const { list } = world.bb.sdk.threads.queuedMessages;
    await rows(page).nth(2).hover();
    const handle = await box(rows(page).nth(2).getByRole("button", { name: /^Reorder/ }));
    await page.mouse.move(handle.centerX, handle.centerY);
    await page.mouse.down();
    await page.mouse.move(handle.centerX, handle.centerY - 20, { steps: 4 });
    await page.mouse.move(handle.centerX, (await box(rows(page).first())).y + 4, { steps: 6 });
    await page.mouse.up();
    await expect(textOf(page, 0)).toHaveText(/And clean up/);
    await expect.poll(async () => JSON.stringify((await list({ threadId }))).indexOf("And clean up")).toBeLessThan(JSON.stringify(await list({ threadId })).indexOf("Then run"));
  });

  test("those that go together end with a line", async ({ page, app, world }) => {
    await open(page, app, world);
    const divider = page.locator("[data-queued-message-group-divider]");
    expect(await css(divider, "content", "::before"), "one message is no group").toBe("none");
    await rows(page).first().hover();
    const button = divider.getByRole("button");
    await expect(button).toHaveCSS("opacity", "1");
    const from = await box(button);
    await page.mouse.move(from.centerX, from.centerY);
    await page.mouse.down();
    await page.mouse.move(from.centerX, from.centerY + 12, { steps: 3 });
    await page.mouse.move(from.centerX, from.centerY + 34, { steps: 6 });
    await expect(button, "stays in the hand").toHaveCSS("opacity", "1");
    await page.mouse.up();
    await expect(rows(page).nth(1)).toHaveAttribute("data-queued-message-group-boundary-row", "");
    expect(await css(divider, "border-top-color", "::before")).toBe(await paint(page, "var(--cl-line)"));
    expect(await css(divider, "border-top-width", "::before")).toBe("1px");
  });

  test("is edited in its place", async ({ page, app, world }) => {
    await open(page, app, world);
    await rows(page).nth(2).hover();
    await rows(page).nth(2).getByRole("button", { name: /^Edit/ }).click();
    const editor = page.locator("[data-queued-message-inline-editor] .ProseMirror");
    await expect(editor).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    const [frame, queue] = [await box(page.locator("[data-queued-message-inline-editor] form")), await box(card(page))];
    expect(frame.x).toBeGreaterThan(queue.x);
    expect(frame.right).toBeLessThan(queue.right);
    expect(frame.bottom).toBeLessThanOrEqual(queue.bottom);
    expect(await css(textOf(page, 0), "line-height"), "the others stay as they were").toBe("20px");
    await editor.fill("And clean up the fixtures");
    await page.keyboard.press("Enter");
    await expect(rows(page)).toHaveCount(4);
    await expect(textOf(page, 2)).toHaveText(/clean up the fixtures/);
  });

  test("can be deleted", async ({ page, app, world }) => {
    await open(page, app, world, ["One", "Two"]);
    await rows(page).first().hover();
    await page.getByRole("button", { name: "Delete queued message 1" }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator("[data-queued-messages-count]")).toHaveText("1");
  });

  test("the dark queue is as dark as the message box", async ({ page, app, world }) => {
    await app.dark();
    await open(page, app, world);
    expect(await css(card(page), "background-color")).toBe("rgb(25, 25, 25)");
    await rows(page).first().hover();
    expect(await css(rows(page).first(), "background-color")).toBe("rgb(42, 42, 42)");
    expect(await css(rows(page).first().locator("[data-queued-message-actions]"), "background-color")).toBe("rgb(42, 42, 42)");
  });
});

test.describe("when to send", () => {
  const dialog = (page: Page) => page.getByRole("dialog", { name: /^(Send later|Change send time)$/ });
  const when = (page: Page) => page.getByRole("combobox", { name: "When to send" });
  async function later(page: Page, app: App) {
    await app.thread("short");
    await page.locator(".ProseMirror").fill("Write to the team");
    await page.locator('button[aria-label="Send options"]').click();
    await page.getByRole("menuitem", { name: "Send later" }).click();
    await expect(dialog(page)).toBeVisible();
    await settled(page);
  }

  test("is a small window with round corners", async ({ page, app }) => {
    await later(page, app);
    const frame = dialog(page);
    expect((await box(frame)).width).toBe(440);
    expect(await css(frame, "border-radius")).toBe("16px");
    expect(await css(frame, "padding")).toBe("20px");
    expect(await css(frame, "font-family")).toMatch(SANS);
    const cross = await box(frame.getByRole("button", { name: "Close" }));
    expect([cross.width, cross.height]).toEqual([28, 28]);
    for (const name of ["Cancel", "Schedule send"]) {
      const button = frame.getByRole("button", { name });
      expect((await box(button)).height).toBe(32);
      expect(await css(button, "border-radius")).toBe("8px");
    }
    expect(await css(frame.getByRole("button", { name: "Schedule send" }), "background-color")).toBe(await paint(page, "var(--foreground)"));
  });

  test("says the time as text, not in a grey block", async ({ page, app }) => {
    await later(page, app);
    const answer = dialog(page).locator("[aria-live=polite]");
    await expect(answer).toContainText(/Sends today at 1:30/);
    expect(await css(answer, "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect((await box(answer.locator("p").first())).x).toBe((await box(when(page))).x);
  });

  test("the times open under their field, as wide as it", async ({ page, app }) => {
    await later(page, app);
    expect(await css(when(page), "border-radius")).toBe("10px");
    await when(page).click();
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await settled(page);
    // By its label: with the list open the field is hidden from assistive software.
    const [field, menu] = [await box(page.locator('[aria-label="When to send"]')), await box(list)];
    expect(menu.x).toBe(field.x);
    expect(menu.width).toBeCloseTo(field.width, 0);
    expect(await css(list, "border-radius")).toBe("14px");
    expect(await css(list.getByRole("option", { name: "In 1 hour" }).locator("[data-icon=Check]"), "color")).toBe(await paint(page, "var(--cl-blue)"));
    await list.getByRole("option", { name: "In 2 hours" }).click();
    await expect(dialog(page).locator("[aria-live=polite]")).toContainText(/2:30/);
  });

  test("a date and a time have quiet fields", async ({ page, app }) => {
    await later(page, app);
    await when(page).click();
    await page.getByRole("option", { name: "Custom date and time" }).click();
    for (const name of ["Date", "Time"]) {
      const field = dialog(page).getByLabel(name, { exact: true });
      await expect(field).toBeVisible();
      expect(await css(field, "border-radius")).toBe("10px");
      expect(await css(field, "font-size")).toBe("14px");
      expect(await css(field, "border-top-color")).toBe(await paint(page, "var(--cl-ring)"));
    }
    await dialog(page).getByLabel("Time", { exact: true }).fill("16:45");
    await expect(dialog(page).locator("[aria-live=polite]")).toContainText(/tomorrow at 4:45/);
  });

  test("the field in use has a soft ring, not a blue one", async ({ page, app }) => {
    await later(page, app);
    await when(page).focus();
    expect(await css(when(page), "box-shadow")).toBe("rgba(0, 0, 0, 0.1) 0px 0px 0px 3px");
  });

  test("puts the message into the queue, where its time can be changed", async ({ page, app, world }) => {
    const id = (await world.queue(["One"])) as Id;
    await app.thread(id);
    await page.locator(".ProseMirror").fill("Write to the team");
    await page.locator('button[aria-label="Send options"]').click();
    await page.getByRole("menuitem", { name: "Send later" }).click();
    await dialog(page).getByRole("button", { name: "Schedule send" }).click();
    await expect(dialog(page)).toBeHidden();
    if ((await title(page).getAttribute("aria-expanded")) !== "true") await title(page).click();
    const row = rows(page).filter({ hasText: "Write to the team" });
    await expect(row.locator("[data-queued-message-wait]")).toContainText(/Scheduled for/);
    await row.hover();
    await row.getByRole("button", { name: /^Change when/ }).click();
    await expect(dialog(page)).toHaveAccessibleName("Change send time");
    await settled(page);
    const remove = dialog(page).getByRole("button", { name: "Remove send time" });
    // Its text, not its padding, stands on the edge of the fields.
    expect((await box(remove)).x + 12).toBe((await box(when(page))).x);
    await remove.click();
    await expect(dialog(page)).toBeHidden();
    await expect(row.getByText(/Scheduled for/)).toHaveCount(0);
  });

  test("in the dark its fields can be told from the window", async ({ page, app }) => {
    await app.dark();
    await later(page, app);
    expect(await css(dialog(page), "background-color")).toBe("rgb(48, 48, 48)");
    expect(await css(when(page), "border-top-color")).toBe("rgb(92, 92, 92)");
  });

  test("other windows of bb have the same frame", async ({ page, app }) => {
    await app.thread("filling");
    await page.locator('header button[aria-label="Thread actions"]').click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const frame = page.getByRole("dialog", { name: /Delete thread/ });
    await expect(frame).toBeVisible();
    await settled(page);
    expect(await css(frame, "border-radius")).toBe("16px");
    expect((await box(frame.getByRole("button", { name: "Cancel" }))).height).toBe(32);
    await frame.getByRole("button", { name: "Cancel" }).click();
  });
});
