import { _electron, type ElectronApplication, type Page } from "@playwright/test";
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SHOWN_AT, type Bb } from "../stand/bb.ts";
import type { Stand } from "../stand/seed.ts";
import { expect, test as base } from "./fixtures.ts";
import { answer, card } from "./questions.ts";

/**
 * Pictures for the README and the store: npm run screenshots. They are taken
 * in the desktop app of bb, a second one with its own data, whose server is
 * that of the tests. The threads are made up, everything else is real.
 */
const APP = process.env.CL_APP ?? "/Applications/bb.app/Contents/MacOS/bb";
const SIZE = { width: 1440, height: 900 };

const test = base.extend<object, { stand: Stand & { bb: Bb }; window: { page: Page; app: ElectronApplication } }>({
  window: [
    async ({ stand }, use) => {
      const dir = join(stand.bb.dir, "desktop");
      const home = join(dir, "home");
      mkdirSync(home, { recursive: true });
      const app = await _electron.launch({
        executablePath: APP,
        // Without the network it can neither update the app it shares its files with nor sign in anywhere.
        args: [`--user-data-dir=${join(dir, "profile")}`, "--use-mock-keychain", "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=127.0.0.1;localhost"],
        env: { PATH: process.env.PATH!, TMPDIR: process.env.TMPDIR ?? "/tmp", HOME: home, LANG: "en_US.UTF-8", TZ: "UTC", BB_DATA_DIR: join(dir, "data"), BB_DESKTOP_APP_URL: stand.bb.url, BB_DESKTOP_ATTACH_WITHOUT_PROMPT: "1", BB_TELEMETRY: "false" },
      });
      const page = await app.firstWindow();
      await app.evaluate(({ BrowserWindow, nativeTheme }, size) => {
        nativeTheme.themeSource = "light";
        const [window] = BrowserWindow.getAllWindows();
        window.setContentSize(size.width, size.height);
      }, SIZE);
      await page.clock.setFixedTime(SHOWN_AT);
      await use({ page, app });
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    },
    { scope: "worker", timeout: 60_000 },
  ],
  page: async ({ window }, use) => use(window.page),
});

type Extra = { section?: string; parent?: string; provider?: string };
/** In the project's own folder, so that no line tells of a worktree being made. */
async function begin({ bb, dir, project }: Stand & { bb: Bb }, title: string, prompt: string, { section, parent, provider = "claude-code" }: Extra = {}) {
  const [machine] = await bb.sdk.hosts.list();
  const args = ["thread", "spawn", "--project", project, "--environment", join(dir, "shop"), "--machine", machine.id, "--provider", provider, "--model", provider === "codex" ? "astra" : "opus", "--reasoning-level", "high", "--title", title, "--prompt", prompt, "--json"];
  if (section) args.push("--section", section);
  if (parent) args.push("--parent-thread", parent);
  return (JSON.parse(bb.cli(...args)) as { id: string }).id as `thr_${string}`;
}

/** macOS draws its three buttons over the page, where a picture of the page does not have them. */
const LIGHTS = `[data-cl-lights] { position: fixed; z-index: 2147483647; top: var(--y); left: var(--x); display: flex; gap: 8px; }
  [data-cl-lights] i { width: 12px; height: 12px; border-radius: 50%; box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 14%); }
  * { caret-color: transparent !important; }`;

