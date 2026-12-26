import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { copyStand, SHOWN_AT, startBb, type Bb } from "../stand/bb.ts";
import { GREETING, type Stand, type ThreadName } from "../stand/seed.ts";
import { HOME } from "./global-setup.ts";

export { expect, SHOWN_AT };
export type { ThreadName };

type Settings = { greeting: string; name: string; showGreeting: boolean; limitsStyle: "rings" | "bars"; limitsPace: boolean; commandColors: string; monochromeIcons: boolean; autoSendResult: boolean };

export interface World extends Stand {
  bb: Bb;
  /** Changes settings of the plugin for one test. */
  set: (values: Partial<Settings>) => Promise<void>;
  /** Switches another plugin on for one test. */
  use: (id: "markdown-composer") => Promise<void>;
  rpc: (pluginId: string, method: string, input: unknown) => unknown;
  /** A thread that keeps working, with messages that wait for it. Gone after the test. */
  queue: (texts?: string[]) => Promise<string>;
  /** A thread with this title and first message, or a child of another. Gone after the test. */
  start: (title: string, prompt: string, parentThreadId?: string) => Promise<`thr_${string}`>;
  /** Puts folders of sections into the sidebar for one test. Without a list: Work with the section Work, and an empty one. */
  folders: (list?: { id: string; name: string; sections: string[] }[]) => void;
  /** Changes one of bb's own preferences for one test. */
  prefer: (key: string, value: unknown) => void;
}

export interface App {
  home: () => Promise<void>;
  /** One of the stand's threads by its name, or any by its id. */
  thread: (name: ThreadName | `thr_${string}`) => Promise<void>;
  dark: () => Promise<void>;
}

const ID = "claude-look";
/** What waits in a queue of a test. The last one waits for its time, the second has a picture. */
export const QUEUE = ["Then run the whole suite again and tell me which tests are still slow, with their times and the file each of them is in, sorted by time, the slowest first", "Look at the **screenshot** and `conftest.py`", "And clean up", "Write the release notes"];

/** Runs in the page: every rule of the theme and of the plugin, and whether something on the page matches it now. */
function rulesInUse(): [string, boolean][] {
  const found: [string, boolean][] = [];
  const visit = (list: CSSRuleList, parent: string, path: string) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        const own = rule.selectorText;
        const full = !parent ? own : own.includes("&") ? own.replaceAll("&", `:is(${parent})`) : `:is(${parent}) ${own}`;
        // A pseudo-element cannot be looked for, what it stands on can.
        const bare = full.replace(/::?(before|after|marker|placeholder|backdrop|highlight\([^)]*\)|-webkit-[a-z-]+|-moz-[a-z-]+)/g, "");
        let isUsed = false;
        try {
          isUsed = document.querySelector(bare || "*") !== null;
        } catch {
          isUsed = true;
        }
        if (rule.style.length) found.push([`${path}${full}`, isUsed]);
        visit(rule.cssRules, full, path);
      } else if (rule instanceof CSSMediaRule) {
        const isOn = matchMedia(rule.conditionText).matches;
        if (isOn) visit(rule.cssRules, parent, `@${rule.conditionText} `);
      } else if ("cssRules" in rule && !(rule instanceof CSSKeyframesRule)) {
        visit((rule as CSSGroupingRule).cssRules, parent, path);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      const text = [...sheet.cssRules].slice(0, 400).map((rule) => rule.cssText.slice(0, 200)).join("");
      if (/cl-clay|\.cl-nav-row|\.cl-pop/.test(text)) visit(sheet.cssRules, "", "");
    } catch {
      // A sheet from elsewhere.
    }
  }
  return found;
}

