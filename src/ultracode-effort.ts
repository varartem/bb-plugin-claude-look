import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

/**
 * To bb Ultracode is one more step on the effort scale, so turning it on means
 * Extra effort. Claude Code keeps the two apart. This remembers the effort
 * picked beside Ultracode and hands it to Claude Code with the session's
 * environment, where it goes before the one bb passes. bb restarts a session
 * whose environment changed on its next turn, so a new pick applies right away.
 */
const PROVIDER = "claude-code";
const NEW_THREAD = "new";

const effort = z.enum(["low", "medium", "high", "xhigh", "max"]);
type Effort = z.infer<typeof effort>;

export const ultracodeContract = defineRpcContract({
  getUltracodeEffort: {
    input: z.object({ threadId: z.string().nullable() }),
    output: z.object({ effort: effort.nullable() }),
  },
  setUltracodeEffort: {
    input: z.object({ threadId: z.string().nullable(), effort }),
    output: z.object({ effort }),
  },
});

export function registerUltracodeEffort(bb: BbPluginApi) {
  const { kv } = bb.storage;
  const keyOf = (threadId: string | null) => `ultracode-effort:${threadId ?? NEW_THREAD}`;
  const read = async (threadId: string | null) => effort.nullable().catch(null).parse((await kv.get(keyOf(threadId))) ?? null);
  /** A fork goes on with the effort of the thread it came from. */
  const effortOf = async ({ id, sourceThreadId }: { id: string; sourceThreadId: string | null }) =>
    (await read(id)) ?? (sourceThreadId ? await read(sourceThreadId) : null);

  bb.rpc.register(ultracodeContract, {
    async getUltracodeEffort({ threadId }) {
      const effort = threadId ? await effortOf(await bb.sdk.threads.get({ threadId })) : await read(null);
      return { effort };
    },
    async setUltracodeEffort({ threadId, effort: next }) {
      await kv.set(keyOf(threadId), next);
      return { effort: next };
    },
  });

  // Only a turn sent with Ultracode takes the effort along. The level is known
  // here, just before bb asks for the environment.
  const sending = new Map<string, Effort>();
  bb.experimental_hooks.on("message.dispatch", async ({ thread, requestedExecution }) => {
    if (requestedExecution.providerId === PROVIDER) {
      let picked: Effort | null = null;
      if (requestedExecution.reasoningLevel === "ultracode") {
        picked = await effortOf(thread);
        if (!picked && thread.status === "pending") {
          picked = await read(null);
          if (picked) await kv.set(keyOf(thread.id), picked);
        }
      }
      if (picked) sending.set(thread.id, picked);
      else sending.delete(thread.id);
    }
    return { action: "proceed" };
  });

  bb.providers.experimental_contributeEnv(PROVIDER, ({ threadId }) => {
    const value = threadId ? sending.get(threadId) : undefined;
    return value ? [{ name: "CLAUDE_CODE_EFFORT_LEVEL", value, reason: "The effort picked beside Ultracode", recordValue: true }] : [];
  });

  bb.events.on("thread.deleted", ({ thread }) => {
    sending.delete(thread.id);
    void kv.delete(keyOf(thread.id));
  });
}
