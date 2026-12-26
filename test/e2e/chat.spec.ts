import type { Locator, Page } from "@playwright/test";
import { box, css, expect, names, paint, SANS, test } from "./fixtures.ts";

const view = (page: Page) => page.locator("[data-thread-window] [data-page-scroll-viewport]");
const answer = (page: Page) => page.locator("[data-message-column=assistant] > * [data-markdown-preview], [data-message-column=assistant] [data-markdown-preview]").first();
const question = (page: Page) => page.locator('[data-message-column=""]').first();
const actions = (page: Page, of: "mine" | "its") => (of === "mine" ? question(page) : page.locator("[data-message-column=assistant]").last()).locator(".absolute.w-max");
/** With the wheel: bb takes back a jump made by a script right after a thread was opened. */
async function top(page: Page) {
  await page.mouse.move(880, 500);
  await expect(async () => {
    await page.mouse.wheel(0, -20_000);
    expect(await view(page).evaluate((element) => element.scrollTop)).toBe(0);
  }).toPass();
}
const EDGE = 420;

test.describe("the column", () => {
  test("is 960px with the message box, text no longer than 864px", async ({ page, app }) => {
    await app.thread("rich");
    const paragraph = await box(answer(page).locator("> p").nth(1));
    expect(paragraph.x).toBe(EDGE);
    expect(paragraph.width).toBe(864);
    const table = await box(answer(page).locator("[data-wide-block] table").first());
    expect([table.x, table.width]).toEqual([EDGE, 920]);
    const code = await box(answer(page).locator(".bg-surface-recessed:has(> pre)").first());
    expect([code.x, code.width]).toEqual([EDGE, 920]);
    const shell = await box(page.locator("form[data-promptbox]"));
    expect([shell.x, shell.width]).toEqual([400, 960]);
  });

  test("text runs up to the message box, without a fade over it", async ({ page, app }) => {
    await app.thread("rich");
    await expect(page.locator('[data-scroll-footer] [data-overflow-fade="above"]')).toBeHidden();
  });

  test("pages shown in the chat are as wide as the chat", async ({ page, app }) => {
    // The complaint: they were wider than the dialogue.
    await app.thread("page");
    const frame = page.locator("[data-message-column=assistant] iframe");
    await expect(frame).toBeVisible();
    await expect.poll(async () => (await box(frame)).width).toBe(920);
    expect((await box(frame)).x).toBe(EDGE);
  });

  test("shrinks with the window and never scrolls sideways", async ({ page, app }) => {
    for (const width of [1100, 900, 800]) {
      await page.setViewportSize({ width, height: 800 });
      await app.thread("rich");
      const wide = await view(page).evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(wide, `${width}px`).toBeLessThanOrEqual(0);
      const shell = await box(page.locator("form[data-promptbox]"));
      expect(shell.x - 320).toBeGreaterThanOrEqual(12);
      expect(width - shell.right).toBeGreaterThanOrEqual(12);
    }
  });
});

