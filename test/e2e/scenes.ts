import type { Page } from "@playwright/test";
import { attach, editor, fold, lines } from "./fold.ts";
import { answer, askThree, card, own } from "./questions.ts";
import { asDesktopApp, box, expect, settled, withUpdate, type App, type ThreadName, type World } from "./fixtures.ts";

/**
 * Every screen, menu and state worth a picture. Scenes only look: nothing here
 * sends a message or changes what the next scene will see.
 */
interface Stage {
  page: Page;
  app: App;
  world: World;
}
export interface Scene {
  name: string;
  on: "desktop" | "phone";
  /** Taken in the dark as well. */
  dark?: boolean;
  show: (stage: Stage) => Promise<void>;
}

const scenes: Scene[] = [];
const desktop = (name: string, show: Scene["show"], dark = false) => scenes.push({ name, on: "desktop", dark, show });
const phone = (name: string, show: Scene["show"], dark = false) => scenes.push({ name: `phone-${name}`, on: "phone", dark, show });

const nav = (page: Page, text: string) => page.locator(".cl-nav > .cl-nav-row", { hasText: text });
const away = (page: Page) => page.mouse.move(1000, 450);
async function toTop(page: Page) {
  await page.mouse.move(880, 500);
  await expect(async () => {
    await page.mouse.wheel(0, -20_000);
    expect(await page.locator("[data-thread-window] [data-page-scroll-viewport]").evaluate((element) => element.scrollTop)).toBe(0);
  }).toPass();
}
async function toBottom(page: Page) {
  await page.mouse.move(880, 500);
  await page.mouse.wheel(0, 20_000);
  await page.waitForTimeout(200);
}
async function openFile({ page, world }: Stage, path: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  world.bb.cli("thread", "open", world.threads.short, path);
  const name = path.split("/").at(-1)!;
  await expect(page.locator("[data-tab-pill]", { hasText: name })).toBeVisible();
  await page.waitForTimeout(400);
  // Files another scene opened in the same bb.
  const others = page.locator("[data-tab-pill]", { hasNotText: name }).getByRole("button", { name: /^Close/ });
  while ((await others.count()) > 0) await others.first().dispatchEvent("click");
  await page.waitForTimeout(400);
}

/** The card alone: how long the turn took and the place of the new thread in the list are others every time. */
async function questions(stage: Stage) {
  await askThree(stage);
  await stage.page.addStyleTag({ content: "[data-timeline-row-id], [data-sidebar=panel] * { visibility: hidden !important; }" });
}
/** To the third question, past two answers. */
async function toPreview(stage: Stage) {
  await questions(stage);
  await answer(stage.page, "Celery").click();
  await answer(stage.page, "A new order").click();
  await card(stage.page).getByRole("button", { name: "Next" }).click();
  await answer(stage.page, "Card").click();
}
async function writeMuch({ page, app }: Stage) {
  await app.thread("short");
  await attach(page, 2);
  await editor(page).fill(lines(20));
  await expect(fold(page)).toBeVisible();
  // The editor brings its cursor into view a moment after the text.
  await page.waitForTimeout(300);
  await page.locator("[data-promptbox-editor-scroll]").evaluate((element) => void (element.scrollTop = 0));
}

/* ---------------------------------------------------------------- desktop */

desktop("home", ({ app }) => app.home(), true);
desktop("home-typed", async ({ page, app }) => {
  await app.home();
  await page.locator(".ProseMirror").fill("Add a retry to the payment client");
});
desktop("home-narrow", async ({ page, app }) => {
  await page.setViewportSize({ width: 820, height: 700 });
  await app.home();
});
desktop("window", async ({ page, app }) => {
  await asDesktopApp(page);
  await app.thread("short");
}, true);
desktop("window-folded", async ({ page, app }) => {
  await asDesktopApp(page);
  await app.thread("short");
  await page.locator("[data-sidebar=trigger]").first().click();
  await away(page);
  await page.waitForTimeout(400);
});
desktop("window-peek", async ({ page, app }) => {
  await asDesktopApp(page);
  await app.thread("short");
  await page.locator("[data-sidebar=trigger]").first().click();
  await away(page);
  await page.waitForTimeout(400);
  await page.mouse.move(2, 500);
  await page.waitForTimeout(400);
});

