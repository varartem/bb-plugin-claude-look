import type { useSdk } from "@get-bb/plugin-sdk/app";
import { useCallback, useSyncExternalStore } from "react";

type Sdk = ReturnType<typeof useSdk>;
export type Catalog = Awaited<ReturnType<Sdk["system"]["executionOptions"]>>;
export type Provider = Catalog["providers"][number];
export type Model = Catalog["models"][number];

/** What a composer may ask for: a provider on the thread's or a chosen machine. */
export interface CatalogRequest {
  providerId: string;
  environmentId?: string;
  hostId?: string;
}

/**
 * Model lists, shared by every composer and kept between threads, so the menu
 * opens with its content in place and a refresh happens behind it.
 */
const FRESH_MS = 5 * 60_000;
const entries = new Map<string, { catalog: Catalog; at: number }>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

const keyOf = ({ providerId, environmentId, hostId }: CatalogRequest) =>
  `${providerId}|${environmentId ?? hostId ?? ""}`;

export function loadCatalog(sdk: Sdk, request: CatalogRequest): void {
  const key = keyOf(request);
  const known = entries.get(key);
  if (pending.has(key) || (known && Date.now() - known.at < FRESH_MS)) return;
  pending.add(key);
  sdk.system
    .executionOptions(request)
    .then((catalog) => {
      entries.set(key, { catalog, at: Date.now() });
      for (const listener of listeners) listener();
    })
    // Without a list the menu stays away and bb's own picker keeps its place.
    .catch(() => {})
    .finally(() => pending.delete(key));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCatalog(request: CatalogRequest | null): Catalog | null {
  const key = request && keyOf(request);
  return useSyncExternalStore(
    subscribe,
    useCallback(() => (key ? (entries.get(key)?.catalog ?? null) : null), [key]),
  );
}
