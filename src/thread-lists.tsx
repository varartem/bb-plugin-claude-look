import {
  experimental_Icon as Icon,
  experimental_resolveThreadStatus as resolveThreadStatus,
  experimental_useProviders as useProviders,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbContext,
  useRpc,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { foldersContract } from "../server";
import { FolderList } from "./folder-list";
import { dayOf, firstOf, groupBy, isShown, ownersOf, type Filter, type ThreadGroup } from "./thread-groups";
import { ThreadRow } from "./thread-row";

const FILTERS: { id: Filter; label: string; about: string; empty: string }[] = [
  { id: "all", label: "All", about: "Sections and folders", empty: "" },
  { id: "recent", label: "Recent", about: "Every thread by its last change", empty: "No threads yet" },
  { id: "active", label: "Active", about: "Threads at work", empty: "Nothing is running" },
  { id: "input", label: "Input", about: "Threads that wait for your answer", empty: "Nothing waits for you" },
  { id: "unread", label: "Unread", about: "Threads with news", empty: "Everything is read" },
];
/** Rows drawn at once. The next ones come when the end of the list is near. */
const PART = 60;

/** Stays as it was when a phone opens the sidebar again. */
let lastFilter: Filter = "all";

const isWorking = (thread: Thread) => resolveThreadStatus({ thread, hiddenThreads: [], hasUnsubmittedDraft: false, rowStatus: null }).isWorking;

/** The filters above bb's thread list, the lists they open in its place, and the folders in it. */
export function ThreadLists({ rows, filters, results }: Record<"rows" | "filters" | "results", HTMLElement>) {
  const { status, threads, sections } = useSidebarThreads();
  const [filter, setFilter] = useState(lastFilter);
  lastFilter = filter;

  const shown = useMemo(() => threads.filter(isShown), [threads]);
  const owners = useMemo(() => ownersOf(threads), [threads]);
  const found = useMemo<Record<Filter, Thread[]>>(
    () => ({
      all: [],
      recent: filter === "recent" ? shown.toSorted((one, other) => other.updatedAt - one.updatedAt) : [],
      active: shown.filter((thread) => !thread.hasPendingInteraction && isWorking(thread)),
      input: shown.filter((thread) => thread.hasPendingInteraction),
      unread: shown.filter((thread) => thread.isUnread),
    }),
    [shown, filter],
  );
  const groups = useMemo(() => {
    if (filter === "recent") return groupBy(found.recent, (thread) => dayOf(thread.updatedAt, Date.now()));
    const names = new Map(sections.map(({ id, name }) => [`section:${id}`, name]));
    const sorted = found[filter].toSorted((one, other) => other.latestAttentionAt - one.latestAttentionAt || other.updatedAt - one.updatedAt);
    return groupBy(sorted, (thread) => names.get(owners.get(thread.id) ?? "") ?? "Threads");
  }, [found, filter, owners, sections]);

  // Marks, not :has() or :empty: those restyle the whole sidebar whenever a thread is opened.
  const isFiltered = filter !== "all";
  useLayoutEffect(() => {
    const list = filters.parentElement;
    list?.toggleAttribute("data-cl-filtered", isFiltered);
    return () => list?.removeAttribute("data-cl-filtered");
  }, [filters, isFiltered]);

  const pick = (next: Filter) => {
    if (next === filter) return;
    setFilter(next);
    // The new list starts right under the filters, wherever the old one was scrolled to.
    const list = filters.parentElement;
    if (list) list.scrollTop = Math.min(list.scrollTop, rows.offsetHeight);
  };
  return (
    <>
      {createPortal(
        <div role="group" aria-label="Thread filters">
          {FILTERS.map(({ id, label, about }) => {
            const count = id === "recent" ? 0 : found[id].length;
            return (
              <button key={id} type="button" title={about} aria-pressed={filter === id} onClick={() => pick(id)}>
                {label}
                {count > 0 ? <span>{count}</span> : null}
              </button>
            );
          })}
        </div>,
        filters,
      )}
      {isFiltered && status === "ready"
        ? createPortal(<Results key={filter} groups={groups} empty={FILTERS.find(({ id }) => id === filter)!.empty} />, results)
        : null}
      <FolderList threads={shown} sections={sections} owners={owners} isReady={status === "ready"} menus={rows} />
    </>
  );
}

const PLAIN = { showProviderIcons: true, showRowMetadata: false, rowActions: [] as string[] };

function Results({ groups, empty }: { groups: ThreadGroup[]; empty: string }) {
  const rpc = useRpc<typeof foldersContract>();
  const { threadId } = useBbContext();
  const { providers } = useProviders();
  const [look, setLook] = useState(PLAIN);
  const [limit, setLimit] = useState(PART);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rpc.call("getRowLook", {}).then(setLook, () => {});
  }, [rpc]);

  const total = groups.reduce((sum, { threads }) => sum + threads.length, 0);
  const hasMore = limit < total;
  useEffect(() => {
    if (!end.current || !hasMore) return;
    const observer = new IntersectionObserver(([{ isIntersecting }]) => isIntersecting && setLimit(limit + PART), {
      root: end.current.closest('[data-sidebar="content"]'),
      rootMargin: "0px 0px 800px",
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  if (total === 0) return <p role="status">{empty}</p>;
  return (
    <>
      {firstOf(groups, limit).map(({ title, threads }) => {
        const isOpen = !closed.has(title);
        const toggle = () => {
          const next = new Set(closed);
          if (isOpen) next.add(title);
          else next.delete(title);
          setClosed(next);
        };
        return (
          <section key={title}>
            <h3>
              <button type="button" aria-expanded={isOpen} onClick={toggle}>
                {title}
                <Icon name="ChevronRight" />
              </button>
            </h3>
            {isOpen
              ? threads.map((thread) => (
                  <ThreadRow
                    key={thread.id}
                    thread={thread}
                    provider={look.showProviderIcons ? (providers.find(({ id }) => id === thread.providerId) ?? null) : null}
                    isOpened={thread.id === threadId}
                    hasMetadata={look.showRowMetadata}
                    actions={look.rowActions}
                  />
                ))
              : null}
          </section>
        );
      })}
      {hasMore ? <div ref={end} /> : null}
    </>
  );
}
