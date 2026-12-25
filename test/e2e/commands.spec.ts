import type { Page } from "@playwright/test";
import { box, css, expect, paint, SANS, test } from "./fixtures.ts";

const cards = (page: Page) => page.locator("[data-message-column=assistant] .bg-surface-recessed:has(> pre)");
/** By their place in the answer: see COMMANDS in test/stand/agent/scripts.ts. */
const [SHORT, LONG, SCRIPT, NAMELESS, TRANSCRIPT, NOTE, PYTHON] = [0, 1, 2, 3, 4, 5, 6];
const run = (page: Page, index: number) => cards(page).nth(index).locator(".cl-run");
const token = (page: Page, index: number, text: string) => cards(page).nth(index).locator(".sh__line > *", { hasText: new RegExp(`^${text}$`) }).first();

/** The terminals bb is asked to open, without opening any. */
async function fakeTerminals(page: Page) {
  const sent: { title?: string; typed: string[] } = { typed: [] };
  await page.route("**/api/v1/terminals**", async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { title?: string; dataBase64?: string } | null;
    if (/\/input/.test(request.url()) && body?.dataBase64) {
      sent.typed.push(Buffer.from(body.dataBase64, "base64").toString("utf8"));
      return route.fulfill({ json: { ok: true } });
    }
    if (request.method() === "POST") sent.title = body?.title;
    return route.continue();
  });
  return sent;
}

test.describe("shell commands", () => {
  test("are white cards as wide as the command, wrapped when long", async ({ page, app }) => {
    await app.thread("commands");
    const small = await box(cards(page).nth(SHORT));
    const large = await box(cards(page).nth(LONG));
    expect(small.width).toBeLessThan(220);
    expect(small.height).toBe(42);
    expect(large.width).toBeLessThanOrEqual(924);
    expect(large.height).toBe(62);
    expect(small.x).toBe(416);
    for (const index of [SHORT, LONG, SCRIPT, NAMELESS, TRANSCRIPT]) {
      const card = cards(page).nth(index);
      expect(await css(card, "background-color")).toBe("rgb(255, 255, 255)");
      expect(await css(card, "border-radius")).toBe("10px");
      expect(await css(card, "border-top-color")).toBe(await paint(page, "var(--cl-line)"));
      expect(await card.locator("pre").evaluate((pre) => pre.scrollWidth <= pre.clientWidth), "all of it is in view").toBe(true);
    }
  });

  test("have no name of a language and no empty corner", async ({ page, app }) => {
    await app.thread("commands");
    for (const index of [SHORT, LONG, SCRIPT, NAMELESS, TRANSCRIPT]) {
      await expect(cards(page).nth(index).locator(".uppercase")).toBeHidden();
      const text = await cards(page).nth(index).locator("pre code").evaluate((code) => { const range = document.createRange(); range.selectNodeContents(code); return range.getBoundingClientRect().top; });
      expect(text - (await box(cards(page).nth(index))).y).toBeLessThan(16);
    }
  });

  test("have Run and Copy side by side, clear of the text", async ({ page, app }) => {
    await app.thread("commands");
    for (const index of [SHORT, LONG, SCRIPT, NAMELESS, TRANSCRIPT]) {
      const card = cards(page).nth(index);
      const buttons = card.locator("[data-clipboard-ignore] button:visible");
      await expect(buttons).toHaveCount(2);
      const [first, second] = await Promise.all((await buttons.all()).map((button) => box(button)));
      expect([first.width, first.height]).toEqual([28, 28]);
      expect(second.x - first.right).toBe(2);
      const line = await card.locator("pre code .sh__line").first().evaluate((element) => Math.max(...[...element.getClientRects()].filter((rect) => rect.top < element.getClientRects()[0].top + 10).map((rect) => rect.right)));
      expect(line, "the first line ends before the buttons").toBeLessThanOrEqual(first.x + 1);
      await expect(card.locator("svg[data-icon=Play]")).toBeVisible();
    }
  });

  test("without a language are told from plain text by what they say", async ({ page, app }) => {
    await app.thread("commands");
    await expect(cards(page).nth(NAMELESS)).toHaveAttribute("data-cl-commands", "");
    await expect(run(page, NAMELESS)).toBeVisible();
    for (const index of [NOTE, PYTHON]) {
      await expect(cards(page).nth(index)).not.toHaveAttribute("data-cl-commands");
      await expect(run(page, index)).toHaveCount(0);
      expect((await box(cards(page).nth(index))).width).toBe(920);
    }
  });

  test("lose the button when the text turns out to be prose", async ({ page, app, world }) => {
    await app.thread("short");
    await page.locator(".ProseMirror").fill("Stream slowly");
    await page.keyboard.press("Enter");
    const block = page.locator("[data-message-column=assistant] .bg-surface-recessed:has(> pre)").last();
    await expect(block.locator(".cl-run")).toBeVisible({ timeout: 6_000 });
    await expect(block.locator("pre")).toContainText("prose follows", { timeout: 6_000 });
    await expect(block.locator(".cl-run")).toHaveCount(0);
    await expect(block).not.toHaveAttribute("data-cl-commands");
    void world;
  });
});

