import { useRpc } from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { layoutContract } from "../server";

type Rpc = ReturnType<typeof useRpc<typeof layoutContract>>;
type Layout = Awaited<ReturnType<Rpc["call"]>>;

/** Kept beside the server's copy, so the rows are right from the first frame. */
const CACHE = "claude-look:navigation";
const EMPTY: Layout = { order: [], hidden: [] };

const read = (): Layout => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE) ?? "") as Partial<Layout> | null;
    return Array.isArray(cached?.order) && Array.isArray(cached.hidden) ? (cached as Layout) : EMPTY;
  } catch {
    return EMPTY;
  }
};

let layout = read();
let isLoaded = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function remember(next: Layout) {
  layout = next;
  localStorage.setItem(CACHE, JSON.stringify(next));
  for (const listener of listeners) listener();
}

/** The arrangement of the sidebar's rows. See navigation-layout.ts. */
export function useLayout(): [Layout, (next: Layout) => Promise<void>] {
  const rpc = useRpc<typeof layoutContract>();
  const current = useSyncExternalStore(subscribe, () => layout);
  useEffect(() => {
    if (isLoaded) return;
    rpc.call("getNavigationLayout", {}).then(
      (saved) => {
        isLoaded = true;
        if (JSON.stringify(saved) !== JSON.stringify(layout)) remember(saved);
      },
      () => {},
    );
  }, [rpc]);
  const save = useCallback(
    async (next: Layout) => {
      const before = layout;
      remember(next);
      try {
        await rpc.call("setNavigationLayout", next);
      } catch (error) {
        remember(before);
        throw error;
      }
    },
    [rpc],
  );
  return [current, save];
}
