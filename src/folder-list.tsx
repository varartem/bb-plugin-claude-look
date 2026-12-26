import {
  experimental_Icon as Icon,
  experimental_resolveThreadStatus as resolveThreadStatus,
  experimental_showErrorToast as showErrorToast,
  experimental_ThreadStatusGlyph as StatusGlyph,
  useBbContext,
  useSdk,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { startDrag } from "./folder-drag";
import { add, arrange, canHaveFolders, dissolve, flatten, folderKey, isSection, keyOf, move, nextOf, step, toFolders, type Item, type Placed } from "./folders-model";
import { useClosed, useFolders } from "./folders-state";
import { groupsIn, HEAD, mark, useGroups, type Groups } from "./groups";
import { closeOnBackdrop, usePhone } from "./phone";
import { placeBeside } from "./popover";

const TITLE = '[data-sidebar="group-label"]';
const MARKS = ["data-cl-in", "data-cl-last", "data-cl-shut", "data-cl-over"];
const NEW_NAME = "New folder";

/** Lets the "New folder" row under More reach the list, wherever that is drawn. */
let create: (() => void) | null = null;
export const createFolder = () => create?.();

interface Section {
  id: string;
  name: string;
}
interface ListProps {
  threads: readonly Thread[];
  sections: readonly Section[];
  /** The group of every thread. See thread-groups.ts. */
  owners: ReadonlyMap<string, string>;
  isReady: boolean;
  /** Where the menus are drawn. A head may be moved while its menu is open, and that would close it. */
  menus: HTMLElement;
}

function useMarks(groups: Groups | null, items: Item[] | null, closed: ReadonlySet<string>) {
  const hosts = useRef(new Map<string, HTMLElement>());
  const hostOf = (id: string) => {
    let host = hosts.current.get(id);
    if (!host) {
      host = document.createElement("div");
      host.className = HEAD;
      hosts.current.set(id, host);
    }
    return host;
  };

  // After every change, before it is painted. What is right already is left alone.
  useLayoutEffect(() => {
    if (!groups) return;
    const { parent, all } = groups;
    mark(parent, "data-cl-groups", items ? "" : null);
    const elements = new Map(all.map(({ id, element }) => [id, element]));
    const order: HTMLElement[] = [];
    const show = (element: HTMLElement, folder: string | null, isLast = false, isShut = false) => {
      mark(element, "data-cl-in", folder);
      mark(element, "data-cl-last", isLast ? "" : null);
      mark(element, "data-cl-shut", isShut ? "" : null);
      order.push(element);
    };
    for (const item of items ?? all.map(({ id }) => id)) {
      if (typeof item === "string") show(elements.get(item)!, null);
      else {
        const { folder, groups } = item;
        const isShut = closed.has(folder.id);
        show(hostOf(folder.id), folder.id, isShut || groups.length === 0);
        for (const group of groups) show(elements.get(group)!, folder.id, group === groups.at(-1), isShut);
      }
    }
    for (const [id, host] of hosts.current) {
      if (order.includes(host)) continue;
      host.remove();
      hosts.current.delete(id);
    }
    // A head goes before what follows it. bb's own elements stay where bb put them.
    for (const [index, element] of order.entries()) {
      if (element.className !== HEAD) continue;
      const next = order[index + 1] ?? null;
      if (element.parentElement !== parent || element.nextElementSibling !== next) parent.insertBefore(element, next);
    }
    const isInOrder = [...parent.children].filter((child) => order.includes(child as HTMLElement)).every((child, index) => child === order[index]);
    // Until bb has the new order as well, or if someone broke up a folder there.
    for (const [index, element] of order.entries()) {
      const place = isInOrder ? "" : `${index}`;
      if (element.style.order !== place) element.style.order = place;
    }
  });

  const last = useRef(groups);
  last.current = groups;
  useLayoutEffect(
    () => () => {
      for (const host of hosts.current.values()) host.remove();
      if (!last.current) return;
      last.current.parent.removeAttribute("data-cl-groups");
      for (const { element } of last.current.all) {
        element.style.order = "";
        for (const name of MARKS) element.removeAttribute(name);
      }
    },
    [],
  );
  return hostOf;
}

/** The ground under a folder while the mouse is over any part of it. */
function lightUp(parent: HTMLElement, folder: string | null) {
  for (const child of parent.children) mark(child, "data-cl-over", folder !== null && child.getAttribute("data-cl-in") === folder ? "" : null);
}

/** Folders of sections in bb's own thread list: their heads, their menus, and dragging. */
export function FolderList({ threads, sections, owners, isReady, menus }: ListProps) {
  const [state, save] = useFolders();
  const [closed, setOpen] = useClosed();
  const [renaming, setRenaming] = useState<string | null>(null);
  /** The order just asked for, until bb draws it. */
  const [asked, setAsked] = useState<string[] | null>(null);
  const groups = useGroups();
  const { threadId } = useBbContext();

  const drawn = groups?.all.map(({ id }) => id) ?? [];
  const isAsked = asked !== null && asked.length === drawn.length && asked.every((id) => drawn.includes(id)) && asked.join() !== drawn.join();
  const items = canHaveFolders(drawn) && state.folders.length > 0 ? arrange(isAsked ? asked : drawn, state) : null;
  const hostOf = useMarks(groups, items, closed);
  const current = items ?? drawn;

  const change = (next: Item[]) => {
    const shown = flatten(next);
    setAsked(shown);
    save(toFolders(next), shown).catch((error: unknown) => {
      setAsked(null);
      showErrorToast({ error, fallbackMessage: "Couldn’t save the folders" });
    });
  };
  const addFolder = (after?: string) => {
    const id = crypto.randomUUID();
    change(add(current, { id, name: NEW_NAME, sections: [] }, after));
    setRenaming(id);
  };

  const latest = useRef({ current, change, closed, addFolder });
  latest.current = { current, change, closed, addFolder };
  const canAdd = canHaveFolders(drawn);
  useEffect(() => {
    if (!canAdd) return;
    create = () => latest.current.addFolder();
    return () => {
      create = null;
    };
  }, [canAdd]);

  // The thread one opens is never left out of sight.
  const opened = owners.get(threadId ?? "") ?? "";
  const openedIn = state.folders.find((folder) => folder.sections.includes(opened))?.id;
  useEffect(() => {
    if (openedIn) setOpen(openedIn, true);
  }, [threadId, openedIn, setOpen]);

  // A section made from the menu of one in a folder belongs there too. bb puts it right below that one.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!known.current) {
      if (isReady) known.current = new Set(sections.map(({ id }) => `section:${id}`));
      return;
    }
    for (const [index, id] of drawn.entries()) {
      if (!isSection(id) || known.current.has(id)) continue;
      known.current.add(id);
      const above = drawn[index - 1];
      const owner = items?.find((item): item is Placed => typeof item !== "string" && item.groups.includes(above));
      if (!owner || state.folders.some((folder) => folder.sections.includes(id))) continue;
      change(move(current, id, { folder: owner.folder.id, before: owner.groups[owner.groups.indexOf(above) + 1] ?? null }));
    }
  });

  const parent = groups?.parent;
  useEffect(() => {
    if (!parent) return;
    const scope = new AbortController();
    const { signal } = scope;
    const partOf = (target: EventTarget | null) => (target instanceof Element ? [...parent.children].find((child) => child.contains(target)) : undefined);

    parent.addEventListener("pointerover", ({ target, pointerType }) => {
      if (pointerType === "mouse" && !("clDragging" in parent.dataset)) lightUp(parent, partOf(target)?.getAttribute("data-cl-in") ?? null);
    }, { signal });
    parent.addEventListener("pointerleave", () => {
      if (!("clDragging" in parent.dataset)) lightUp(parent, null);
    }, { signal });

    // The whole title opens and closes a section, not only the chevron. bb takes a second click for renaming.
    parent.addEventListener("click", ({ target }) => {
      if (!(target instanceof Element) || target.closest("button, input, a")) return;
      target.closest(TITLE)?.querySelector<HTMLElement>("button[aria-expanded]:not([aria-haspopup])")?.click();
    }, { signal });

    parent.addEventListener("pointerdown", (event) => {
      const { target, button, isPrimary, pointerType } = event;
      if (button !== 0 || !isPrimary || pointerType === "touch" || !(target instanceof Element)) return;
      const title = target.closest<HTMLElement>(`${TITLE}, .cl-folder-name`);
      const part = title && partOf(title);
      if (!title || !part || target.closest("input") || (title.matches(TITLE) && target.closest("button"))) return;
      const { current, closed, change } = latest.current;
      const folder = title.matches(TITLE) ? null : part.getAttribute("data-cl-in");
      const elements = new Map(groupsIn(parent).map(({ id, element }) => [id, element]));
      for (const head of parent.querySelectorAll<HTMLElement>(`.${HEAD}`)) elements.set(folderKey(head.getAttribute("data-cl-in") ?? ""), head);
      const key = folder ? folderKey(folder) : [...elements].find(([, element]) => element === part)?.[0];
      if (!key || !parent.hasAttribute("data-cl-groups")) return;
      // The mark by which bb's library for dragging knows that a press is taken. It starts with mousedown.
      parent.addEventListener("mousedown", (press) => void ((press as { dndKit?: object }).dndKit = { capturedBy: "claude-look" }), { capture: true, once: true, signal });
      startDrag({
        event,
        key,
        name: title.querySelector("span[title], .cl-folder-title")?.textContent ?? "",
        items: current,
        parent,
        elementOf: (key) => elements.get(key),
        isOpen: (id) => !closed.has(id),
        onOver: (id) => lightUp(parent, id),
        onDrop: (target) => change(move(latest.current.current, key, target)),
      });
    }, { capture: true, signal });
    return () => scope.abort();
  }, [parent]);

  if (!items) return null;
  return items.map((item, index) => {
    if (typeof item === "string") return null;
    const { folder } = item;
    const key = folderKey(folder.id);
    return createPortal(
      <Head
        item={item}
        isOpen={!closed.has(folder.id)}
        threads={closed.has(folder.id) ? threads.filter((thread) => !thread.isPinned && folder.sections.includes(owners.get(thread.id) ?? "")) : []}
        sections={sections}
        menus={menus}
        isRenaming={renaming === folder.id}
        onToggle={() => setOpen(folder.id, closed.has(folder.id))}
        onRename={(name) => {
          setRenaming(null);
          if (name && name !== folder.name) change(items.map((other) => (other === item ? { ...item, folder: { ...folder, name } } : other)));
        }}
        actions={{
          rename: () => setRenaming(folder.id),
          addFolder: () => addFolder(key),
          addSection: (id) => change(move(items, `section:${id}`, { folder: folder.id, before: null })),
          setSection: (id, isIn) => change(move(items, id, isIn ? { folder: folder.id, before: null } : { folder: null, before: nextOf(items, key) })),
          up: index > 0 ? () => change(step(items, key, -1)) : null,
          down: index < items.length - 1 ? () => change(step(items, key, 1)) : null,
          remove: () => change(dissolve(items, folder.id)),
        }}
      />,
      hostOf(folder.id),
      folder.id,
    );
  });
}