test.describe("Run", () => {
  test("opens a terminal of the thread on the right and types the command", async ({ page, app }) => {
    const sent = await fakeTerminals(page);
    await app.thread("commands");
    await run(page, SHORT).click();
    await expect.poll(() => sent.typed, { timeout: 8_000 }).toEqual(["npm test\n"]);
    expect(sent.title).toBe("npm test");
    await expect(page.locator("#thread-detail-secondary-panel .xterm").first()).toBeVisible();
  });

  test("leaves the prompt and the output of a transcript out", async ({ page, app }) => {
    const sent = await fakeTerminals(page);
    await app.thread("commands");
    await run(page, TRANSCRIPT).click();
    await expect.poll(() => sent.typed, { timeout: 8_000 }).toEqual(["echo hello\n"]);
  });

  test("runs several lines as they are", async ({ page, app }) => {
    const sent = await fakeTerminals(page);
    await app.thread("commands");
    await run(page, NAMELESS).click();
    await expect.poll(() => sent.typed, { timeout: 8_000 }).toEqual(["git status\ngit push origin main\n"]);
  });

  test("says so when no terminal could be opened", async ({ page, app }) => {
    await page.route("**/api/v1/terminals**", (route) => route.fulfill({ status: 500, json: { code: "internal", message: "no" } }));
    await app.thread("commands");
    await run(page, SHORT).click();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  });
});

