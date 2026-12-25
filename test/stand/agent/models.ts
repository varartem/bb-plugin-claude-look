/** Shaped like the lists the real providers give, with the same quirks in the names. */
type Effort = "low" | "medium" | "high" | "xhigh" | "ultracode" | "max" | "ultra";

const efforts = (...levels: Effort[]) => levels.map((reasoningEffort) => ({ reasoningEffort, description: reasoningEffort }));
const model = (id: string, displayName: string, levels: Effort[], defaultReasoningEffort: Effort, fast = false, isDefault = false) => ({
  id,
  model: id,
  displayName,
  description: displayName,
  supportedReasoningEfforts: efforts(...levels),
  defaultReasoningEffort,
  isDefault,
  supportedServiceTiers: fast ? [{ id: "fast", label: "Fast" }] : [],
});

const CLAUDE_LEVELS: Effort[] = ["low", "medium", "high", "xhigh", "ultracode", "max"];
const CODEX_LEVELS: Effort[] = ["low", "medium", "high", "xhigh", "max", "ultra"];

export const MODELS = {
  "claude-code": [
    model("opus", "Opus 5.6", CLAUDE_LEVELS, "high", true, true),
    model("fable", "Fable 5.2", CLAUDE_LEVELS, "high"),
    model("sonnet", "Sonnet 5.6", CLAUDE_LEVELS, "high"),
    model("haiku", "Haiku 5.5", ["low", "medium", "high"], "medium"),
    model("opus-old", "Opus 5.5", CLAUDE_LEVELS, "high", true),
    model("sonnet-old", "Sonnet 5", CLAUDE_LEVELS, "high"),
  ],
  codex: [
    model("astra", "GPT-6.3-Astra", CODEX_LEVELS, "medium", true, true),
    model("sol", "GPT-6.3-Sol", CODEX_LEVELS, "medium", true),
    model("luna", "GPT-6.3-Luna", CODEX_LEVELS, "high"),
    model("astra-old", "GPT-6.2-Astra", CODEX_LEVELS, "medium"),
    model("mini", "GPT-6.1-Mini", ["low", "medium"], "low"),
  ],
};
export type ProviderId = keyof typeof MODELS;
