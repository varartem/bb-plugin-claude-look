import { useEffect, useSyncExternalStore } from "react";

/**
 * Plan limits of every provider, read by bb's Provider usage plugin. One store
 * serves all composers; while one is on screen in a visible window the numbers
 * are read anew every 30 seconds, and when the window comes back to front.
 */
const URL = "/api/v1/plugins/bb--provider-usage/rpc/getUsage";
const REFRESH_MS = 30_000;

export interface Limit {
  label: string;
  /** 0 to 100. */
  used: number;
  resetsAt: number | null;
  /** How long the period runs, when its name tells. */
  period: number | null;
}
export interface Plan {
  providerId: string;
  name: string;
  plan: string | null;
  limits: Limit[];
}

interface Response {
  result?: {
    machines: {
      providers: {
        providerId: string;
        displayName: string;
        usage: {
          status: string;
          planLabel?: string | null;
          windows?: { label: string; usedPercent: number; resetsAt: string | null }[];
        } | null;
      }[];
    }[];
  };
}

const HOUR = 3_600_000;

export function periodOf(label: string): number | null {
  const hours = /^(five|\d+)[- ]?h(ou)?r/i.exec(label)?.[1];
  if (hours) return (hours.toLowerCase() === "five" ? 5 : Number(hours)) * HOUR;
  if (/^(daily|day)\b/i.test(label)) return 24 * HOUR;
  // bb's names for the five hours of a plan and for the week of a single model.
  if (/^current session\b/i.test(label)) return 5 * HOUR;
  if (/^(week|fable|opus|sonnet|haiku)/i.test(label)) return 7 * 24 * HOUR;
  return null;
}

let plans: readonly Plan[] = [];
let askedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

async function load(providerIds: string[]) {
  // A second less: a timer may fire a moment early, and must not skip its turn.
  if (loading || document.hidden || Date.now() - askedAt < REFRESH_MS - 1000) return;
  // What bb remembers is enough to draw the first rings at once. It may be a
  // minute old, though, so later reads go past it.
  const force = askedAt > 0;
  askedAt = Date.now();
  loading = true;
  try {
    const response = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ force, machineIds: null, maxAgeMs: REFRESH_MS, providerIds }),
    });
    if (!response.ok) return;
    const { result } = (await response.json()) as Response;
    const seen = new Set<string>();
    plans = (result?.machines ?? [])
      .flatMap((machine) => machine.providers)
      .flatMap(({ providerId, displayName, usage }) => {
        if (usage?.status !== "ok" || !usage.windows?.length || seen.has(providerId)) return [];
        seen.add(providerId);
        const limits = usage.windows.map(({ label, usedPercent, resetsAt }) => ({
          label,
          used: Math.min(100, Math.max(0, Math.round(usedPercent))),
          resetsAt: resetsAt ? Date.parse(resetsAt) : null,
          period: periodOf(label),
        }));
        return [{ providerId, name: displayName.replace(" Code", ""), plan: usage.planLabel ?? null, limits }];
      });
    for (const listener of listeners) listener();
  } catch {
    // Offline or without the plugin: keep what is on screen.
  } finally {
    loading = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePlans(providerIds: string[]): readonly Plan[] {
  const wanted = providerIds.join();
  useEffect(() => {
    if (!wanted) return;
    const refresh = () => void load(wanted.split(","));
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [wanted]);
  return useSyncExternalStore(subscribe, () => plans);
}

/** The limit that will stop the work first. */
export const tightest = ({ limits }: Plan) => limits.reduce((most, item) => (item.used > most.used ? item : most));

export const levelOf = (used: number) => (used >= 95 ? "critical" : used >= 80 ? "warning" : undefined);

/** The share of the period that has passed, 0 to 100. */
export function elapsedOf({ resetsAt, period }: Limit): number | null {
  if (resetsAt === null || period === null) return null;
  return Math.min(100, Math.max(0, (1 - (resetsAt - Date.now()) / period) * 100));
}

/** Whether going on at this pace uses a limit up before it resets. */
export function runsOut(limit: Limit): boolean {
  const elapsed = elapsedOf(limit);
  // The first minutes of a period say nothing about its pace.
  return elapsed !== null && elapsed > 3 && limit.used > 3 && limit.used > elapsed;
}

export const shortLabel = (label: string) =>
  label
    .replace(/^(five-hour limit|current session)$/i, "5 hours")
    .replace(/^weekly limit$/i, "Week")
    .replace(/^weekly\b/i, "Week")
    .replace(/ limit$/i, "");

export function untilReset(resetsAt: number | null): string {
  const minutes = resetsAt === null ? NaN : Math.ceil((resetsAt - Date.now()) / 60_000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes <= 0) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}