desktop("answer-top", async ({ page, app }) => {
  await app.thread("rich");
  await toTop(page);
}, true);
desktop("answer-bottom", async ({ page, app }) => {
  await app.thread("rich");
  await toBottom(page);
}, true);
desktop("answer-middle", async ({ page, app }) => {
  await page.setViewportSize({ width: 1440, height: 1500 });
  await app.thread("rich");
  await toTop(page);
});
desktop("answer-narrow", async ({ page, app }) => {
  await page.setViewportSize({ width: 900, height: 1500 });
  await app.thread("rich");
  await toTop(page);
});
desktop("work-unfolded", async ({ page, app }) => {
  await app.thread("rich");
  await toTop(page);
  await page.getByRole("button", { name: /^Worked for/ }).click();
  await page.getByRole("button", { name: /^Ran 2 commands/ }).click();
  await expect(page.getByText("Ran agent").first()).toBeVisible();
  await page.mouse.move(1400, 600);
  await page.waitForTimeout(300);
}, true);
desktop("work-of-an-agent", async ({ page, app }) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await app.thread("rich");
  await toTop(page);
  await page.getByRole("button", { name: /^Worked for/ }).click();
  await page.getByRole("button", { name: /^Ran 2 commands/ }).click();
  await page.getByRole("button", { name: /^Ran agent/ }).click();
  await page.getByRole("button", { name: /^Edited/ }).click();
  await page.getByRole("button", { name: /^Thought/ }).click();
  await page.waitForTimeout(600);
  await toTop(page);
  await page.mouse.move(1400, 600);
});
desktop("work-long", async ({ page, app }) => {
  await app.thread("long");
  await page.getByRole("button", { name: /^Worked for/ }).click();
  await expect(page.getByRole("button", { name: "Load earlier activity" })).toBeVisible();
  await page.mouse.move(1400, 600);
  await page.waitForTimeout(300);
});
desktop("commands", ({ app }) => app.thread("commands"), true);
desktop("message-actions", async ({ page, app }) => {
  await app.thread("rich");
  await toTop(page);
  await page.locator('[data-message-column=""] button[aria-label="Edit message"]').hover();
});
desktop("answer-actions", async ({ page, app }) => {
  await app.thread("short");
  await page.locator('[data-message-column=assistant] button[aria-label="Add to chat"]').hover();
});
for (const name of ["image", "codex", "ultracode", "filling", "full", "failed", "page"] satisfies ThreadName[]) desktop(`thread-${name}`, ({ app }) => app.thread(name));

desktop("composer-tall", async ({ page, app }) => {
  await app.thread("short");
  await page.locator(".ProseMirror").fill("A message that takes more than one line. ".repeat(8));
});
desktop("composer-one-line", async ({ page, app }) => {
  await app.thread("short");
  await page.locator(".ProseMirror").fill("A short message");
});
desktop("composer-plus", async ({ page, app }) => {
  await app.thread("short");
  await page.locator('button[aria-label="Prompt actions"]').click();
  await expect(page.getByRole("menu")).toBeVisible();
}, true);
desktop("composer-send-menu", async ({ page, app }) => {
  await app.thread("short");
  await page.locator(".ProseMirror").fill("A short message");
  await page.locator('button[aria-label="Send options"]').click();
  await expect(page.getByRole("menu")).toBeVisible();
});

const openQueue = async ({ page, app, world }: Stage) => {
  await app.thread((await world.queue()) as `thr_${string}`);
  const title = page.getByRole("button", { name: "Toggle queued messages" });
  if ((await title.getAttribute("aria-expanded")) !== "true") await title.click();
  await expect(page.locator("[data-queued-message-row]")).toHaveCount(4);
};
const openSendLater = async ({ page, app }: Stage) => {
  await app.thread("short");
  await page.locator(".ProseMirror").click();
  await page.locator(".ProseMirror").fill("A short message");
  await page.locator('button[aria-label="Send options"]').click();
  await page.getByRole("menuitem", { name: "Send later" }).click();
  await expect(page.getByRole("combobox", { name: "When to send" })).toBeVisible();
};
desktop("queue", async (stage) => {
  await openQueue(stage);
  await away(stage.page);
}, true);
desktop("queue-row", async (stage) => {
  await openQueue(stage);
  await stage.page.locator("[data-queued-message-row]").last().hover();
}, true);
desktop("queue-folded", async (stage) => {
  await openQueue(stage);
  await stage.page.getByRole("button", { name: "Toggle queued messages" }).click();
  await away(stage.page);
});
desktop("send-later", (stage) => openSendLater(stage), true);
desktop("send-later-times", async (stage) => {
  await openSendLater(stage);
  await stage.page.getByRole("combobox").click();
  await expect(stage.page.getByRole("listbox")).toBeVisible();
});
desktop("send-later-date", async (stage) => {
  await openSendLater(stage);
  await stage.page.getByRole("combobox").click();
  await stage.page.getByRole("option", { name: "Custom date and time" }).click();
  await expect(stage.page.getByLabel("Date", { exact: true })).toBeVisible();
}, true);