export const test = base.extend<{ app: App; world: World; errors: string[]; coverage: void }, { stand: Stand & { bb: Bb } }>({
  stand: [
    async ({}, use, info) => {
      const template = process.env.CL_TEMPLATE!;
      const dir = join(HOME, `worker-${process.pid}-${info.parallelIndex}`);
      copyStand(template, dir);
      const bb = await startBb(dir);
      await use({ ...(JSON.parse(readFileSync(join(template, "stand.json"), "utf8")) as Stand), bb });
      await bb.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
    { scope: "worker", timeout: 40_000 },
  ],

  world: async ({ stand }, use) => {
    const { bb } = stand;
    const undo: (() => Promise<unknown> | unknown)[] = [];
    await use({
      ...stand,
      async set(values) {
        for (const [key, value] of Object.entries(values)) bb.cli("plugin", "config", ID, "set", key, String(value));
        undo.push(() => {
          for (const key of Object.keys(values)) {
            if (key === "greeting") bb.cli("plugin", "config", ID, "set", key, GREETING);
            else bb.cli("plugin", "config", ID, "unset", key);
          }
        });
      },
      async use(id) {
        await bb.sdk.plugins.enable({ pluginId: id });
        undo.push(() => bb.sdk.plugins.disable({ pluginId: id }));
      },
      async start(title, prompt, parentThreadId) {
        const { id } = await bb.sdk.threads.spawn({ projectId: stand.project, environment: { type: "project-default" }, providerId: "claude-code", title, prompt, ...(parentThreadId ? { parentThreadId } : {}) } as never);
        undo.push(() => {
          try {
            bb.cli("thread", "delete", id, "--yes", "--confirm-child-threads");
          } catch (error) {
            // The test itself may have deleted it.
            if (!/404|not found/i.test(String(error))) throw error;
          }
        });
        return id as `thr_${string}`;
      },
      folders(list = [{ id: "job", name: "Job", sections: [stand.sections.work, stand.sections.empty].map((id) => `section:${id}`) }, { id: "ideas", name: "Ideas", sections: [] }]) {
        const { rpc } = this as World;
        const before = rpc("claude-look", "getFolders", {});
        rpc("claude-look", "setFolders", { folders: list, order: ["pinned", ...list.map(({ id }) => `folder:${id}`), "threads"] });
        undo.push(() => {
          rpc("claude-look", "setFolders", before);
          bb.cli("thread-list", "prefs", "reset", "manualSectionOrder");
        });
      },
      prefer(key, value) {
        bb.cli("settings", "ui", "set", key, typeof value === "string" ? value : JSON.stringify(value));
        undo.push(() => bb.cli("settings", "ui", "reset", key));
      },
      async queue(texts = QUEUE) {
        const { threads } = bb.sdk;
        const { id: threadId } = await threads.spawn({ projectId: stand.project, environment: { type: "project-default" }, providerId: "claude-code", model: "opus", reasoningLevel: "high", title: "Busy", prompt: "Keep working" } as never);
        undo.push(() => bb.cli("thread", "delete", threadId, "--yes"));
        // The first thread of a bb also starts the agent, which takes its time on a busy machine.
        await expect.poll(async () => (await threads.get({ threadId })).status, { timeout: 15_000 }).toBe("active");
        for (const [index, text] of texts.entries()) {
          const row = JSON.parse(bb.cli("thread", "queue", "create", threadId, text, ...(index === 1 ? ["--image", join(stand.dir, "picture.png")] : []), "--json")) as { id: string; updatedAt: number };
          if (index === 3) await threads.queuedMessages.update({ threadId, queuedMessageId: row.id, expectedUpdatedAt: row.updatedAt, sendAt: Date.parse("2026-03-02T14:15:00Z") } as never);
        }
        return threadId;
      },
      rpc(pluginId, method, input) {
        const file = join(bb.dir, "input.json");
        writeFileSync(file, JSON.stringify(input));
        return JSON.parse(bb.cli("plugin", "rpc", "call", pluginId, method, "--input-file", file, "--json"));
      },
    });
    for (const step of undo.reverse()) await step();
  },

  /** With CL_COVERAGE: what of the plugin's script and styles the test made use of. See scripts/coverage.mjs. */
  coverage: [
    // After the world, so that it looks before the settings of the test are put back.
    async ({ page, browserName, world }, use, info) => {
      void world;
      const dir = process.env.CL_COVERAGE;
      if (!dir) return use();
      const isChrome = browserName === "chromium";
      if (isChrome) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      const rules = await page.evaluate(rulesInUse).catch(() => []);
      const scripts = isChrome ? await page.coverage.stopJSCoverage() : [];
      mkdirSync(dir, { recursive: true });
      const own = scripts.filter(({ source }) => source?.includes("cl-composer-mounted") && source.includes("cl-palette-shown"));
      writeFileSync(join(dir, `${info.testId}.json`), JSON.stringify({ scripts: own, rules }));
    },
    { auto: true },
  ],

  /** Nothing in the tests may leave an error on the page. */
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => {
        // A browser's note that sizes are settled in the next frame, not a fault. bb's long lists cause it.
        if (!/ResizeObserver loop/.test(String(error))) errors.push(String(error));
      });
      await use(errors);
      expect(errors, "errors on the page").toEqual([]);
    },
    { auto: true },
  ],

  app: async ({ page, world }, use) => {
    await page.clock.setFixedTime(SHOWN_AT);
    const open = async (path: string) => {
      await page.goto(world.bb.url + path);
      await page.waitForFunction(() => document.querySelector("form[data-promptbox]") && document.fonts.status === "loaded");
    };
    await use({
      async home() {
        await open("/");
        await page.locator(".cl-model-button").waitFor();
      },
      async thread(name) {
        await open(`/threads/${name.startsWith("thr_") ? name : world.threads[name as ThreadName]}`);
        // On a phone the message box is folded, and the model is in it.
        await page.locator(".cl-model-button:visible, form[data-promptbox-collapsed], [data-question-form]").first().waitFor();
        await page.locator("[data-timeline-row-id]").first().waitFor();
      },
      async dark() {
        await page.emulateMedia({ colorScheme: "dark" });
      },
    });
  },
});

