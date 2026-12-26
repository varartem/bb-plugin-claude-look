import { useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { nearestOf } from "./nearest";
import { usePhone } from "./phone";
import { duration, excerpt, named, toldOf, workOf, type Notice, type Outcome, type Row, type Told, type Work } from "./told-model";

/**
 * When a child finishes while its parent rests, bb wakes the parent with a
 * message of its own, and draws it as two lines that say the same. Here the
 * names of the children stand before the "Worked for" that follows, and under
 * them, on demand, two lines of every report, which lead to the report itself.
 *
 * The theme announces the rows with a 1ms animation, so nothing here watches
 * the chat. Whatever is not understood stays as bb draws it.
 */
const SHOWN = "cl-told-shown";
const ROW = "[data-timeline-row-id]";
const HEAD = ".group\\/timeline-row";
/** On a row that this has redrawn, for the theme. */
const DRAWN = "data-cl-told";
/** bb's words, which tell these messages from all others. */
const ONE = /^(.+) (finished|failed|was interrupted|needs attention)$/;
const SEVERAL = /^(\d+) threads updated$/;
const OUTCOMES: Record<string, Outcome> = { finished: "completed", failed: "failed", "was interrupted": "interrupted", "needs attention": "waiting" };
const STATE: Record<Outcome, string> = { completed: "", failed: " failed", interrupted: " interrupted", waiting: " needs help" };

interface Place {
  /** The id of bb's row: `<thread>:user-seed:<number of the message>`. */
  id: string;
  threadId: string;
  row: HTMLElement;
  host: HTMLElement;
  /** What is known without asking. */
  first: { told: Told[]; count: number };
  /** bb's "Worked for" right below, once there is one. */
  work: HTMLElement | null;
}

let places: readonly Place[] = [];
const listeners = new Set<() => void>();
const readers = new Map<Element, string>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function change(next: readonly Place[]) {
  places = next.filter(({ row }) => row.isConnected);
  for (const listener of listeners) listener();
}

const idOf = (row: Element) => row.getAttribute("data-timeline-row-id") ?? "";
const isWork = (row: Element | null) => row !== null && /:turn(?::\d+)?$/.test(idOf(row));
/** The unread rule may lie between them. */
function beside(row: Element, step: "nextElementSibling" | "previousElementSibling") {
  let other = row[step];
  while (other && !other.matches(ROW)) other = other[step];
  return other;
}

function firstOf(head: HTMLElement): Place["first"] | null {
  const title = head.querySelector<HTMLElement>("[title]")?.title.trim() ?? "";
  const one = ONE.exec(title);
  const threadId = /\/threads\/([^/?#]+)/.exec(head.querySelector("a[href]")?.getAttribute("href") ?? "")?.[1];
  if (one && threadId) return { told: [{ threadId, name: one[1], outcome: OUTCOMES[one[2]], text: null }], count: 1 };
  const several = SEVERAL.exec(title);
  return several ? { told: [], count: Number(several[1]) } : null;
}

function onRow(head: HTMLElement) {
  const row = head.closest<HTMLElement>(ROW);
  if (!row) return;
  if (isWork(row)) {
    const above = beside(row, "previousElementSibling");
    if (places.some((place) => place.row === above)) change(places.map((place) => (place.row === above ? { ...place, work: row } : place)));
    return;
  }
  const id = idOf(row);
  const threadId = /^(.+):user-seed:\d+$/.exec(id)?.[1];
  const first = threadId ? firstOf(head) : null;
  if (!threadId || !first || places.some((place) => place.row === row)) return;
  const host = document.createElement("div");
  row.append(host);
  const below = beside(row, "nextElementSibling");
  change([...places, { id, threadId, row, host, first, work: isWork(below) ? (below as HTMLElement) : null }]);
}

export function watchTold(signal: AbortSignal): () => void {
  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === SHOWN) onRow(event.target as HTMLElement);
    },
    { capture: true, signal },
  );
  // Rows that were there before the plugin have had their animation.
  for (const head of document.querySelectorAll<HTMLElement>(`${ROW} ${HEAD}`)) if (getComputedStyle(head).animationName === SHOWN) onRow(head);
  return () => {
    for (const { host } of places) host.remove();
    change([]);
  };
}