const openModels = async ({ page, app }: Stage, thread: ThreadName = "short") => {
  await app.thread(thread);
  await page.locator(".cl-model-button").click();
  await expect(page.locator(".cl-model-pop [aria-label=Model]")).toBeFocused();
  await away(page);
};
desktop("models", (stage) => openModels(stage), true);
desktop("models-effort", async (stage) => {
  await openModels(stage);
  await stage.page.getByRole("menuitem", { name: /^Effort/ }).hover();
  await expect(stage.page.locator(".cl-effort")).toBeVisible();
}, true);
desktop("models-more", async (stage) => {
  await openModels(stage);
  await stage.page.getByRole("menuitem", { name: "More models" }).hover();
  await expect(stage.page.locator(".cl-more-models")).toBeVisible();
});
desktop("models-other-provider", async (stage) => {
  await openModels(stage);
  await stage.page.locator(".cl-tabs button", { hasText: "Codex" }).click();
  await expect(stage.page.getByRole("menuitemradio", { name: /Astra/ }).first()).toBeVisible();
  await away(stage.page);
});
desktop("models-ultracode", async (stage) => {
  await openModels(stage, "ultracode");
  await stage.page.getByRole("menuitem", { name: /^Effort/ }).hover();
  await expect(stage.page.locator(".cl-effort")).toBeVisible();
});

const openLimits = async ({ page, app }: Stage) => {
  await app.thread("short");
  await page.locator(".cl-rings > button").hover();
  await expect(page.locator(".cl-limits-card")).toBeVisible();
};
desktop("limits", openLimits, true);
desktop("limits-pace", async (stage) => {
  await stage.world.set({ limitsPace: true });
  await openLimits(stage);
});
desktop("limits-bars", async (stage) => {
  await stage.world.set({ limitsStyle: "bars", limitsPace: true });
  await openLimits(stage);
}, true);
desktop("context-hint", async ({ page, app }) => {
  await app.thread("rich");
  await page.locator(".cl-meter-cover").hover();
  await expect(page.locator(".cl-hint")).toContainText("200K");
});
desktop("context-card", async ({ page, app }) => {
  await app.thread("rich");
  await page.locator(".cl-meter-cover").click();
  await expect(page.getByText("System tools")).toBeVisible();
}, true);