interface Actions {
  rename: () => void;
  addFolder: () => void;
  addSection: (id: string) => void;
  setSection: (id: string, isIn: boolean) => void;
  up: (() => void) | null;
  down: (() => void) | null;
  remove: () => void;
}
interface HeadProps {
  item: Placed;
  isOpen: boolean;
  /** What a closed folder keeps out of sight. */
  threads: readonly Thread[];
  sections: readonly Section[];
  menus: HTMLElement;
  isRenaming: boolean;
  onToggle: () => void;
  onRename: (name: string | null) => void;
  actions: Actions;
}

function Head({ item: { folder, groups }, isOpen, threads, sections, menus, isRenaming, onToggle, onRename, actions }: HeadProps) {
  const isPhone = usePhone();
  const head = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<Page | null>(null);
  const status = resolveThreadStatus({ thread: null, hiddenThreads: threads, hasUnsubmittedDraft: false, rowStatus: null });
  return (
    <>
      <div ref={head} className="cl-folder-head" data-menu={page ? "" : undefined}>
        {isRenaming ? (
          <NameField label="Folder name" value={folder.name} onDone={onRename} />
        ) : (
          <button
            type="button"
            className="cl-folder-name"
            aria-expanded={isOpen}
            onClick={onToggle}
            onDoubleClick={actions.rename}
            onContextMenu={(event) => {
              event.preventDefault();
              menu.current?.showPopover();
            }}
          >
            <span className="cl-folder-title">{folder.name}</span>
            <Icon name="ChevronRight" />
            <span className="cl-folder-count">
              {status.indicator === "none" ? null : <StatusGlyph indicator={status.indicator} />}
              {groups.length}
            </span>
          </button>
        )}
        <Menu menu={menu} head={head} page={page} setPage={setPage} host={menus} folder={folder} sections={sections} actions={actions} />
      </div>
      {isOpen && groups.length === 0 ? <p>{isPhone ? "Choose its sections in the menu." : "Drag sections here, or choose them in the menu of the folder."}</p> : null}
    </>
  );
}

