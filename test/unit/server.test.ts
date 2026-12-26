import { createFakePluginHost, makeMessageDispatchHookContext, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { describe, expect, it } from "vitest";
import plugin from "../../server";

const CLAUDE = "claude-code";

const EMPTY_FOLDERS = { folders: [], order: [] };

function load(options: { sectionOrder?: string[]; theme?: string; navigation?: string; threads?: Record<string, { sourceThreadId?: string | null }> } = {}) {
  const written: { theme?: unknown; navigation?: unknown; sectionOrder?: unknown } = {};
  const host = createFakePluginHost({
    pluginId: "claude-look",
    sdk: {
      theme: {
        get: async () => ({ themeId: options.theme ?? "default", faviconColor: "blue" }),
        set: async (value: unknown) => void (written.theme = value),
      },
      system: {
        uiPreferences: {
          list: async () => ({ preferences: { "sidebar.navigationProvider": { value: options.navigation ?? "__automatic__", revision: 7 } } }),
          set: async (value: unknown) => void (written.navigation = value),
        },
      },
      plugins: {
        callRpc: async ({ pluginId, method, input, outputSchema }: { pluginId: string; method: string; input: { key: string; value: unknown }; outputSchema: { parse: (value: unknown) => unknown } }) => {
          expect(pluginId).toBe("thread-list");
          if (method === "listPreferences") return outputSchema.parse({ preferences: { manualSectionOrder: options.sectionOrder ?? [], showProviderIcons: false, showRowMetadata: true, rowActions: ["bb--core/archive"], more: 1 } });
          expect([method, input.key]).toEqual(["setPreference", "manualSectionOrder"]);
          written.sectionOrder = input.value;
          return {};
        },
      },
      threads: {
        get: async ({ threadId }: { threadId: string }) => makeThreadResponse({ id: threadId, sourceThreadId: options.threads?.[threadId]?.sourceThreadId ?? null }),
      },
    } as never,
  });
  plugin(host.bb);
  return { ...host, written };
}

describe("settings", () => {
  const { harness } = load();
  const settings = harness.registrations.settingsDescriptors as Record<string, { type: string; default: unknown; description?: string; label: string; options?: string[]; experimental_optionLabels?: Record<string, string> }>;

  it("has these eight and no more", () => expect(Object.keys(settings)).toEqual(["greeting", "name", "showGreeting", "limitsStyle", "limitsPace", "commandColors", "autoSendResult", "monochromeIcons"]));
  it.each([
    ["greeting", ""],
    ["name", ""],
    ["showGreeting", true],
    ["limitsStyle", "rings"],
    ["limitsPace", false],
    ["autoSendResult", true],
    ["commandColors", "graphite"],
    ["monochromeIcons", true],
  ])("%s starts as %j", (name, value) => expect(settings[name].default).toBe(value));
  it("explains every one of them", () => {
    for (const { label, description } of Object.values(settings)) {
      expect(label).not.toBe("");
      expect(description?.length).toBeGreaterThan(20);
    }
  });
  it("names every option of a choice", () => {
    for (const { options, experimental_optionLabels: labels } of Object.values(settings)) if (options) expect(Object.keys(labels ?? {})).toEqual(options);
  });
  it("has the classic palette among calm and bright ones", () =>
    expect(settings.commandColors.options).toEqual(["graphite", "classic", "slate", "sage", "clay", "plum", "ocean", "sunset", "violet", "berry"]));
  it("knows nobody's name until it is told", () => expect(settings.name.default).toBe(""));
});

describe("installing", () => {
  it("turns the look and its navigation on over the defaults", async () => {
    const { harness, written } = load();
    await harness.lifecycle.install();
    expect(written).toEqual({
      theme: { themeId: "plugin:claude-look:claude", faviconColor: "blue" },
      navigation: { key: "sidebar.navigationProvider", value: "claude-look/rows", expectedRevision: 7 },
    });
  });
  it("leaves a theme that was picked on purpose", async () => {
    const { harness, written } = load({ theme: "nord" });
    await harness.lifecycle.install();
    expect(written.theme).toBeUndefined();
    expect(written.navigation).toBeDefined();
  });
  it("leaves a navigation that was picked on purpose", async () => {
    const { harness, written } = load({ navigation: "navigation/rail" });
    await harness.lifecycle.install();
    expect(written.navigation).toBeUndefined();
    expect(written.theme).toBeDefined();
  });
  it("changes nothing on a plain start", () => expect(load().written).toEqual({}));
});

describe("the arrangement of the sidebar's rows", () => {
  const EMPTY = { order: [], hidden: [] };
  it("starts empty", async () => expect(await load().harness.behavior.callRpc("getNavigationLayout", {})).toEqual(EMPTY));
  it("comes back as it was saved", async () => {
    const { harness } = load();
    const next = { order: ["b", "a"], hidden: ["claude-look/updates"] };
    expect(await harness.behavior.callRpc("setNavigationLayout", next)).toEqual(next);
    expect(await harness.behavior.callRpc("getNavigationLayout", {})).toEqual(next);
  });
  it("survives a restart", async () => {
    const { harness } = load();
    await harness.behavior.callRpc("setNavigationLayout", { order: ["a"], hidden: [] });
    const { harness: next } = await harness.lifecycle.reload(plugin);
    expect(await next.behavior.callRpc("getNavigationLayout", {})).toEqual({ order: ["a"], hidden: [] });
  });
  it.each([["nonsense", "text"], ["another shape", { order: "a" }], ["wrong items", { order: [1], hidden: [] }]])("falls back over %s in the storage", async (_name, value) => {
    const { bb, harness } = load();
    await bb.storage.kv.set("navigation-layout", value);
    expect(await harness.behavior.callRpc("getNavigationLayout", {})).toEqual(EMPTY);
  });
  it.each([["no hidden", { order: [] }], ["an endless order", { order: Array(201).fill("a"), hidden: [] }], ["numbers", { order: [1], hidden: [] }]])("refuses %s", async (_name, value) => {
    await expect(load().harness.behavior.callRpc("setNavigationLayout", value)).rejects.toThrow();
  });
});

describe("folders", () => {
  const work = { id: "f1", name: "Work", sections: ["section:a", "section:b"] };
  const next = { folders: [work], order: ["pinned", "folder:f1", "threads"] };
  it("are none at first", async () => expect(await load().harness.behavior.callRpc("getFolders", {})).toEqual(EMPTY_FOLDERS));
  it("come back as they were saved, after a restart too", async () => {
    const { harness } = load();
    expect(await harness.behavior.callRpc("setFolders", next)).toEqual(next);
    const { harness: other } = await harness.lifecycle.reload(plugin);
    expect(await other.behavior.callRpc("getFolders", {})).toEqual(next);
  });
  it("put bb's own order right, hidden groups included", async () => {
    const { harness, written } = load({ sectionOrder: ["pinned", "section:a", "section:hidden", "threads", "section:b"] });
    expect(await harness.behavior.callRpc("setFolders", { ...next, shown: ["pinned", "section:b", "section:a", "threads"] })).toEqual(next);
    expect(written.sectionOrder).toEqual(["pinned", "section:b", "section:hidden", "section:a", "threads"]);
  });
  it("leave bb's order alone when it is right, or not asked about", async () => {
    const { harness, written } = load({ sectionOrder: ["pinned", "threads"] });
    await harness.behavior.callRpc("setFolders", { ...next, shown: ["pinned", "threads"] });
    await harness.behavior.callRpc("setFolders", next);
    expect(written.sectionOrder).toBeUndefined();
  });
  it("tell the other windows", async () => {
    const { harness } = load();
    await harness.behavior.callRpc("setFolders", next);
    expect(JSON.stringify(harness.inspection.realtimeSignals)).toContain("Work");
  });
  it.each([["nonsense", "text"], ["another shape", { folders: {} }]])("fall back over %s in the storage", async (_name, value) => {
    const { bb, harness } = load();
    await bb.storage.kv.set("folders", value);
    expect(await harness.behavior.callRpc("getFolders", {})).toEqual(EMPTY_FOLDERS);
  });
  it.each([["a blank name", " "], ["an endless one", "a".repeat(81)]])("refuse %s", async (_name, name) => {
    await expect(load().harness.behavior.callRpc("setFolders", { folders: [{ ...work, name }], order: [] })).rejects.toThrow();
  });
  it("know how bb draws a thread", async () =>
    expect(await load().harness.behavior.callRpc("getRowLook", {})).toEqual({ showProviderIcons: false, showRowMetadata: true, rowActions: ["bb--core/archive"] }));
});

describe("the effort beside Ultracode", () => {
  type Dispatch = { thread?: Record<string, unknown>; provider?: string; level?: string | null };
  async function send({ harness }: ReturnType<typeof load>, id: string, { thread = {}, provider = CLAUDE, level = "ultracode" }: Dispatch = {}) {
    const handler = harness.registrations.hooks["message.dispatch"] as (context: unknown) => Promise<unknown>;
    const context = makeMessageDispatchHookContext({
      thread: makeThreadResponse({ id, status: "idle", ...thread }) as never,
      requestedExecution: { providerId: provider, reasoningLevel: level } as never,
    });
    expect(await handler(context)).toEqual({ action: "proceed" });
  }
  const envOf = async ({ harness }: ReturnType<typeof load>, threadId: string) =>
    (await harness.behavior.resolveProviderEnv(CLAUDE, { threadId, projectId: "p", hostId: "h" } as never)).map(({ name, value }) => [name, value]);
  const pick = ({ harness }: ReturnType<typeof load>, threadId: string | null, effort: string) => harness.behavior.callRpc("setUltracodeEffort", { threadId, effort });
  const picked = async ({ harness }: ReturnType<typeof load>, threadId: string | null) => ((await harness.behavior.callRpc("getUltracodeEffort", { threadId })) as { effort: string | null }).effort;

  it("is not set at first", async () => expect(await picked(load(), "t1")).toBeNull());
  it.each(["low", "medium", "high", "xhigh", "max"])("can be %s", async (effort) => {
    const host = load();
    await pick(host, "t1", effort);
    expect(await picked(host, "t1")).toBe(effort);
  });
  it.each(["ultracode", "none", ""])("cannot be %j", async (effort) => await expect(pick(load(), "t1", effort)).rejects.toThrow());
  it("is kept for each thread on its own", async () => {
    const host = load();
    await pick(host, "t1", "low");
    await pick(host, "t2", "max");
    expect([await picked(host, "t1"), await picked(host, "t2"), await picked(host, null)]).toEqual(["low", "max", null]);
  });
  it("goes to Claude Code with an Ultracode turn", async () => {
    const host = load();
    await pick(host, "t1", "medium");
    await send(host, "t1");
    expect(await envOf(host, "t1")).toEqual([["CLAUDE_CODE_EFFORT_LEVEL", "medium"]]);
  });
  it("stays away without a pick, so bb's own Extra applies", async () => {
    const host = load();
    await send(host, "t1");
    expect(await envOf(host, "t1")).toEqual([]);
  });
  it("stays away from a turn without Ultracode, and leaves after it was there", async () => {
    const host = load();
    await pick(host, "t1", "medium");
    await send(host, "t1", { level: "high" });
    expect(await envOf(host, "t1")).toEqual([]);
    await send(host, "t1");
    await send(host, "t1", { level: "high" });
    expect(await envOf(host, "t1")).toEqual([]);
  });
  it("stays away from other providers", async () => {
    const host = load();
    await pick(host, "t1", "medium");
    await send(host, "t1", { provider: "codex" });
    expect(await envOf(host, "t1")).toEqual([]);
  });
  it("stays away from other threads", async () => {
    const host = load();
    await pick(host, "t1", "medium");
    await send(host, "t1");
    expect(await envOf(host, "t2")).toEqual([]);
  });
  it("picked on the New thread screen goes over to the thread that starts there", async () => {
    const host = load();
    await pick(host, null, "low");
    await send(host, "t1", { thread: { status: "pending" } });
    expect(await envOf(host, "t1")).toEqual([["CLAUDE_CODE_EFFORT_LEVEL", "low"]]);
    await pick(host, null, "max");
    expect(await picked(host, "t1")).toBe("low");
  });
  it("of the New thread screen does not reach a thread that was there before", async () => {
    const host = load();
    await pick(host, null, "low");
    await send(host, "t1");
    expect(await envOf(host, "t1")).toEqual([]);
  });
  it("goes on in a fork", async () => {
    const host = load({ threads: { fork: { sourceThreadId: "t1" } } });
    await pick(host, "t1", "max");
    expect(await picked(host, "fork")).toBe("max");
    await send(host, "fork", { thread: { sourceThreadId: "t1" } });
    expect(await envOf(host, "fork")).toEqual([["CLAUDE_CODE_EFFORT_LEVEL", "max"]]);
    await pick(host, "fork", "low");
    expect([await picked(host, "fork"), await picked(host, "t1")]).toEqual(["low", "max"]);
  });
  it("is forgotten with the thread", async () => {
    const host = load();
    await pick(host, "t1", "max");
    await send(host, "t1");
    await host.harness.behavior.emitThreadEvent("thread.deleted", { thread: makeThreadResponse({ id: "t1" }) } as never);
    expect(await picked(host, "t1")).toBeNull();
    expect(await envOf(host, "t1")).toEqual([]);
  });
  it("broken in the storage counts as not set", async () => {
    const host = load();
    await host.bb.storage.kv.set("ultracode-effort:t1", "turbo");
    expect(await picked(host, "t1")).toBeNull();
  });
});