desktop("sidebar-more", async ({ page, app }) => {
  await app.home();
  await nav(page, "More").click();
  await expect(page.locator(".cl-nav-more")).toBeVisible();
});
desktop("sidebar-customize", async ({ page, app }) => {
  await app.home();
  await nav(page, "More").click();
  await page.locator(".cl-nav-more").getByRole("button", { name: "Customize" }).click();
  await away(page);
}, true);
desktop("sidebar-dragging", async ({ page, app }) => {
  await app.home();
  await nav(page, "More").click();
  await page.locator(".cl-nav-more").getByRole("button", { name: "Customize" }).click();
  const grip = await box(page.locator(".cl-grip").first());
  await page.mouse.move(grip.centerX, grip.centerY);
  await page.mouse.down();
  await page.mouse.move(grip.centerX, grip.centerY + 60, { steps: 4 });
});
desktop("sidebar-update", async ({ page, app }) => {
  await withUpdate(page);
  await app.home();
  await expect(nav(page, "pdate")).toBeVisible();
});
desktop("sidebar-section-hover", async ({ page, app }) => {
  await app.home();
  await page.locator("[data-sidebar=group-label]", { hasText: "Work" }).hover();
});
desktop("sidebar-thread-hover", async ({ page, app }) => {
  await app.home();
  await page.locator(".group\\/thread-row", { hasText: "Release the backend" }).hover();
});
desktop("sidebar-scrolled", async ({ page, app }) => {
  await page.setViewportSize({ width: 1200, height: 600 });
  await app.home();
  await page.locator("[data-testid=app-sidebar-body] > [data-sidebar=content]").evaluate((element) => element.scrollTo(0, 330));
});
desktop("sidebar-focus", async ({ page, app }) => {
  await app.home();
  await nav(page, "Settings").focus();
  await page.keyboard.press("Tab");
  await away(page);
});
desktop("sidebar-shortcuts", async ({ page, app }) => {
  await app.home();
  await page.keyboard.down("Meta");
  await expect(nav(page, "Settings").locator("kbd")).toBeVisible();
});
desktop("sidebar-coloured", async ({ app, world }) => {
  await world.set({ monochromeIcons: false });
  await app.thread("short");
});
const filter = (page: Page, name: string) => page.locator(".cl-filters").getByRole("button", { name });
desktop("sidebar-filters", async ({ page, app }) => {
  await app.home();
  await filter(page, "Recent").click();
  await expect(page.locator(".cl-thread").first()).toBeVisible();
  await away(page);
}, true);
desktop("sidebar-filters-hover", async ({ page, app }) => {
  await app.home();
  await filter(page, "Recent").click();
  await page.locator(".cl-thread").nth(2).hover();
  await settled(page);
});
desktop("sidebar-folders", async ({ page, app, world }) => {
  world.folders();
  await app.thread("section");
  await expect(page.locator(".cl-folder")).toHaveCount(2);
  await away(page);
}, true);
desktop("sidebar-folders-hover", async ({ page, app, world }) => {
  world.folders();
  await app.home();
  await page.locator(".cl-folder").first().hover();
  await settled(page);
}, true);
desktop("sidebar-folders-menu", async ({ page, app, world }) => {
  world.folders();
  await app.home();
  await page.locator(".cl-folder-name").first().click({ button: "right" });
  await settled(page);
});
desktop("sidebar-folders-sections", async ({ page, app, world }) => {
  world.folders();
  await app.home();
  await page.locator(".cl-folder-name").first().click({ button: "right" });
  await page.getByRole("button", { name: "Choose sections" }).click();
  await away(page);
});
desktop("sidebar-folders-rename", async ({ page, app, world }) => {
  world.folders();
  await app.home();
  await page.locator(".cl-folder-name").first().dblclick();
  await away(page);
});
desktop("sidebar-folders-drag", async ({ page, app, world }) => {
  world.folders();
  await app.home();
  const { x, y } = (await page.locator("[data-sidebar=group-label]", { hasText: "Later" }).boundingBox())!;
  await page.mouse.move(x + 20, y + 14);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 60, { steps: 5 });
  await expect(page.locator(".cl-drop-line")).toBeVisible();
  await settled(page);
});

desktop("search", async ({ page, app }) => {
  await app.home();
  await page.keyboard.press("Meta+k");
  const threads = page.locator(".cl-palette-tabs button", { hasText: "Threads" });
  if ((await threads.getAttribute("aria-pressed")) !== "true") await threads.click();
  await expect(page.locator("[data-palette-results-clip] [role=option]").first()).toBeVisible();
}, true);
desktop("search-sorting", async ({ page, app }) => {
  await app.home();
  await page.keyboard.press("Meta+k");
  const threads = page.locator(".cl-palette-tabs button", { hasText: "Threads" });
  if ((await threads.getAttribute("aria-pressed")) !== "true") await threads.click();
  await page.locator('button[aria-label^="Filter and sort"]').click();
  await expect(page.getByRole("menuitemradio").first()).toBeVisible();
});
desktop("search-found", async ({ page, app }) => {
  await app.home();
  await page.keyboard.press("Meta+k");
  const threads = page.locator(".cl-palette-tabs button", { hasText: "Threads" });
  if ((await threads.getAttribute("aria-pressed")) !== "true") await threads.click();
  await page.keyboard.type("release the");
  await expect(page.locator("[data-palette-results-clip] [role=option]")).toHaveCount(2);
  await page.waitForTimeout(300);
});
desktop("search-commands", async ({ page, app }) => {
  await app.home();
  await page.keyboard.press("Meta+k");
  await page.locator(".cl-palette-tabs button", { hasText: "Commands" }).click();
  await expect(page.locator("[data-palette-action-kind]").first()).toBeVisible();
});

