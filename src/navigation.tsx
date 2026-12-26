import {
  experimental_Icon as Icon,
  experimental_SidebarNavigationIcon as SidebarNavigationIcon,
  experimental_showErrorToast as showErrorToast,
  experimental_useSidebarNavigation as useSidebarNavigation,
  experimental_useSidebarNavigationSplit as useSidebarNavigationSplit,
  useBbNavigate,
  type ExperimentalSidebarNavigationItem as Item,
} from "@get-bb/plugin-sdk/app";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { createFolder } from "./folder-list";
import { useLook } from "./look";
import { useLayout } from "./navigation-state";
import { setThreadSearch } from "./palette";
import { closeOnBackdrop, closeSidebar, usePhone } from "./phone";
import { placeBeside } from "./popover";
import { ThreadLists } from "./thread-lists";

const NEW_THREAD = "__bb__/new-thread";
const SEARCH = "__bb__/search-threads";
/** Rows of this plugin, arranged together with bb's. */
const SETTINGS = "claude-look/settings";
const UPDATES = "claude-look/updates";

type Navigation = ReturnType<typeof useSidebarNavigation>;

/** A row of the sidebar, wherever it is drawn: in the list, under More, in the editor. */
interface Entry {
  id: string;
  label: string;
  icon: ReactNode;
  isVisible: boolean;
  /** Null while there is nothing to show, as with no update waiting. */
  draw: (onOpen?: () => void) => ReactNode;
}

function Row({
  icon,
  label,
  shortcut,
  badge,
  ...props
}: { icon: ReactNode; label: string; shortcut?: string; badge?: ReactNode } & ComponentProps<"button">) {
  return (
    <button type="button" className="cl-nav-row" {...props}>
      {icon}
      <span className="cl-nav-label">{label}</span>
      {shortcut ? <kbd>{shortcut}</kbd> : badge}
    </button>
  );
}

const iconOf = (item: Item) =>
  item.id === NEW_THREAD ? (
    <Icon name="Plus" className="cl-nav-icon" />
  ) : (
    <SidebarNavigationIcon icon={item.icon} className="cl-nav-icon" />
  );

function ItemRow({ item, navigation, onOpen }: { item: Item; navigation: Navigation; onOpen?: () => void }) {
  const { activeItemId, isShortcutModifierHeld, actions } = navigation;
  const { splitProps } = useSidebarNavigationSplit(
    item.id,
    onOpen ? { activation: "distance", onDragStart: onOpen } : undefined,
  );
  return (
    <Row
      icon={iconOf(item)}
      label={item.label}
      shortcut={isShortcutModifierHeld ? item.shortcut?.label : undefined}
      badge={item.badge ? <span className="cl-nav-dot" /> : null}
      aria-label={item.badge ? `${item.label}, ${item.badge.label}` : undefined}
      aria-current={item.id === activeItemId ? "page" : undefined}
      disabled={item.isDisabled || item.isLoading}
      {...splitProps}
      onClick={(event: MouseEvent) => {
        actions.activate(item.id, { target: event.metaKey || event.ctrlKey ? "split" : "current" });
        onOpen?.();
      }}
    />
  );
}

const UPDATE = '[data-testid="sidebar-update-button"]';

/**
 * A waiting update, read from the footer where bb announces it. app.css hides
 * that footer; it stays in the page as the source.
 */
