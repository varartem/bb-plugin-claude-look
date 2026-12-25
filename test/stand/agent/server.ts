import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { ID } from "./id.js";
import { MODELS } from "./models.js";

const HOUR = 3_600_000;
/** What the clock of the tested page shows, as in bb.ts. */
const SHOWN_AT = Date.parse("2026-03-02T12:30:40Z");
const window = (id: string, label: string, usedPercent: number, inMs: number) => ({ id, label, usedPercent, inMs });

/** Three limits of Claude and two of Codex, named as bb names them. */
const DEFAULT_LIMITS = {
  "claude-code": {
    plan: "Max 20x",
    windows: [
      window("5h", "Current session", 36, 2.5 * HOUR),
      window("week", "Weekly limit", 62, 60 * HOUR),
      window("fable", "Fable", 88, 60 * HOUR),
    ],
  },
  codex: {
    plan: "Pro",
    windows: [window("5h", "Current session", 12, 4 * HOUR), window("week", "Weekly limit", 97, 20 * HOUR)],
  },
};
type Limits = Record<string, { plan: string | null; windows: { id: string; label: string; usedPercent: number; inMs: number | null }[] }>;

// What bb's Provider usage plugin asks its sources. It finds those with a description.
const usageContract = defineRpcContract({
  "provider-usage.v1.listResources": { input: z.unknown(), output: z.unknown(), experimental_description: "The plans of this provider." },
  "provider-usage.v1.getResource": { input: z.object({ resourceId: z.string() }).loose(), output: z.unknown(), experimental_description: "The limits of one plan." },
});
const standContract = defineRpcContract({
  setLimits: { input: z.unknown(), output: z.null() },
});

/** Installed twice, once per provider, as bb has them. See install.ts. */
export default function plugin(bb: BbPluginApi) {
  const isClaude = ID === "claude-code";
  const levels = isClaude
    ? [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["xhigh", "Extra High"], ["ultracode", "Ultracode"], ["max", "Max"]]
    : [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["xhigh", "Extra High"], ["max", "Max"], ["ultra", "Ultra"]];
  bb.providers.register({
    id: ID,
    displayName: isClaude ? "Claude Code" : "Codex",
    icon: isClaude ? "./icons/claude.svg" : "./icons/codex.svg",
    strings: { signInHint: "Nothing to sign in to.", expiredHint: "Never expires.", installUrl: "https://example.com", brandPrefix: isClaude ? "Claude " : "GPT-", iconTint: isClaude ? { light: "#d97757", dark: "#d97757" } : { light: "#2f6fed", dark: "#6f9dff" } },
    maintenance: { health: true, usage: false, installation: false },
    capabilities: {
      supportsServiceTier: true,
      supportsNativeUserQuestion: true,
      fork: "checkpoint",
      supportsManualCompaction: false,
      supportsThreadArchive: false,
      supportsThreadRename: false,
      permissionModes: ["accept-edits", "auto", "full"],
      reasoningLevels: levels.map(([level]) => level),
    },
    reasoningLevels: levels.map(([level, label]) => ({ id: level, label })),
    serviceTiers: [{ id: "default", label: "Default" }, { id: "fast", label: "Fast" }],
    composerActions: ["plan"],
    ...(isClaude ? { completedTurnDisplay: "flat" as const } : {}),
    models: { fallback: MODELS[ID] },
    deriveProviderOptions: ({ model }) => ({ provider: ID, model }),
  } as Parameters<typeof bb.providers.register>[0]);

  const defaults: Limits = { [ID]: DEFAULT_LIMITS[ID] };
  let limits = defaults;
  bb.rpc.register(usageContract, {
    "provider-usage.v1.listResources": () => ({
      label: "Stand",
      resources: Object.keys(limits).map((id) => ({ accountKey: null, id, providerId: id, label: id, scope: { kind: "shared" } })),
    }),
    "provider-usage.v1.getResource": ({ resourceId }) => {
      const { plan, windows } = limits[resourceId];
      return {
        accountKey: null,
        observedAt: Date.now(),
        usage: {
          status: "ok",
          plan: null,
          accountEmail: null,
          planLabel: plan,
          windows: windows.map(({ inMs, ...rest }) => ({
            kind: "custom",
            ...rest,
            resetsAt: inMs === null ? null : new Date(SHOWN_AT + inMs).toISOString(),
            model: null,
            cost: null,
          })),
        },
      };
    },
  }, { experimental_discoverable: true, experimental_description: "Made-up limits." });
  bb.rpc.register(standContract, {
    setLimits(next) {
      limits = (next as Limits | null) ?? defaults;
      return null;
    },
  });
}