desktop("thread-menu", async ({ page, app }) => {
  await app.thread("short");
  await page.locator('header button[aria-label="Thread actions"]').click();
  await expect(page.getByRole("menu")).toBeVisible();
}, true);

for (const [name, path] of [["file-markdown", "docs/guide.md"], ["file-short", "docs/short.md"], ["file-code", "app.py"]]) {
  desktop(name, async (stage) => {
    await stage.app.thread("short");
    await openFile(stage, path);
  }, name === "file-markdown");
}
desktop("file-outline", async (stage) => {
  await stage.app.thread("short");
  await openFile(stage, "docs/guide.md");
  const at = await box(stage.page.locator(".cl-outline-dashes"));
  await stage.page.mouse.move(at.centerX, at.centerY);
  await stage.page.waitForTimeout(250);
});

desktop("with-markdown-composer", async ({ page, app, world }) => {
  if (!world.plugins.composer) return;
  await world.use("markdown-composer");
  await app.thread("short");
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Run `npm test` and **look**");
  await page.keyboard.press("Shift+Enter");
  await page.waitForTimeout(200);
});

desktop("terminal", async ({ page, app, world }) => {
  await world.set({ autoSendResult: false });
  await app.thread(await world.start("Commands", "Give me a command"));
  // Another time and another place in the list with every run.
  await page.addStyleTag({ content: "[data-sidebar=panel] *, [data-timeline-row-id]:not(:last-child) { visibility: hidden !important; }" });
  await page.locator("[data-inline-terminal-fence] .cl-run").first().click();
  await expect(page.locator(".cl-terminal .xterm-rows")).toContainText("two", { timeout: 10_000 });
  await page.waitForTimeout(500);
}, true);

desktop("questions", questions, true);
desktop("questions-several", async (stage) => {
  await questions(stage);
  await answer(stage.page, "Celery").click();
  await answer(stage.page, "A new order").click();
  await answer(stage.page, "A refund").click();
  await away(stage.page);
}, true);
desktop("questions-own", async (stage) => {
  await questions(stage);
  await own(stage.page).click();
  await card(stage.page).locator("textarea").fill("A new queue, but in the tables that are there already");
});
desktop("questions-preview", toPreview, true);
desktop("message-long", writeMuch);
desktop("message-folded", async (stage) => {
  await writeMuch(stage);
  await fold(stage.page).click();
  await away(stage.page);
}, true);

desktop("told", async ({ page, app }) => {
  await app.thread("lead");
  await expect(page.locator(".cl-told-line")).toContainText("Worked for");
});
desktop("told-several", async ({ page, app }) => {
  await app.thread("team");
  await expect(page.locator(".cl-told-list time")).toHaveCount(1);
}, true);
desktop("told-open", async ({ page, app }) => {
  await app.thread("team");
  await page.locator(".cl-told-line > button").click();
  await expect(page.locator(".cl-told-list time")).toHaveCount(3);
  await page.locator(".cl-told-list > button").first().hover();
}, true);

/* ------------------------------------------------------------------ phone */

const write = async ({ page, app }: Stage) => {
  await app.thread("short");
  await page.locator("form[data-promptbox] .ProseMirror").tap();
  await expect(page.locator(".cl-rings > button")).toBeVisible();
};
const openSidebar = async ({ page, app }: Stage) => {
  await app.home();
  await page.locator("[data-sidebar=trigger]").first().tap();
  await expect(page.locator(".cl-nav-row").first()).toBeInViewport();
  await settled(page);
};