/** A computed style of the first match, by its CSS name. */
export const css = (target: Locator, name: string, pseudo?: string) =>
  target.first().evaluate((element, [name, pseudo]) => getComputedStyle(element, pseudo || undefined).getPropertyValue(name), [name, pseudo ?? ""] as const);

export async function box(target: Locator) {
  const found = await target.first().boundingBox();
  if (!found) throw new Error("The element is not on the screen");
  return { ...found, right: found.x + found.width, bottom: found.y + found.height, centerX: found.x + found.width / 2, centerY: found.y + found.height / 2 };
}

/** A colour, custom properties of the theme included, as the browser paints it. */
export const paint = (page: Page, value: string) =>
  page.evaluate((value) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = value;
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, value);

/** Until nothing moves: no transition or animation of a finite length is running. */
export const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((item) => item.playState !== "running" || item.effect?.getComputedTiming().iterations === Infinity));

/** The shape an icon is drawn with. */
export const shapeOf = (icon: Locator) => icon.first().evaluate((svg) => getComputedStyle(svg.querySelector("path")!).getPropertyValue("d"));

export const names = (list: Locator) => list.evaluateAll((items) => items.map((item) => (item as HTMLElement).innerText.trim()));

export const SERIF = /ui-serif/;
export const SANS = /^system-ui/;

/** Lets bb believe that a new version of it is waiting. */
export const withUpdate = (page: Page, activity: object = { phase: "idle" }) =>
  page.route("**/api/v1/system/app-update", (route) =>
    route.fulfill({
      json: {
        activity,
        available: { behindSince: null, channel: "latest", commit: null, commitCount: null, subjects: [], version: "0.53.0" },
        blocked: null,
        current: { commit: null, version: "0.52.0" },
        lastResult: null,
        runningThreadCount: 0,
        support: { kind: "supported", mode: "npm" },
        autoUpdate: false,
        availableSkipped: false,
        scheduled: null,
      },
    }),
  );

export const panel = (page: Page) => page.locator("[data-sidebar=panel]");
export const threadRow = (page: Page, title: string) => panel(page).locator(".group\\/thread-row", { hasText: title });

/**
 * Lets bb believe that it runs in its own window on a Mac: with the title bar,
 * the place for the traffic lights and the frame the look takes away.
 */
export const asDesktopApp = (page: Page) =>
  page.addInitScript(() => {
    const off = () => () => {};
    const info = { version: "0.52.0", platform: "macos", lastCheckedAt: null, latestVersion: null, pendingVersion: null, updateAvailable: false, updateDownloaded: false };
    (window as never as { bbDesktop: object }).bbDesktop = {
      ...info,
      browser: new Proxy({}, { get: (_target, name) => (/^on/.test(String(name)) ? off : async () => []) }),
      getInfo: async () => info,
      checkForUpdates: async () => info,
      installUpdate: async () => {},
      onChange: off,
      getWindowState: async () => ({ isFullScreen: false }),
      onWindowStateChange: off,
      onZoomChange: off,
      openExternalUrl() {},
      setTheme() {},
      macosTrafficLightInset: 70,
      macosTrafficLightTopInset: 12,
    };
  });
