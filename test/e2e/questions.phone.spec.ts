import { box, css, expect, test } from "./fixtures.ts";
import { answer, askThree, card, cornerRoom, own, step } from "./questions.ts";

test.beforeEach(async ({ page, app, world }) => void (await askThree({ page, app, world })));

test("the card with questions has rows for a finger and fits the screen", async ({ page }) => {
  await expect(page.locator("[data-follow-up-composer] form[data-promptbox]")).toBeHidden();
  const at = await box(card(page));
  expect(at.x).toBeGreaterThanOrEqual(12);
  expect(at.right).toBeLessThanOrEqual(402 - 12);
  for (const name of ["Outbox", "Celery", "Leave it", "Other"]) {
    const row = await box(answer(page, name));
    expect(row.height).toBeGreaterThanOrEqual(44);
    expect(row.right).toBeLessThanOrEqual(at.right);
  }
  expect((await box(card(page).getByRole("button", { name: "Next" }))).height).toBe(40);
  expect(await css(answer(page, "Celery").getByText("Celery with retries"), "font-size")).toBe("16px");
  for (const room of await cornerRoom(page, "section[data-expanded] > :nth-child(2)", "section")) expect(room).toBeGreaterThan(0);
});

test("a tap answers and goes on, the preview is under its answer", async ({ page }) => {
  await answer(page, "Celery").tap();
  await expect(step(page)).toHaveText("2 of 3");
  await answer(page, "A refund").tap();
  await card(page).getByRole("button", { name: "Next" }).tap();
  await answer(page, "Card").tap();
  const [row, preview, next] = [await box(answer(page, "Card")), await box(card(page).locator("pre")), await box(answer(page, "Steps"))];
  expect(preview.y).toBeGreaterThanOrEqual(row.bottom);
  expect(preview.bottom).toBeLessThanOrEqual(next.y);
});

test("one tap on Something else brings up the keyboard, with text that does not zoom the page", async ({ page }) => {
  await own(page).tap();
  const field = card(page).locator("textarea");
  await expect(field).toBeFocused();
  expect(parseFloat(await css(field, "font-size"))).toBeGreaterThanOrEqual(16);
  expect((await box(field)).centerY).toBeCloseTo((await box(own(page))).centerY, 0);
});
