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
const ZOOM = 1.1;
type Window = { page: Page; app: ElectronApplication };

const test = base.extend<object, { stand: Stand & { bb: Bb }; window: Window }>({
  window: [
    async ({ stand }, use) => {
      const dir = join(stand.bb.dir, "desktop");
      const home = join(dir, "home");
      mkdirSync(home, { recursive: true });
      mkdirSync(join(dir, "profile"), { recursive: true });
      // Where the app keeps what ⌘+ has set.
      writeFileSync(join(dir, "profile/window-state.json"), JSON.stringify({ windows: [{ bounds: { x: 60, y: 60, ...SIZE }, isFullScreen: false, isMaximized: false, stateKey: "main" }], zoomFactor: ZOOM }));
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

type Extra = { section?: string; parent?: string; provider?: string; quiet?: boolean };
/** In the project's own folder, so that no line tells of a worktree being made. */
async function begin({ bb, dir, project }: Stand & { bb: Bb }, title: string, prompt: string, { section, parent, provider = "claude-code", quiet }: Extra = {}) {
  const [machine] = await bb.sdk.hosts.list();
  const args = ["thread", "spawn", "--project", project, "--environment", join(dir, "shop"), "--machine", machine.id, "--provider", provider, "--model", provider === "codex" ? "astra" : "opus", "--reasoning-level", "high", "--title", title, "--prompt", prompt, "--json"];
  if (section) args.push("--section", section);
  if (parent) args.push("--parent-thread", parent);
  if (quiet) args.push("--parent-notifications", "off");
  return (JSON.parse(bb.cli(...args)) as { id: string }).id as `thr_${string}`;
}

/**
 * macOS draws its three buttons over the page, where a picture of the page does
 * not have them. Their size and place are those of bb's window, which keep to
 * the screen while the page is zoomed.
 */
const LIGHTS = `[data-cl-lights] { position: fixed; z-index: 2147483647; top: 17px; left: 17px; display: flex; gap: 9px; zoom: ${1 / ZOOM}; }
  [data-cl-lights] i { width: 14px; height: 14px; border-radius: 50%; box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 14%); }
  * { caret-color: transparent !important; }`;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** The window itself draws the picture, with its zoom. */
async function take({ page, app }: Window, name: string, scheme: "light" | "dark" = "light") {
  // Playwright holds the colours of the page, whatever the window says.
  await page.emulateMedia({ colorScheme: scheme });
  await page.addStyleTag({ content: LIGHTS });
  await page.evaluate(() => {
    if (document.querySelector("[data-cl-lights]")) return;
    const bar = document.createElement("div");
    bar.dataset.clLights = "";
    for (const colour of ["#ff5f57", "#febc2e", "#28c840"]) bar.append(Object.assign(document.createElement("i"), { style: `background: ${colour}` }));
    document.body.append(bar);
  });
  await page.evaluate(() => document.fonts.ready);
  await wait(700);
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString("base64"));
  writeFileSync(join(ROOT, "screenshots", `${name}.png`), Buffer.from(png, "base64"));
}
const aside = (page: Page, x = 700) => page.mouse.move(x, 22);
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

const MESSAGE = `Thanks, that explains it. Before you go on with the other two suites:

1. Keep the port in the fixture, but let CI set it with an environment variable
2. Write down in docs/checkout.md how the suites share a machine
3. Remove the retries from refund and delivery, and tell me what fails without them
4. Run everything 50 times in parallel, not only the checkout

If delivery still fails, stop and show me the log first. I would rather fix the cause than hide it again.

One more thing: the payment server prints a warning on every start. Find out whether it matters, and if it does not, make it quiet in tests.

And please keep the commits small, one per suite, so that they are easy to review.`;

test.describe.configure({ mode: "serial", timeout: 150_000 });

test("pictures", async ({ page, app, world, window }) => {
  const { bb, dir } = world;
  rmSync(join(ROOT, "screenshots"), { recursive: true, force: true });
  mkdirSync(join(ROOT, "screenshots"));

  // A sidebar somebody could have, instead of the one the tests need.
  for (const { id } of await bb.sdk.threads.list({ limit: 200 })) if (await bb.sdk.threads.get({ threadId: id }).catch(() => null)) bb.cli("thread", "delete", id, "--yes", "--confirm-child-threads");
  for (const id of Object.values(world.sections)) bb.cli("thread", "section", "delete", id, "--yes");
  // bb shows a row it was not told the place of.
  world.prefer("sidebar.pluginPanelOrder", ["__bb__/new-thread", "__bb__/search-threads", "__bb__/extensions", "__bb__/skills", "__bb__/automations"]);
  world.prefer("sidebar.visiblePluginPanels", ["__bb__/new-thread", "__bb__/search-threads"]);
  world.prefer("sidebar.hiddenFooterItems", ["builtin:report-bug", "builtin:mobile"]);
  await world.set({ commandColors: "violet" });
  // One ring calm, one that asks for a look.
  const hour = 3_600_000;
  const limit = (id: string, label: string, usedPercent: number, inMs: number) => ({ id, label, usedPercent, inMs });
  world.rpc("stand-claude", "setLimits", { "claude-code": { plan: "Max 20x", windows: [limit("5h", "Current session", 36, 2.5 * hour), limit("week", "Weekly limit", 58, 60 * hour), limit("fable", "Fable", 41, 60 * hour)] } });
  world.rpc("stand-codex", "setLimits", { codex: { plan: "Pro", windows: [limit("5h", "Current session", 24, 3 * hour), limit("week", "Weekly limit", 84, 20 * hour)] } });

  const section = (name: string) => (JSON.parse(bb.cli("thread", "section", "create", name, "--json")) as { id: string }).id;
  // They stand by the alphabet, and the thread with children should be in sight.
  const [ci, checkout, payments, warehouse] = ["CI", "Checkout", "Payments", "Warehouse"].map(section);
  const quiet = true;
  await begin(world, "Speed up the build", "ok", { section: ci, provider: "codex" });
  await begin(world, "Count the stock at night", "ok", { section: warehouse });
  await begin(world, "Refund an order in parts", "ok", { section: payments, provider: "codex" });
  const webhooks = await begin(world, "Retry failed webhooks", "ok", { section: payments });
  const backoff = await begin(world, "Write the backoff", "ok", { parent: webhooks, quiet });
  await begin(world, "Test it against a dead host", "ok", { parent: backoff, provider: "codex", quiet });
  await begin(world, "Reproduce the timeout", "ok", { parent: webhooks, quiet });
  bb.cli("thread", "pin", await begin(world, "Release checklist", "ok"));
  world.folders([{ id: "shop", name: "Shop", sections: [checkout, payments, warehouse].map((id) => `section:${id}`) }, { id: "infra", name: "Infrastructure", sections: [`section:${ci}`] }]);
  const leak = await begin(world, "Find the memory leak", "Memory grows until the worker is restarted. Find out why.", { section: ci });
  const chat = await begin(world, "Flaky checkout test", "Why is the checkout test flaky? Start with `conftest.py` and tell me **what you changed**.", { section: checkout });
  await expect.poll(async () => (await bb.sdk.threads.get({ threadId: chat })).status, { timeout: 20_000 }).toBe("idle");
  for (const { id } of await bb.sdk.threads.list({ limit: 200 })) await bb.sdk.threads.markRead({ threadId: id });

  const toggle = async () => {
    await page.locator("[data-sidebar=trigger]").first().click();
    await aside(page);
    await wait(500);
  };

  await app.home();
  await aside(page);
  await take(window, "01-home");
  await take(window, "02-home-dark", "dark");
  await toggle();
  await take(window, "03-home-focused");
  await toggle();

  await app.thread(chat);
  await toTop(page);
  await aside(page);
  await take(window, "04-chat");
  await take(window, "05-chat-dark", "dark");

  await page.locator(".cl-model-button").click();
  await wait(300);
  await take(window, "12-models");
  await page.getByRole("button", { name: /^Effort/ }).or(page.getByRole("menuitem", { name: /^Effort/ })).first().hover();
  await wait(300);
  await take(window, "13-effort-dark", "dark");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".cl-rings > button").hover();
  await expect(page.locator(".cl-limits-card")).toBeVisible();
  await take(window, "14-usage");
  await take(window, "15-usage-dark", "dark");
  await aside(page);

  // The file and the chat have the window for themselves.
  mkdirSync(join(dir, "shop/docs"), { recursive: true });
  appendFileSync(join(dir, "shop/.git/info/exclude"), "docs/checkout.md\n");
  writeFileSync(join(dir, "shop/docs/checkout.md"), DOCUMENT);
  try {
    await toggle();
    bb.cli("thread", "open", chat, "docs/checkout.md");
    await expect(page.getByRole("heading", { name: "The way of an order" })).toBeVisible({ timeout: 10_000 });
    await aside(page, 500);
    await take(window, "06-file");
    await take(window, "07-file-dark", "dark");
    await page.locator("[data-tab-pill]").getByRole("button", { name: /^Close/ }).first().dispatchEvent("click");
    await page.getByRole("button", { name: "Hide right panel" }).first().click();
    await toggle();
  } finally {
    rmSync(join(dir, "shop/docs/checkout.md"));
  }

  await app.thread(await begin(world, "Port 8080", "Is port 8080 free on this machine?", { section: checkout }));
  await page.locator(".cl-run").first().click();
  await expect(page.getByText("You can run the whole suite.")).toBeVisible({ timeout: 15_000 });
  await aside(page);
  await take(window, "08-terminal");
  await take(window, "09-terminal-dark", "dark");

  await app.thread(await begin(world, "Order events", "Send events about orders to the delivery service.", { section: checkout }));
  await card(page).locator("[data-cl-recommended]").waitFor();
  await answer(page, "Outbox").hover();
  await take(window, "10-question");
  await answer(page, "Outbox").click();
  await answer(page, "A new order").click();
  await answer(page, "A refund").click();
  await aside(page);
  await take(window, "11-question-several-dark", "dark");

  const parent = await begin(world, "Release 2.4", "Get the release reviewed before Friday.", { section: checkout });
  await app.thread(parent);
  await expect(page.getByText("I will come back")).toBeVisible();
  for (const [name, prompt] of [["Reviewer 1", "Review it"], ["Reviewer 2", "Break off"], ["Developer", "Fix the remarks"]]) await begin(world, name, prompt, { parent });
  await page.locator(".cl-told-line > button").click({ timeout: 30_000 });
  await expect(page.locator(".cl-told-line")).toContainText("Worked for", { timeout: 10_000 });
  await expect(page.locator(".cl-told-list time")).toHaveCount(3);
  await aside(page);
  await take(window, "16-child-threads");

  for (const text of ["Then write a test that would have caught it", "Look for the same leak in the refund worker", "Write the release notes"]) bb.cli("thread", "queue", "create", leak, text);
  await app.thread(leak);
  await expect(page.getByText("Write the release notes")).toBeVisible();
  await aside(page);
  await take(window, "17-queue-dark", "dark");

  await app.thread(chat);
  await toTop(page);
  await page.keyboard.press("Meta+k");
  await expect(page.locator("[data-palette-results-clip] [role=option]").first()).toBeVisible();
  await take(window, "18-search-dark", "dark");
  await page.keyboard.press("Escape");

  await app.thread(chat);
  await page.locator("[data-follow-up-composer] .ProseMirror").fill(MESSAGE);
  await expect(page.locator("[data-follow-up-composer] .cl-fold")).toBeVisible();
  await aside(page);
  await take(window, "19-long-message");

  await app.home();
  await page.locator(".cl-nav-row", { hasText: "More" }).first().click();
  await page.locator(".cl-nav-row", { hasText: "Customize" }).click();
  await wait(300);
  await aside(page);
  await take(window, "20-customize");
});