test.describe("text", () => {
  test("is 15px on 21px in the weight of Claude", async ({ page, app }) => {
    await app.thread("rich");
    const paragraph = answer(page).locator("> p").first();
    expect(await css(paragraph, "font-size")).toBe("15px");
    expect(await css(paragraph, "line-height")).toBe("21px");
    expect(await css(paragraph, "font-family")).toMatch(SANS);
    expect(await css(page.locator("body"), "font-weight")).toBe("400");
    expect(await css(page.locator("body"), "-webkit-font-smoothing")).toBe("antialiased");
    expect(await css(answer(page).locator("strong"), "font-weight")).toBe("580");
  });

  test("headings differ by weight, only the first is larger", async ({ page, app }) => {
    await app.thread("rich");
    const sizes = await Promise.all(["h1", "h2", "h3", "h4"].map((tag) => css(answer(page).locator(`> ${tag}`), "font-size")));
    expect(sizes).toEqual(["18px", "15px", "15px", "15px"]);
    for (const tag of ["h1", "h2", "h3", "h4"]) {
      const heading = answer(page).locator(`> ${tag}`);
      expect(await css(heading, "font-weight")).toBe("600");
      expect([await css(heading, "margin-top"), await css(heading, "margin-bottom")]).toEqual(["26px", "10px"]);
    }
  });

  test("dots and numbers stand on one line, second-level dots are rings", async ({ page, app }) => {
    await app.thread("rich");
    const list = answer(page).locator("> ul.list-disc").first();
    const item = list.locator("> li").first();
    const dot = await item.evaluate((element) => { const { width, height, left, backgroundColor, listStyleType } = getComputedStyle(element, "::before"); return { width, height, left, backgroundColor, own: getComputedStyle(element.parentElement!).listStyleType, listStyleType }; });
    expect(dot).toMatchObject({ width: "5px", height: "5px", left: "-20px", own: "none" });
    expect(dot.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    const ring = await list.locator("ul.list-disc > li").first().evaluate((element) => getComputedStyle(element, "::before").backgroundColor);
    expect(ring).toBe("rgba(0, 0, 0, 0)");
    expect((await box(item)).x - EDGE).toBe(33);
    const numbers = answer(page).locator("> ol.list-decimal > li");
    expect((await box(numbers.first())).x).toBe((await box(numbers.last())).x);
    expect((await box(numbers.first())).x - EDGE).toBeGreaterThan(33);
  });

  test("inline code is a quiet chip that does not make its line taller", async ({ page, app }) => {
    await app.thread("rich");
    const chip = answer(page).locator("> p code").first();
    expect(await css(chip, "background-color")).toBe(await paint(page, "var(--surface-recessed-solid)"));
    expect(await css(chip, "border-radius")).toBe("5px");
    expect(await css(chip, "padding")).toBe("1px 4px");
    expect((await box(answer(page).locator("> p").first())).height % 21).toBe(0);
  });

  test("links are blue and underlined, without bb's little arrow", async ({ page, app }) => {
    await app.thread("rich");
    const link = answer(page).locator("a").last();
    expect(await css(link, "color")).toBe("rgb(23, 87, 172)");
    expect(await css(link, "text-decoration-line")).toBe("underline");
    await expect(answer(page).locator('a svg[data-icon="ExternalLink"]').first()).toBeHidden();
  });

  test("a quote has a grey rule, not a blue one", async ({ page, app }) => {
    await app.thread("rich");
    expect(await css(answer(page).locator("> blockquote"), "border-left-color")).toBe(await paint(page, "var(--cl-ring)"));
  });
});

test.describe("tables", () => {
  test("have rules between the rows and nothing else", async ({ page, app }) => {
    await app.thread("rich");
    const table = answer(page).locator("table").first();
    const cell = table.locator("tbody tr").first().locator("td").first();
    expect(await css(cell, "border-bottom-width")).toBe("1px");
    expect(await css(cell, "border-bottom-color")).toBe(await paint(page, "var(--cl-line)"));
    expect(await css(cell, "border-left-width")).toBe("0px");
    expect(await css(table.locator("tbody tr").last().locator("td"), "border-bottom-width")).toBe("0px");
    expect(await css(table.locator("thead"), "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await css(table.locator("th"), "font-weight")).toBe("580");
    expect((await box(table.locator("th").first())).x).toBe(EDGE);
  });

  test("never break words; a wide one scrolls inside the chat", async ({ page, app }) => {
    await app.thread("rich");
    const wide = answer(page).locator("[data-wide-block]").last();
    const inner = wide.locator("> div");
    const [scrolls, clips] = await inner.evaluate((element) => [element.scrollWidth, element.clientWidth]);
    expect(clips).toBe(920);
    expect(scrolls).toBeGreaterThan(clips);
    const word = wide.locator("td").first();
    expect(await css(word, "overflow-wrap")).toBe("break-word");
    expect((await box(word)).height).toBeLessThan(21 * 2 + 17);
  });
});

test.describe("code blocks", () => {
  test("have the language in the corner and the buttons in the other", async ({ page, app }) => {
    await app.thread("rich");
    const block = answer(page).locator(".bg-surface-recessed:has(> pre)").first();
    const name = block.locator(".uppercase");
    await expect(name).toHaveText(/python/i);
    expect(await css(name, "text-transform")).toBe("lowercase");
    expect(await css(name, "font-family")).toMatch(SANS);
    expect(await css(block, "border-radius")).toBe("10px");
    const at = await box(block);
    const buttons = block.locator("[data-clipboard-ignore] button");
    for (const button of await buttons.all()) {
      const own = await box(button);
      expect([own.width, own.height]).toEqual([28, 28]);
      expect(own.y - at.y).toBeLessThan(12);
      expect((await box(button.locator("svg"))).width).toBe(16);
    }
    expect(at.right - (await box(buttons.last())).right).toBeLessThan(10);
  });

  test("without a language start right with the text, no empty corner", async ({ page, app }) => {
    // The complaint: an empty space in the upper left corner.
    await app.thread("rich");
    const block = answer(page).locator(".bg-surface-recessed:has(> pre)").last();
    const text = await block.locator("pre code").evaluate((code) => { const range = document.createRange(); range.selectNodeContents(code); return range.getBoundingClientRect().top; });
    expect(text - (await box(block)).y).toBeLessThan(16);
    expect((await box(block)).height).toBe(62);
    expect(await css(block.locator("pre code"), "--sh-keyword")).toBe("currentColor");
  });

  test("long lines scroll until they are wrapped", async ({ page, app }) => {
    await app.thread("rich");
    const block = answer(page).locator(".bg-surface-recessed:has(> pre)").first();
    const before = (await box(block)).height;
    expect(await block.locator("pre").evaluate((pre) => pre.scrollWidth > pre.clientWidth)).toBe(true);
    await block.hover();
    await block.locator('button[aria-label="Wrap lines"]').click();
    expect(await block.locator("pre").evaluate((pre) => pre.scrollWidth <= pre.clientWidth)).toBe(true);
    expect((await box(block)).height).toBeGreaterThan(before);
  });
});

test.describe("one's own message", () => {
  test("is a grey bubble on the right", async ({ page, app }) => {
    await app.thread("rich");
    await top(page);
    const bubble = question(page).locator(".rounded-xl.border.bg-surface-recessed");
    const at = await box(bubble);
    expect(at.right).toBe(EDGE + 920);
    expect(await css(bubble, "background-color")).toBe("rgb(243, 243, 243)");
    expect(await css(bubble, "border-radius")).toBe("12px");
    expect(await css(bubble, "padding")).toBe("11px 16px");
    expect(await css(bubble.locator("p"), "font-size")).toBe("15px");
  });

  test("its buttons stand clear of the bubble, also under the pointer", async ({ page, app }) => {
    // The complaint: the shade of Copy and Edit lay over the message.
    await app.thread("rich");
    await top(page);
    const bubble = await box(question(page).locator(".rounded-xl.border.bg-surface-recessed"));
    await question(page).hover();
    const buttons = actions(page, "mine").locator("button:visible");
    for (const button of await buttons.all()) {
      await button.hover();
      const at = await box(button);
      expect([at.width, at.height]).toEqual([26, 26]);
      expect(at.y - bubble.bottom).toBeGreaterThanOrEqual(6);
      expect(at.right).toBeLessThanOrEqual(bubble.right);
      expect(await css(button, "background-color")).toBe(await paint(page, "var(--cl-hover)"));
      expect((await box(button.locator("svg"))).width).toBe(15);
    }
  });

  test("has the time first, Copy last at the corner, and no “…”", async ({ page, app }) => {
    await app.thread("rich");
    await top(page);
    await question(page).hover();
    const labels = await actions(page, "mine").locator("button:visible").evaluateAll((list) => list.map((button) => [button.getBoundingClientRect().x, button.ariaLabel] as const).sort((a, b) => a[0] - b[0]).map(([, label]) => label));
    expect(labels).toEqual(["Add to chat", "Copy link", "Edit message", "Copy message"]);
    const time = await box(actions(page, "mine").locator("time"));
    expect(time.right).toBeLessThan((await box(actions(page, "mine").locator("button:visible"))).x);
    expect((await box(actions(page, "mine").locator('button[aria-label="Copy message"]'))).right).toBe(EDGE + 920);
  });

  test("a short one leaves enough room for the buttons", async ({ page, app }) => {
    await app.thread("short");
    await question(page).hover();
    const row = await box(actions(page, "mine"));
    expect(row.right).toBeLessThanOrEqual(EDGE + 920);
    expect((await box(question(page).locator(".group\\/message"))).width).toBeGreaterThanOrEqual(220);
  });

  test("a picture stands on its own, without a blue frame", async ({ page, app }) => {
    await app.thread("image");
    const frame = question(page).locator(".border-surface-selected-border").first();
    await expect(frame).toBeVisible();
    expect(await css(frame, "border-top-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await css(frame, "border-radius")).toBe("10px");
  });
});

test.describe("what one can do with an answer", () => {
  test("is a row of icons: copy, fork, quote, link; nothing under “…”", async ({ page, app }) => {
    // The complaint: useful things were hidden behind three dots.
    await app.thread("short");
    const row = actions(page, "its");
    await row.hover();
    const labels = await row.locator("button:visible").evaluateAll((list) => list.map((button) => button.ariaLabel));
    expect(labels.slice(0, 4)).toEqual(["Copy message", "Fork into new thread", "Add to chat", "Copy link"]);
    expect(labels).not.toContain("Message actions");
    const boxes = await Promise.all((await row.locator("button:visible").all()).map((button) => box(button)));
    for (const [index, at] of boxes.entries()) {
      expect([at.width, at.height]).toEqual([26, 26]);
      if (index) expect(at.x).toBe(boxes[index - 1].right);
    }
    expect((await box(row.locator("button:visible svg"))).x, "the first icon is on the edge of the text, give or take its own padding").toBeLessThan(EDGE + 8);
  });

  test("the quote in the message box has a grey rule, too", async ({ page, app }) => {
    await app.thread("short");
    await actions(page, "its").hover();
    await actions(page, "its").locator('button[aria-label="Add to chat"]').click();
    const quote = page.locator("form[data-promptbox] blockquote");
    expect(await css(quote, "border-left-color")).toBe(await paint(page, "var(--cl-ring)"));
    expect(await css(quote, "border-left-width")).toBe("2px");
  });

  test("Add to chat puts the answer into the message box", async ({ page, app }) => {
    await app.thread("short");
    await actions(page, "its").locator('button[aria-label="Add to chat"]').click();
    await expect(page.locator(".ProseMirror")).toContainText("Done.");
    await expect(page.locator(".ProseMirror")).toBeFocused();
    await page.evaluate(() => localStorage.clear());
  });

  test("Copy link copies an address that opens at the message", async ({ page, app, context, world }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: world.bb.url });
    await page.addInitScript(() => {
      // Kept in the page: the clipboard of the machine is the user's.
      const held = { text: "" };
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void (held.text = text), write: async (items: ClipboardItem[]) => void (held.text = await (await items[0].getType("text/plain")).text()), readText: async () => held.text } });
    });
    await app.thread("short");
    await actions(page, "its").locator('button[aria-label="Copy link"]').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`^${world.bb.url}/.*${world.threads.short}`));
  });

  test("Fork opens a new thread that goes on from here", async ({ page, app, world }) => {
    await app.thread("short");
    await actions(page, "its").locator('button[aria-label="Fork into new thread"]').click();
    await expect(page).not.toHaveURL(new RegExp(world.threads.short), { timeout: 8_000 });
    await expect(page.locator("[data-message-column=assistant]").first()).toContainText("Done.");
  });
});

