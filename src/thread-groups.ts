import type { PluginSidebarThread as Thread } from "@get-bb/plugin-sdk/app";

export type Filter = "all" | "recent" | "active" | "input" | "unread";

export interface ThreadGroup {
  title: string;
  threads: Thread[];
}

export const isShown = (thread: Thread) => !thread.isHidden && !thread.isArchived;

/** The group bb files each thread under: a nested one is where the first of its family is. */
export function ownersOf(threads: readonly Thread[]): Map<string, string> {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const owners = new Map<string, string>();
  const find = (thread: Thread, depth: number): string => {
    const known = owners.get(thread.id);
    if (known) return known;
    const parent = depth < 50 ? byId.get(thread.parentThreadId ?? "") : undefined;
    const owner = parent ? find(parent, depth + 1) : thread.sectionId ? `section:${thread.sectionId}` : "threads";
    owners.set(thread.id, owner);
    return owner;
  };
  for (const thread of threads) find(thread, 0);
  return owners;
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

export function dayOf(time: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const isThisYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: isThisYear ? undefined : "numeric" });
}

/** Threads under titles, both in the order they come in. */
export function groupBy(threads: readonly Thread[], titleOf: (thread: Thread) => string): ThreadGroup[] {
  const groups = new Map<string, Thread[]>();
  for (const thread of threads) {
    const title = titleOf(thread);
    const group = groups.get(title);
    if (group) group.push(thread);
    else groups.set(title, [thread]);
  }
  return [...groups].map(([title, threads]) => ({ title, threads }));
}

/** The first so many threads, with the groups they are in. */
export function firstOf(groups: readonly ThreadGroup[], limit: number): ThreadGroup[] {
  let left = limit;
  return groups.flatMap(({ title, threads }) => {
    const part = threads.slice(0, Math.max(0, left));
    left -= part.length;
    return part.length > 0 ? [{ title, threads: part }] : [];
  });
}