function useUpdate(): { label: string; isBusy: boolean } | null {
  const [update, setUpdate] = useState<{ label: string; isBusy: boolean } | null>(null);
  useLayoutEffect(() => {
    const footer = document.querySelector(`${BODY} > [data-sidebar="footer"]`);
    if (!footer) return;
    const read = () => {
      const button = footer.querySelector<HTMLElement>(UPDATE);
      const label = button?.ariaLabel || "Update available";
      const isBusy = !!button && "updating" in button.dataset;
      setUpdate((now) => (!button ? null : now?.label === label && now.isBusy === isBusy ? now : { label, isBusy }));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(footer, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label", "data-updating"] });
    return () => observer.disconnect();
  }, []);
  return update;
}

function useEntries(navigation: Navigation) {
  const navigate = useBbNavigate();
  const update = useUpdate();
  const isPhone = usePhone();
  const [layout, save] = useLayout();
  const saveLayout = (next: typeof layout) =>
    void save(next).catch((error: unknown) => showErrorToast({ error, fallbackMessage: "Couldn’t save the sidebar" }));

  const gear = <Icon name="Settings" className="cl-nav-icon" />;
  const arrow = <Icon name="Download" className="cl-nav-icon" />;
  const toSettings = (section: "general" | "updates") => {
    navigate.experimental_toSettings({ section });
    if (isPhone) closeSidebar();
  };
  const own: Entry[] = [
    {
      id: SETTINGS,
      label: "Settings",
      icon: gear,
      isVisible: !layout.hidden.includes(SETTINGS),
      draw(onOpen) {
        const open = () => {
          toSettings("general");
          onOpen?.();
        };
        return <Row key={SETTINGS} icon={gear} label="Settings" shortcut={navigation.isShortcutModifierHeld ? "⌘," : undefined} onClick={open} />;
      },
    },
    {
      id: UPDATES,
      label: "Available updates",
      icon: arrow,
      isVisible: !layout.hidden.includes(UPDATES),
      draw(onOpen) {
        if (!update) return null;
        const open = () => {
          toSettings("updates");
          onOpen?.();
        };
        // Hidden, it is only a line under More, without the dot.
        const badge = onOpen ? null : <span className="cl-nav-dot" data-busy={update.isBusy || undefined} />;
        return <Row key={UPDATES} icon={arrow} label={update.label} badge={badge} onClick={open} />;
      },
    },
  ];
  const toEntry = (item: Item): Entry => ({
    id: item.id,
    label: item.label,
    icon: iconOf(item),
    isVisible: item.isVisible,
    draw: (onOpen) => <ItemRow key={item.id} item={item} navigation={navigation} onOpen={onOpen} />,
  });

  const items = navigation.items.filter((item) => item.id !== NEW_THREAD);
  const placeOf = (id: string) => {
    const place = layout.order.indexOf(id);
    return place < 0 ? layout.order.length : place;
  };
  // Until the user arranges them: this plugin's rows, then search, then the rest.
  const entries = [
    ...own,
    ...items.filter((item) => item.id === SEARCH).map(toEntry),
    ...items.filter((item) => item.id !== SEARCH).map(toEntry),
  ].sort((one, other) => placeOf(one.id) - placeOf(other.id));

  return {
    first: navigation.items.filter((item) => item.id === NEW_THREAD),
    entries,
    setOrder(order: string[]) {
      saveLayout({ ...layout, order });
      navigation.actions.setOrder([NEW_THREAD, ...order.filter((id) => id !== SETTINGS && id !== UPDATES)]);
    },
    setVisible(id: string, isVisible: boolean) {
      if (id !== SETTINGS && id !== UPDATES) return navigation.actions.setVisible(id, isVisible);
      saveLayout({ ...layout, hidden: isVisible ? layout.hidden.filter((other) => other !== id) : [...layout.hidden, id] });
    },
  };
}

type Arrangement = ReturnType<typeof useEntries>;

function moved(ids: readonly string[], from: number, to: number) {
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Every row with a switch, and a grip to drag it by. The arrow keys move it too. */
function Editor({ entries, setOrder, setVisible, onDone }: Arrangement & { onDone: () => void }) {
  const [drag, setDrag] = useState<{ from: number; to: number; offset: number; step: number } | null>(null);
  const ids = entries.map((entry) => entry.id);
  const last = entries.length - 1;

  const start = (event: ReactPointerEvent<HTMLElement>, from: number) => {
    const row = event.currentTarget.parentElement;
    if (!row || event.button !== 0) return;
    event.preventDefault();
    const { height } = row.getBoundingClientRect();
    const startY = event.clientY;
    const scope = new AbortController();
    let to = from;
    const stop = () => {
      scope.abort();
      setDrag(null);
    };
    // On the window: the pointer outruns the grip, and the row may be redrawn.
    addEventListener(
      "pointermove",
      ({ clientY }) => {
        const offset = clientY - startY;
        to = Math.min(last, Math.max(0, from + Math.round(offset / height)));
        setDrag({ from, to, offset: (offset / height) * row.offsetHeight, step: row.offsetHeight });
      },
      { signal: scope.signal },
    );
    addEventListener(
      "pointerup",
      () => {
        stop();
        if (to !== from) setOrder(moved(ids, from, to));
      },
      { signal: scope.signal },
    );
    addEventListener("pointercancel", stop, { signal: scope.signal });
  };
  const shiftOf = (index: number) => {
    if (!drag) return undefined;
    const { from, to, offset, step } = drag;
    if (index === from) return offset;
    if (index > from && index <= to) return -step;
    if (index < from && index >= to) return step;
    return 0;
  };
  const onKeyDown = (event: KeyboardEvent, from: number) => {
    const to = from + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0);
    if (to === from || to < 0 || to > last) return;
    event.preventDefault();
    setOrder(moved(ids, from, to));
  };

  return (
    <>
      <div className="cl-edit" data-dragging={drag ? "" : undefined}>
        {entries.map((entry, index) => (
          <div key={entry.id} data-held={drag?.from === index || undefined} style={{ translate: `0 ${shiftOf(index) ?? 0}px` }}>
            <button
              type="button"
              className="cl-grip"
              aria-label={`Move ${entry.label}`}
              onPointerDown={(event) => start(event, index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            />
            <button
              type="button"
              className="cl-item cl-toggle"
              role="switch"
              aria-checked={entry.isVisible}
              onClick={() => setVisible(entry.id, !entry.isVisible)}
            >
              {entry.icon}
              <span className="cl-item-label">{entry.label}</span>
              <i />
            </button>
          </div>
        ))}
      </div>
      <hr />
      <Row icon={<Icon name="Check" className="cl-nav-icon" />} label="Done" onClick={onDone} />
    </>
  );
}

/** What bb keeps below the list, by its place there. */
const FOOTER = { "builtin:mobile": "Smartphone", "builtin:report-bug": "Bug" } as const;

/**
 * bb's own buttons from the footer, as rows. app.css hides them there, but they
 * stay on the page, and a row presses its button. One hidden in bb is not there.
 */
const footerRows = (close: () => void) =>
  Object.entries(FOOTER).flatMap(([id, icon]) => {
    const button = document.querySelector<HTMLElement>(`${BODY} > [data-sidebar="footer"] [data-footer-item="${id}"] :is(a, button)`);
    if (!button) return [];
    const press = () => {
      close();
      button.click();
    };
    return <Row key={id} icon={<Icon name={icon} className="cl-nav-icon" />} label={button.ariaLabel ?? button.innerText} onClick={press} />;
  });

/** The hidden rows, what bb has in its footer, and the editor that decides which rows are hidden. */
function More(arrangement: Arrangement) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [isEditing, setEditing] = useState(false);
  const close = () => menu.current?.hidePopover();

  // Beside its row, moved up as far as the window needs.
  useLayoutEffect(() => {
    if (isOpen) placeBeside(menu.current, button.current);
  }, [isOpen, isEditing]);

  const hidden = !isOpen ? [] : [...arrangement.entries.filter((entry) => !entry.isVisible).map((entry) => entry.draw(close)), ...footerRows(close)];
  return (
    <>
      <button ref={button} type="button" className="cl-nav-row" popoverTarget={id} aria-haspopup="true" aria-expanded={isOpen}>
        <Icon name="MoreHorizontal" className="cl-nav-icon" />
        <span className="cl-nav-label">More</span>
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="cl-pop cl-nav-more"
        onClick={closeOnBackdrop}
        onToggle={(event) => {
          setOpen(event.newState === "open");
          if (event.newState === "closed") setEditing(false);
        }}
      >
        {!isOpen ? null : isEditing ? (
          <Editor {...arrangement} onDone={close} />
        ) : (
          <>
            {hidden}
            {hidden.some(Boolean) ? <hr /> : null}
            <Row
              icon={<Icon name="FolderPlus" className="cl-nav-icon" />}
              label="New folder"
              onClick={() => {
                close();
                createFolder();
              }}
            />
            <Row icon={<Icon name="SlidersHorizontal" className="cl-nav-icon" />} label="Customize" onClick={() => setEditing(true)} />
          </>
        )}
      </div>
    </>
  );
}

const LIST_MOUNTED = "cl-list-mounted";
const BODY = '[data-testid="app-sidebar-body"]';
const LIST = `${BODY} > [data-sidebar="content"]`;
/** Marks bb's sidebar while the rows are in it. app.css hides its footer by that. */
const WITH_ROWS = "data-cl-rows";

/**
 * A place for the rows at the top of the thread list's scroll area, so they
 * scroll away with the threads as they do in Claude. bb draws navigation above
 * that area, which would keep it pinned. app.css announces a new scroll area
 * with a 1ms animation. Until there is one, the rows stay where bb put them.
 */
function useListTop() {
  const [hosts, setHosts] = useState<{ rows: HTMLElement; filters: HTMLElement; results: HTMLElement } | null>(null);

  useLayoutEffect(() => {
    const rows = document.createElement("div");
    const filters = document.createElement("div");
    const results = document.createElement("div");
    rows.className = "cl-nav-top";
    filters.className = "cl-filters";
    results.className = "cl-results";
    let list: HTMLElement | null = null;
    let body: HTMLElement | null = null;

    const settle = () => {
      const found = document.querySelector<HTMLElement>(LIST);
      if (found === list && rows.isConnected) return;
      list = found;
      list?.prepend(rows, filters, results);
      body?.removeAttribute(WITH_ROWS);
      body = list?.parentElement ?? null;
      body?.setAttribute(WITH_ROWS, "");
      setHosts(list ? { rows, filters, results } : null);
    };
    const onAnimation = (event: AnimationEvent) => {
      if (event.animationName === LIST_MOUNTED) settle();
    };

    settle();
    document.addEventListener("animationstart", onAnimation, true);
    return () => {
      document.removeEventListener("animationstart", onAnimation, true);
      body?.removeAttribute(WITH_ROWS);
      rows.remove();
      filters.remove();
      results.remove();
    };
  }, []);

  return hosts;
}

export function NavigationRows() {
  useLook();
  const navigation = useSidebarNavigation();
  const arrangement = useEntries(navigation);
  const hosts = useListTop();

  const { activate } = navigation.actions;
  useEffect(() => {
    setThreadSearch(() => activate(SEARCH, { target: "current" }));
    return () => setThreadSearch(null);
  }, [activate]);

  const list = (
    <div className="cl-nav">
      {arrangement.first.map((item) => (
        <ItemRow key={item.id} item={item} navigation={navigation} />
      ))}
      {arrangement.entries.filter((entry) => entry.isVisible).map((entry) => entry.draw())}
      <More {...arrangement} />
    </div>
  );
  return hosts ? (
    <>
      {createPortal(list, hosts.rows)}
      <ThreadLists {...hosts} />
    </>
  ) : (
    list
  );
}