test.describe("finished work", () => {
  const worked = (page: Page) => page.getByRole("button", { name: /^Worked for/ });
  async function unfold(page: Page) {
    await top(page);
    await worked(page).click();
    await expect(worked(page)).toHaveAttribute("aria-expanded", "true");
    const summary = page.getByRole("button", { name: /^Ran 2 commands/ });
    await summary.click();
    await expect(page.getByText("Ran agent").first()).toBeVisible();
    await page.waitForTimeout(250);
  }

  test("is one grey line on the edge of the text", async ({ page, app }) => {
    await app.thread("rich");
    await top(page);
    expect((await box(worked(page))).x).toBe(EDGE);
    expect(await css(worked(page).locator("span"), "color")).toBe(await paint(page, "var(--subtle-foreground)"));
    expect(await css(worked(page), "font-size")).toBe("14px");
  });

  test("unfolds without the rule on the left, every line on one edge", async ({ page, app }) => {
    // The complaint: the vertical rule looked odd.
    await app.thread("rich");
    await unfold(page);
    const rules = await page.locator('[data-timeline-row-id] [class*="before:bg-border-seam"]').evaluateAll((list) => list.map((element) => getComputedStyle(element, "::before").content));
    expect(rules.length).toBeGreaterThan(0);
    expect(new Set(rules)).toEqual(new Set(["none"]));
    const edges = await page.locator("[data-timeline-items] > [data-timeline-row-id] .group\\/timeline-row > button").evaluateAll((list) => list.filter((button) => button.getBoundingClientRect().height > 0).map((button) => button.getBoundingClientRect().x));
    expect(edges.length).toBeGreaterThan(3);
    expect(Math.min(...edges)).toBe(EDGE);
    expect(new Set(edges.map((edge) => edge - EDGE)).size, "levels").toBeLessThanOrEqual(3);
  });

  test("“Working…” stays on the edge of the text when the chat is scrolled up", async ({ page, app, world }) => {
    // The complaint: 8px to the right as soon as the chat is not at its very end.
    await page.setViewportSize({ width: 1440, height: 420 });
    await app.thread((await world.queue(["One"])) as `thr_${string}`);
    const working = page.getByText("Working...", { exact: true });
    await expect(page.locator("[data-scroll-attached]")).toHaveCount(1);
    expect((await box(working)).x).toBe(EDGE);
    await page.mouse.move(700, 150);
    await page.mouse.wheel(0, -30);
    await expect(page.locator("[data-scroll-attached]")).toHaveCount(0);
    expect((await box(working)).x).toBe(EDGE);
  });

  test("at work the chat stands eight lines higher, and comes down when the work is done", async ({ page, app, world }) => {
    // The complaint: "Working..." was right above the message box, and four lines were not enough.
    test.setTimeout(40_000);
    await page.setViewportSize({ width: 1440, height: 500 });
    // Longer than the window, so that the end of the chat is what one sees.
    const much = "\nand one more line".repeat(20);
    const room = async (last: Locator) => (await box(page.locator("form[data-promptbox]"))).y - (await box(last)).bottom;
    await app.thread(await world.start("Works", `Keep working${much}`));
    const working = page.getByText("Working...", { exact: true });
    await expect(page.locator("[data-scroll-attached]")).toHaveCount(1);
    await expect.poll(() => room(working)).toBeGreaterThan(185);
    const high = await room(working);
    expect(high).toBeLessThan(210);
    // Thoughts have a row of another make in the same place, and must not make the chat jump.
    await app.thread(await world.start("Thinks", `Think for long${much}`));
    const thinking = page.getByRole("button", { name: "Weighing two ways" }).last();
    await expect(thinking).toBeVisible();
    await expect.poll(async () => Math.abs((await room(thinking)) - high)).toBeLessThan(5);

    await app.thread(await world.start("Ends", `Review it${much}`));
    await expect(working).toBeVisible();
    const answer = page.locator('[data-message-column="assistant"]').last();
    await expect(answer).toContainText("What was not checked", { timeout: 10_000 });
    await expect(page.locator("[data-scroll-attached]")).toHaveCount(1);
    await expect.poll(() => room(answer)).toBeLessThan(45);
  });

  test("steps are plain grey text", async ({ page, app }) => {
    await app.thread("rich");
    await unfold(page);
    const grey = await paint(page, "var(--subtle-foreground)");
    const step = page.locator("[data-timeline-items] .group\\/timeline-row > button", { hasText: "Ran agent" }).first();
    expect(await css(step, "color")).toBe(grey);
    expect(await css(step, "font-size")).toBe("14px");
    for (const code of await step.locator(".font-mono").all()) expect(await css(code, "font-family")).toMatch(SANS);
  });

  test("the steps of a helper stand a little further in", async ({ page, app }) => {
    await app.thread("rich");
    await unfold(page);
    const agent = page.locator("[data-timeline-items] .group\\/timeline-row > button", { hasText: "Ran agent" }).first();
    await agent.click();
    await expect(page.getByRole("button", { name: /^Ran 1 command/ })).toBeVisible();
    await page.waitForTimeout(250);
    const steps = await page.locator("[data-timeline-items] .group\\/timeline-row > button").evaluateAll((list) => [...new Set(list.filter((button) => button.getBoundingClientRect().height > 0).map((button) => button.getBoundingClientRect().x))].sort((a, b) => a - b));
    expect(steps[0]).toBe(EDGE);
    for (const [index, x] of steps.entries()) if (index) expect(x - steps[index - 1]).toBeLessThanOrEqual(14);
  });

  test("what a helper found stands on the edge of its steps", async ({ page, app }) => {
    await app.thread("rich");
    await unfold(page);
    await page.locator("[data-timeline-items] .group\\/timeline-row > button", { hasText: "Ran agent" }).first().click();
    const said = page.getByText("Two tests share a port.");
    await expect(said).toHaveCount(2);
    await page.waitForTimeout(250);
    expect((await box(said.last())).x).toBe((await box(said.first())).x);
  });

  test("thoughts are grey text without a rule or an indent", async ({ page, app }) => {
    await app.thread("rich");
    await unfold(page);
    await page.getByRole("button", { name: /^Thought/ }).click();
    const thought = page.getByText("something is shared", { exact: false }).first();
    await expect(thought).toBeVisible();
    await page.waitForTimeout(250);
    const frame = page.locator(".border-border-seam:has(> [data-markdown-preview].text-muted-foreground)").first();
    expect(await css(frame, "border-left-width")).toBe("0px");
    expect((await box(thought)).x).toBe(EDGE);
    expect(await css(page.locator("[data-timeline-row-id] [data-markdown-preview].text-muted-foreground"), "line-height")).toBe("21px");
  });

  test("“Load earlier activity” is a line like the others, with an arrow", async ({ page, app }) => {
    // The complaint: it stuck out to the right.
    await app.thread("long");
    await worked(page).click();
    const more = page.getByRole("button", { name: "Load earlier activity" });
    await expect(more).toBeVisible();
    await page.waitForTimeout(250);
    expect((await box(more)).x).toBe((await box(page.getByRole("button", { name: /^Ran 200 commands/ }))).x);
    expect((await box(more)).x).toBe(EDGE);
    const arrow = await more.evaluate((button) => { const { width, height, maskImage } = getComputedStyle(button, "::before"); return { width, height, isArrow: maskImage.includes("M10 16V4") }; });
    expect(arrow).toEqual({ width: "14px", height: "14px", isArrow: true });
    expect(await css(more, "gap")).toBe("8px");
  });
});