/**
 * Nothing to see: it stands in the header of a thread, and from there draws
 * into the rows below.
 */
export function ToldThreads({ threadId }: { threadId: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const [reader, setReader] = useState<Element | null>(null);
  const all = useSyncExternalStore(subscribe, () => places);
  useLayoutEffect(() => {
    const element = mark.current;
    if (!element) return;
    readers.set(element, threadId);
    setReader(element);
    return () => {
      readers.delete(element);
    };
  }, [threadId]);
  // The same thread may be open twice, side by side.
  const own = reader ? all.filter((place) => place.threadId === threadId && nearestOf(place.row, readers)?.[0] === reader) : [];
  return (
    <>
      <span ref={mark} hidden />
      {own.map((place) => createPortal(<ToldRow place={place} />, place.host, place.id))}
    </>
  );
}

type Sdk = ReturnType<typeof useSdk>;
/** "gone": the thread was deleted. */
type Found = Work | "gone";
const notices = new Map<string, Promise<{ told: Told[]; at: number }>>();
const known = new Map<string, Told[]>();
const works = new Map<string, Promise<Found>>();
const found = new Map<string, Found>();
/** Rows come and go while one scrolls; what was opened stays so. */
const opened = new Map<string, boolean>();

const PAGE = 3;
const PAGES = 6;

function readNotice(sdk: Sdk, { id, threadId }: Place) {
  let notice = notices.get(id);
  if (!notice) {
    notice = sdk.threads.message({ threadId, seq: Number(id.slice(id.lastIndexOf(":") + 1)) }).then(({ message }) => {
      const told = toldOf(message as Notice);
      known.set(id, told);
      return { told, at: message.createdAt };
    });
    // To be asked again when it comes back into view.
    notice.catch(() => notices.delete(id));
    notices.set(id, notice);
  }
  return notice;
}

/** From the newest page back, for the child may have gone on after bb told of it. */
async function findWork(sdk: Sdk, told: Told, at: number): Promise<Found> {
  let rows: Row[] = [];
  let cursor: { anchorSeq: number; anchorId: string } | null = null;
  for (let page = 0; page < PAGES; page += 1) {
    const more: { beforeAnchorSeq?: number; beforeAnchorId?: string } = cursor ? { beforeAnchorSeq: cursor.anchorSeq, beforeAnchorId: cursor.anchorId } : {};
    const result = await sdk.threads.timeline({ threadId: told.threadId, segmentLimit: PAGE, includeNestedRows: false, ...more });
    rows = [...(result.rows as Row[]), ...rows];
    const work = workOf(rows, at, told);
    if (work) return work;
    cursor = result.timelinePage.olderCursor;
    if (!cursor) break;
  }
  return { text: "", messageSeq: null, ms: null };
}

const keyOf = (place: Place, told: Told) => `${place.id} ${told.threadId}`;

function readWork(sdk: Sdk, place: Place, told: Told) {
  const key = keyOf(place, told);
  let work = works.get(key);
  if (!work) {
    work = readNotice(sdk, place)
      .then(({ told: all, at }) => findWork(sdk, all.find(({ threadId }) => threadId === told.threadId) ?? told, at))
      .catch((error: { status?: number }) => {
        if (error?.status === 404) return "gone" as const;
        works.delete(key);
        throw error;
      });
    works.set(key, work);
    work.then((result) => found.set(key, result), () => {});
  }
  return work;
}

function useTold(place: Place): readonly Told[] {
  const sdk = useSdk();
  const [told, setTold] = useState(() => known.get(place.id));
  useEffect(() => {
    let isHere = true;
    readNotice(sdk, place).then(({ told }) => isHere && setTold(told), () => {});
    return () => {
      isHere = false;
    };
  }, [sdk, place.id]);
  return told?.length ? told : place.first.told;
}

function useWork(place: Place, told: Told): Found | undefined {
  const sdk = useSdk();
  const [work, setWork] = useState(() => found.get(keyOf(place, told)));
  useEffect(() => {
    let isHere = true;
    readWork(sdk, place, told).then((result) => isHere && setWork(result), () => {});
    return () => {
      isHere = false;
    };
  }, [sdk, place.id, told.threadId]);
  return work;
}

/** bb's own row says how long the parent worked, and opens its steps. */
function useWorked(work: HTMLElement | null): { text: string; isOpen: boolean } | null {
  const read = () => {
    const button = work?.querySelector(`${HEAD} > button`);
    return button ? `${button.ariaExpanded === "true" ? "+" : "-"}${button.textContent?.trim()}` : "";
  };
  const watch = useCallback(
    (listener: () => void) => {
      const head = work?.querySelector(HEAD);
      if (!head) return () => {};
      const observer = new MutationObserver(listener);
      observer.observe(head, { attributes: true, attributeFilter: ["aria-expanded"], childList: true, characterData: true, subtree: true });
      return () => observer.disconnect();
    },
    [work],
  );
  const state = useSyncExternalStore(watch, read);
  return state.length > 1 ? { text: state.slice(1), isOpen: state[0] === "+" } : null;
}

const Chevron = () => <i className="cl-told-chevron" aria-hidden="true" />;

function ToldRow({ place }: { place: Place }) {
  const { row, work, id, first } = place;
  const sdk = useSdk();
  const told = useTold(place);
  const worked = useWorked(work);
  const most = usePhone() ? 1 : 3;
  const isOne = first.count === 1;
  const hasFailed = told.some(({ outcome }) => outcome === "failed");
  // Why the only one failed is told at once. Of several, those that failed are listed until all are.
  const [choice, setChoice] = useState(() => opened.get(id));
  const isOpen = choice ?? (isOne && hasFailed);
  const listed = isOpen ? told : isOne ? [] : told.filter(({ outcome }) => outcome === "failed");

  useLayoutEffect(() => {
    row.setAttribute(DRAWN, "");
    return () => row.removeAttribute(DRAWN);
  }, [row]);
  useLayoutEffect(() => {
    work?.setAttribute(DRAWN, "work");
    return () => work?.removeAttribute(DRAWN);
  }, [work]);

  const { shown, more } = named(told, most);
  const toggle = () => {
    opened.set(id, !isOpen);
    setChoice(!isOpen);
  };
  const prepare = () => told.forEach((one) => void readWork(sdk, place, one).catch(() => {}));
  return (
    <div className="cl-told">
      <div className="cl-told-line">
        <button type="button" aria-expanded={isOpen} onClick={toggle} onPointerEnter={prepare} onFocus={prepare}>
          <span>
            {told.length === 0
              ? `${first.count} threads`
              : shown.map((one, index) => (
                  <span key={one.threadId}>
                    {index > 0 ? ", " : null}
                    <span data-outcome={one.outcome}>
                      {one.name}
                      {STATE[one.outcome]}
                    </span>
                  </span>
                ))}
            {more > 0 ? ` and ${more} more` : null}
          </span>
          <Chevron />
        </button>
        {worked ? (
          <span>
            <span aria-hidden="true"> · </span>
            <button type="button" aria-expanded={worked.isOpen} onClick={() => work?.querySelector<HTMLElement>(`${HEAD} > button`)?.click()}>
              {worked.text}
              <Chevron />
            </button>
          </span>
        ) : null}
      </div>
      {listed.length > 0 ? (
        <div className="cl-told-list" data-one={isOne || undefined}>
          {listed.map((one) => (
            <Report key={one.threadId} place={place} told={one} hasName={!isOne} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Report({ place, told, hasName }: { place: Place; told: Told; hasName: boolean }) {
  const navigate = useBbNavigate();
  const work = useWork(place, told);
  const isGone = work === "gone";
  const { messageSeq = null, ms = null, text = "" } = work && !isGone ? work : {};
  const words = excerpt(told.text ?? text) || (isGone ? "This thread was deleted." : work ? "It ended without an answer." : " ");
  const open = (event: MouseEvent) =>
    navigate.toThread(told.threadId, { ...(messageSeq === null ? {} : { messageSeq }), ...(event.metaKey || event.ctrlKey ? { split: true } : {}) });
  return (
    <button type="button" disabled={isGone} onClick={open} aria-busy={!work || undefined}>
      {hasName ? <strong data-outcome={told.outcome}>{told.name}</strong> : null}
      <span>{words}</span>
      {ms === null ? null : <time>{duration(ms)}</time>}
    </button>
  );
}