function NameField({ label, value, onDone, onLeave }: { label: string; value: string; onDone: (name: string | null) => void; onLeave?: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  const finish = (name: string | null) => {
    if (isDone.current) return;
    isDone.current = true;
    onDone(name);
  };
  // Not in a layout effect: the head of a new folder is not in the page yet by then.
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") finish(field.current?.value.trim() || null);
    if (event.key === "Escape") finish(null);
  };
  return (
    <input ref={field} className="cl-field" aria-label={label} defaultValue={value} maxLength={80} spellCheck={false} onKeyDown={onKeyDown} onBlur={() => (onLeave ? onLeave() : finish(field.current?.value.trim() || null))} />
  );
}

type Page = "menu" | "sections" | "new" | "remove";

interface MenuProps {
  menu: RefObject<HTMLDivElement | null>;
  head: RefObject<HTMLDivElement | null>;
  /** Null while it is closed. */
  page: Page | null;
  setPage: (page: Page | null) => void;
  host: HTMLElement;
  folder: Placed["folder"];
  sections: readonly Section[];
  actions: Actions;
}

function Menu({ menu, head, page, setPage, host, folder, sections, actions }: MenuProps) {
  const id = useId();
  const close = () => menu.current?.hidePopover();
  const run = (action: () => void) => () => {
    close();
    action();
  };
  useLayoutEffect(() => {
    if (page) placeBeside(menu.current, head.current);
  }, [page, menu, head]);

  const row = (icon: ComponentProps<typeof Icon>["name"], label: string, onClick: () => void) => (
    <button key={label} type="button" className="cl-nav-row" onClick={onClick}>
      <Icon name={icon} className="cl-nav-icon" />
      <span className="cl-nav-label">{label}</span>
    </button>
  );
  const pages: Record<Page, () => ReactNode> = {
    menu: () => (
      <>
        {row("Plus", "New section", () => setPage("new"))}
        {sections.length > 0 ? row("SlidersHorizontal", "Choose sections", () => setPage("sections")) : null}
        <hr />
        {row("Edit", "Rename", run(actions.rename))}
        {actions.up ? row("ArrowUp", "Move up", run(actions.up)) : null}
        {actions.down ? row("ArrowDown", "Move down", run(actions.down)) : null}
        {row("FolderPlus", "New folder", run(actions.addFolder))}
        <hr />
        {row("Trash2", "Delete folder", folder.sections.length > 0 ? () => setPage("remove") : run(actions.remove))}
      </>
    ),
    sections: () => (
      <>
        <div className="cl-edit">
          {sections.map(({ id, name }) => {
            const isIn = folder.sections.includes(`section:${id}`);
            return (
              <button key={id} type="button" className="cl-item cl-toggle" role="switch" aria-checked={isIn} onClick={() => actions.setSection(`section:${id}`, !isIn)}>
                <span className="cl-item-label">{name}</span>
                <i />
              </button>
            );
          })}
        </div>
        <hr />
        {row("Check", "Done", close)}
      </>
    ),
    new: () => <NewSection onDone={close} onMade={actions.addSection} />,
    remove: () => (
      <>
        <p>The sections of “{folder.name}” and their threads stay in the list.</p>
        {row("Trash2", "Delete folder", run(actions.remove))}
        {row("X", "Keep it", close)}
      </>
    ),
  };
  return (
    <>
      <button type="button" className="cl-folder-more" popoverTarget={id} aria-label={`${folder.name} folder actions`} aria-haspopup="true" aria-expanded={page !== null} data-state={page ? "open" : "closed"}>
        <Icon name="MoreHorizontal" />
      </button>
      {createPortal(
        <div
          ref={menu}
          id={id}
          popover="auto"
          className="cl-pop cl-nav-more"
          onClick={closeOnBackdrop}
          // Filled before it is painted: "toggle" comes a frame later.
          onBeforeToggle={(event) => event.newState === "open" && setPage("menu")}
          onToggle={(event) => event.newState === "closed" && setPage(null)}
        >
          {page ? pages[page]() : null}
        </div>,
        host,
      )}
    </>
  );
}


function NewSection({ onDone, onMade }: { onDone: () => void; onMade: (id: string) => void }) {
  const sdk = useSdk();
  const make = (name: string | null) => {
    onDone();
    if (!name) return;
    sdk.threadSections.create({ name }).then(
      ({ id }) => onMade(id),
      (error: unknown) => showErrorToast({ error, fallbackMessage: "Couldn’t create the section" }),
    );
  };
  return (
    <>
      <p>New section</p>
      <NameField label="Section name" value="" onDone={make} onLeave={onDone} />
    </>
  );
}