test.describe("colours of commands", () => {
  const PALETTES: Record<string, [string, string, string]> = {
    graphite: ["rgb(25, 25, 25)", "rgb(95, 95, 95)", "rgb(95, 95, 95)"],
    classic: ["rgb(32, 80, 187)", "rgb(55, 126, 34)", "rgb(55, 126, 34)"],
    slate: ["rgb(31, 95, 158)", "rgb(71, 105, 140)", "rgb(71, 105, 140)"],
    sage: ["rgb(34, 112, 63)", "rgb(74, 114, 88)", "rgb(74, 114, 88)"],
    clay: ["rgb(181, 71, 27)", "rgb(138, 90, 65)", "rgb(138, 90, 65)"],
    plum: ["rgb(125, 63, 166)", "rgb(119, 88, 138)", "rgb(119, 88, 138)"],
    ocean: ["rgb(10, 95, 209)", "rgb(11, 118, 136)", "rgb(13, 122, 80)"],
    sunset: ["rgb(204, 63, 10)", "rgb(148, 96, 0)", "rgb(176, 48, 106)"],
    violet: ["rgb(122, 53, 224)", "rgb(61, 95, 214)", "rgb(176, 51, 143)"],
    berry: ["rgb(196, 21, 79)", "rgb(122, 69, 168)", "rgb(11, 118, 136)"],
  };
  for (const [name, [program, argument, quoted]] of Object.entries(PALETTES)) {
    test(name, async ({ page, app, world }) => {
      await world.set({ commandColors: name });
      await app.thread("commands");
      await expect(page.locator("html")).toHaveAttribute("data-cl-command-colors", name);
      expect(await css(token(page, SHORT, "npm"), "color")).toBe(program);
      expect(await css(token(page, SHORT, "test"), "color")).toBe(argument);
      expect(await css(cards(page).nth(SCRIPT).locator(".sh__token--string").first(), "color")).toBe(quoted);
      expect(await css(token(page, NAMELESS, "git"), "color"), "blocks without a language as well").toBe(program);
    });
  }

  test("change at once, without a reload", async ({ page, app, world }) => {
    await app.thread("commands");
    await expect(token(page, SHORT, "npm")).toHaveCSS("color", PALETTES.graphite[0]);
    await world.set({ commandColors: "berry" });
    await expect(token(page, SHORT, "npm")).toHaveCSS("color", PALETTES.berry[0]);
  });

  test("do not reach code of other languages", async ({ page, app, world }) => {
    await app.thread("commands");
    const before = await css(cards(page).nth(PYTHON).locator(".sh__token--string").first(), "color");
    await world.set({ commandColors: "berry" });
    await expect(page.locator("html")).toHaveAttribute("data-cl-command-colors", "berry");
    expect(await css(cards(page).nth(PYTHON).locator(".sh__token--string").first(), "color")).toBe(before);
  });

  test("a variable before the program is plain text", async ({ page, app, world }) => {
    await world.set({ commandColors: "ocean" });
    await app.thread("commands");
    expect(await css(token(page, LONG, "CI"), "color")).toBe(await paint(page, "var(--foreground)"));
  });

  test("the program after a variable with a number has its colour", async ({ page, app, world }) => {
    test.fail(true, "Known defect: CI=1 pytest leaves pytest in the colour of an argument");
    await world.set({ commandColors: "ocean" });
    await app.thread("commands");
    expect(await css(token(page, LONG, "pytest"), "color")).toBe(PALETTES.ocean[0]);
  });

  test("the program on the line after a comment has its colour", async ({ page, app, world }) => {
    test.fail(true, "Known defect: the highlighter starts that line with an empty comment, and docker is no longer first");
    await world.set({ commandColors: "ocean" });
    await app.thread("commands");
    expect(await css(token(page, SCRIPT, "docker"), "color")).toBe(PALETTES.ocean[0]);
  });

  test("have a lighter set for the dark", async ({ page, app, world }) => {
    await world.set({ commandColors: "ocean" });
    await app.dark();
    await app.thread("commands");
    expect(await css(token(page, SHORT, "npm"), "color")).toBe("rgb(108, 176, 255)");
    expect(await css(token(page, SHORT, "test"), "color")).toBe("rgb(95, 208, 222)");
  });
});

test("with inline-terminal the output comes under the card, and there is one Run", async ({ page, app, world }) => {
  test.skip(!world.plugins.terminal, "the plugin inline-terminal is not on this machine");
  await world.use("inline-terminal");
  await app.thread("commands");
  const fence = page.locator("[data-inline-terminal-fence]").first();
  await expect(fence).toBeVisible();
  await expect(fence.locator(".cl-run")).toHaveCount(0);
  await expect(fence.locator("[data-inline-terminal-action]").first()).toBeVisible();
  await expect(run(page, NAMELESS), "blocks it does not know keep ours").toBeVisible();
  const card = fence.locator(".bg-surface-recessed").first();
  expect(await css(card, "background-color")).toBe("rgb(255, 255, 255)");
  expect(await css(card, "border-radius")).toBe("10px");
  void SANS;
});