phone("home", ({ app }) => app.home(), true);
phone("thread", ({ app }) => app.thread("short"), true);
phone("answer", ({ app }) => app.thread("rich"));
phone("commands", ({ app }) => app.thread("commands"));
phone("writing", write);
phone("models", async (stage) => {
  await write(stage);
  await stage.page.locator(".cl-model-button").tap();
  await expect(stage.page.getByRole("radiogroup", { name: "Effort" })).toBeVisible();
}, true);
phone("limits", async (stage) => {
  await write(stage);
  await stage.page.locator(".cl-rings > button").tap();
  await expect(stage.page.locator(".cl-limits-card")).toBeVisible();
});
phone("context", async (stage) => {
  await write(stage);
  await stage.page.locator('button[aria-label^="Context window"]').tap();
  await expect(stage.page.getByText("System tools")).toBeVisible();
});
phone("plus", async (stage) => {
  await write(stage);
  await stage.page.locator('button[aria-label="Prompt actions"]').tap();
  await expect(stage.page.locator("[data-persistent-drawer-content]")).toBeVisible();
});
phone("project", async ({ page, app }) => {
  await app.home();
  await page.locator("button[data-promptbox-project-control]").tap();
  await expect(page.locator("[data-persistent-drawer-content]")).toBeVisible();
});
phone("message-menu", async ({ page, app }) => {
  await app.thread("short");
  await page.locator('[data-message-column=""] button[aria-label="Message actions"]').first().tap();
  await expect(page.locator("[data-persistent-drawer-content]")).toBeVisible();
});
phone("file", async ({ page, app }) => {
  await app.thread("rich");
  await page.getByRole("link", { name: "the guide" }).evaluate((link) => (link as HTMLElement).click());
  await expect(page.locator("[data-file-preview-scroll-container] [data-markdown-preview]")).toBeVisible();
  await page.waitForTimeout(500);
});
phone("sidebar", openSidebar, true);
phone("sidebar-more", async (stage) => {
  await openSidebar(stage);
  await stage.page.locator(".cl-nav > .cl-nav-row").last().tap();
  await expect(stage.page.locator(".cl-nav-more")).toBeVisible();
});
phone("sidebar-customize", async (stage) => {
  await openSidebar(stage);
  await stage.page.locator(".cl-nav > .cl-nav-row").last().tap();
  await stage.page.locator(".cl-nav-more").getByRole("button", { name: "Customize" }).tap();
});
phone("sidebar-filters", async (stage) => {
  await openSidebar(stage);
  await filter(stage.page, "Recent").tap();
  await expect(stage.page.locator(".cl-thread").first()).toBeVisible();
}, true);
phone("sidebar-folders", async (stage) => {
  stage.world.folders();
  await openSidebar(stage);
  await expect(stage.page.locator(".cl-folder")).toHaveCount(2);
}, true);
phone("sidebar-folders-menu", async (stage) => {
  stage.world.folders();
  await openSidebar(stage);
  await stage.page.locator(".cl-folder-more").first().tap();
  await settled(stage.page);
});
phone("search", async (stage) => {
  await openSidebar(stage);
  await stage.page.locator(".cl-nav > .cl-nav-row").last().tap();
  await stage.page.locator(".cl-nav-more").getByRole("button", { name: "Search threads" }).tap();
  await expect(stage.page.locator("[data-palette-results-clip] [role=option]").first()).toBeVisible();
});

phone("questions", questions, true);
phone("questions-own", async (stage) => {
  await questions(stage);
  await own(stage.page).tap();
  await card(stage.page).locator("textarea").fill("A new queue, but in the tables that are there already");
});
phone("questions-preview", toPreview);
phone("message-long", writeMuch);
phone("message-folded", async (stage) => {
  await writeMuch(stage);
  await fold(stage.page).tap();
}, true);

phone("told", async ({ page, app }) => {
  await app.thread("lead");
  await page.locator(".cl-told-line > button").tap();
  await expect(page.locator(".cl-told-list time")).toHaveCount(1);
});
phone("told-open", async ({ page, app }) => {
  await app.thread("team");
  await page.locator(".cl-told-line > button").tap();
  await expect(page.locator(".cl-told-list time")).toHaveCount(3);
}, true);

phone("queue", async ({ page, app, world }) => {
  await app.thread((await world.queue()) as `thr_${string}`);
  const title = page.getByRole("button", { name: "Toggle queued messages" });
  if ((await title.getAttribute("aria-expanded")) !== "true") await title.tap();
  await expect(page.locator("[data-queued-message-row]")).toHaveCount(4);
}, true);

export { scenes };

/** Brings a scene to rest: nothing moves, blinks or depends on the machine. */
export async function rest(page: Page) {
  await page.addStyleTag({
    content: `* { caret-color: transparent !important; }
      /* It turns without end, so every picture would have another angle. */
      [data-icon="Loading"], :has(> [data-icon="Loading"]) { animation: none !important; }
      /* Depends on the editors that are installed. */
      [data-thread-header-workflow-actions] { visibility: hidden !important; }`,
  });
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  // An open terminal asks for its output all the time.
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  await page.waitForTimeout(250);
  await settled(page);
}
