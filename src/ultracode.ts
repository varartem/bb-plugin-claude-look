import { useRpc } from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ultracodeContract } from "../server";

type Rpc = ReturnType<typeof useRpc<typeof ultracodeContract>>;
export type UltracodeEffort = Awaited<ReturnType<Rpc["call"]>>["effort"];
type Effort = NonNullable<UltracodeEffort>;

/** What bb runs Ultracode at unless another effort was picked beside it. */
const DEFAULT: Effort = "xhigh";

const known = new Map<string, Effort>();
const listeners = new Set<() => void>();
const keyOf = (threadId: string | null) => threadId ?? "new";

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function remember(threadId: string | null, effort: Effort) {
  known.set(keyOf(threadId), effort);
  for (const listener of listeners) listener();
}

/** The effort a thread's Ultracode turns run at. See ultracode-effort.ts. */
export function useUltracodeEffort(threadId: string | null): [Effort, (effort: Effort) => Promise<void>] {
  const rpc = useRpc<typeof ultracodeContract>();
  const effort = useSyncExternalStore(
    subscribe,
    useCallback(() => known.get(keyOf(threadId)) ?? DEFAULT, [threadId]),
  );
  useEffect(() => {
    if (known.has(keyOf(threadId))) return;
    rpc.call("getUltracodeEffort", { threadId }).then(
      ({ effort: saved }) => remember(threadId, saved ?? DEFAULT),
      () => {},
    );
  }, [rpc, threadId]);
  const save = useCallback(
    async (next: Effort) => {
      const before = known.get(keyOf(threadId)) ?? DEFAULT;
      remember(threadId, next);
      try {
        await rpc.call("setUltracodeEffort", { threadId, effort: next });
      } catch (error) {
        remember(threadId, before);
        throw error;
      }
    },
    [rpc, threadId],
  );
  return [effort, save];
}