let count = 0;
async function take(page: Page, name: string) {
  await page.addStyleTag({ content: LIGHTS });
  await page.evaluate(() => {
    if (document.querySelector("[data-cl-lights]")) return;
    const bar = document.createElement("div");
    bar.dataset.clLights = "";
    bar.style.cssText = "--x: 16px; --y: 17px";
    for (const colour of ["#ff5f57", "#febc2e", "#28c840"]) bar.append(Object.assign(document.createElement("i"), { style: `background: ${colour}` }));
    document.body.append(bar);
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  count += 1;
  await page.screenshot({ path: join(ROOT, "screenshots", `${String(count).padStart(2, "0")}-${name}.png`) });
}
const aside = (page: Page) => page.mouse.move(SIZE.width - 4, 120);
const toTop = async (page: Page) => {
  await page.mouse.move(900, 400);
  await page.mouse.wheel(0, -20_000);
  await page.waitForTimeout(300);
};

const DOCUMENT = `# Checkout

How an order gets from the basket to the warehouse, and what to do when it does not.

## The way of an order

1. The basket is locked, and prices are read once more.
2. The payment is reserved, not taken.
3. The order and its event are written in **one transaction**.
4. A worker sends the event to the warehouse and takes the payment.

> An order without an event cannot exist. If the worker is down, events wait for it.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| \`PAYMENT_TIMEOUT\` | \`30\` | Seconds before a reservation is given up |
| \`OUTBOX_BATCH\` | \`100\` | Events a worker takes at once |

## When something is stuck

Look for events that wait longer than a minute:

\`\`\`bash
python manage.py outbox --older-than 60
\`\`\`

- **None:** the worker is fine, look at the warehouse.
- **Many:** restart the worker, nothing is lost.
`;

test.describe.configure({ mode: "serial", timeout: 90_000 });

test("pictures", async ({ page, app, world }) => {
  const { bb, dir } = world;
  rmSync(join(ROOT, "screenshots"), { recursive: true, force: true });
  mkdirSync(join(ROOT, "screenshots"));

  // A sidebar somebody could have.
  const section = (name: string) => (JSON.parse(bb.cli("thread", "section", "create", name, "--json")) as { id: string }).id;
  const [payments, mobile] = [section("Payments"), section("Mobile app")];
  await begin(world, "Retry failed webhooks", "ok", { section: payments });
  await begin(world, "Refund an order in parts", "ok", { section: payments, provider: "codex" });
  await begin(world, "Keep the basket offline", "ok", { section: mobile });
  world.folders([{ id: "shop", name: "Shop", sections: [`section:${payments}`, `section:${mobile}`] }]);
  const chat = await begin(world, "Flaky checkout test", "Why is the checkout test flaky? Start with `conftest.py` and tell me **what you changed**.");
  await expect.poll(async () => (await bb.sdk.threads.get({ threadId: chat })).status, { timeout: 20_000 }).toBe("idle");
  for (const { id } of await bb.sdk.threads.list({ limit: 100 })) await bb.sdk.threads.markRead({ threadId: id });

  await app.home();
  await aside(page);
  await take(page, "home");
  await page.locator("[data-sidebar=trigger]").first().click();
  await aside(page);
  await page.waitForTimeout(500);
  await take(page, "home-focused");
  await page.locator("[data-sidebar=trigger]").first().click();

  await app.thread(chat);
  await toTop(page);
  await aside(page);
  await take(page, "chat");

  await page.locator(".cl-model-button").click();
  await page.waitForTimeout(300);
  await take(page, "models");
  await page.keyboard.press("Escape");
  await page.locator(".cl-rings > button").hover();
  await expect(page.locator(".cl-limits-card")).toBeVisible();
  await take(page, "usage");
  await aside(page);

  mkdirSync(join(dir, "shop/docs"), { recursive: true });
  appendFileSync(join(dir, "shop/.git/info/exclude"), "docs/checkout.md\n");
  writeFileSync(join(dir, "shop/docs/checkout.md"), DOCUMENT);
  try {
    bb.cli("thread", "open", chat, "docs/checkout.md");
    await expect(page.getByRole("heading", { name: "The way of an order" })).toBeVisible({ timeout: 10_000 });
    await page.mouse.move(700, 24);
    await take(page, "file");
    await page.locator("[data-tab-pill]").getByRole("button", { name: /^Close/ }).first().dispatchEvent("click");
    await page.getByRole("button", { name: "Hide right panel" }).first().click();
  } finally {
    rmSync(join(dir, "shop/docs/checkout.md"));
  }

  await app.thread(await begin(world, "Port 8080", "Is port 8080 free on this machine?"));
  await page.locator(".cl-run").first().click();
  await expect(page.getByText("You can run the whole suite.")).toBeVisible({ timeout: 15_000 });
  await aside(page);
  await take(page, "terminal");

  await app.thread(await begin(world, "Order events", "Send events about orders to the delivery service."));
  await card(page).locator("[data-cl-recommended]").waitFor();
  await answer(page, "Outbox").hover();
  await take(page, "question");
  await answer(page, "Outbox").click();
  await answer(page, "A new order").click();
  await answer(page, "A refund").click();
  await aside(page);
  await take(page, "question-several");

  const parent = await begin(world, "Release 2.4", "Get the release reviewed before Friday.");
  await app.thread(parent);
  await expect(page.getByText("I will come back")).toBeVisible();
  for (const [name, prompt] of [["Reviewer 1", "Review it"], ["Reviewer 2", "Break off"], ["Developer", "Fix the remarks"]]) await begin(world, name, prompt, { parent });
  await page.locator(".cl-told-line > button").click({ timeout: 30_000 });
  await expect(page.locator(".cl-told-line")).toContainText("Worked for", { timeout: 10_000 });
  await expect(page.locator(".cl-told-list time")).toHaveCount(3);
  await aside(page);
  await take(page, "child-threads");

  await page.keyboard.press("Meta+k");
  await expect(page.locator("[data-palette-results-clip] [role=option]").first()).toBeVisible();
  await take(page, "search");
  await page.keyboard.press("Escape");

  // Playwright holds the colours of the page, whatever the window says.
  await page.emulateMedia({ colorScheme: "dark" });
  await app.thread(chat);
  await toTop(page);
  await aside(page);
  await take(page, "dark");
});