test("the blue line “New” takes no room", async ({ page, app, world }) => {
  await world.bb.sdk.threads.markUnread({ threadId: world.threads.commands });
  await app.thread("commands");
  const line = page.getByTestId("thread-unread-divider");
  if (await line.count()) {
    expect(await line.evaluate((element) => element.getBoundingClientRect().height)).toBe(0);
    await expect(line).toHaveCSS("visibility", "hidden");
  }
  await expect(page.getByText("New", { exact: true })).toBeHidden();
  await world.bb.sdk.threads.markRead({ threadId: world.threads.commands });
});

test("an unfinished turn says so in the same grey", async ({ page, app }) => {
  await app.thread("failed");
  await expect(page.getByText("The connection was lost.")).toBeVisible();
  expect(await css(page.getByText("The connection was lost."), "font-family")).toMatch(SANS);
});

test("a question of the agent can be answered", async ({ page, app, world }) => {
  const thread = await world.bb.sdk.threads.spawn({ projectId: world.project, environment: { type: "project-default" }, providerId: "claude-code", title: "Asks", prompt: "Ask me" } as never);
  await app.home();
  await page.goto(`${world.bb.url}/threads/${(thread as { id: string }).id}`);
  await expect(page.getByText("Which database should the tests use?").first()).toBeVisible({ timeout: 8_000 });
  await page.getByText("PostgreSQL", { exact: true }).first().click();
  const submit = page.getByRole("button", { name: /submit|send|answer|continue/i }).last();
  if (await submit.isVisible()) await submit.click();
  await expect(page.getByText("Then PostgreSQL it is.")).toBeVisible({ timeout: 8_000 });
});

test("in the dark the chat has its own greys", async ({ page, app }) => {
  await app.dark();
  await app.thread("rich");
  await top(page);
  expect(await css(question(page).locator(".rounded-xl.border.bg-surface-recessed"), "background-color")).toBe("rgb(38, 38, 38)");
  expect(await css(page.locator("body"), "color")).toBe("rgb(240, 240, 240)");
  expect(await css(answer(page).locator("a").last(), "color")).toBe("rgb(141, 189, 242)");
  void names;
});
