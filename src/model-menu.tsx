import {
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_showErrorToast as showErrorToast,
  experimental_useThread as useThread,
  useComposer,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type ToggleEvent } from "react";
import { loadCatalog, useCatalog, type Catalog, type CatalogRequest, type Model, type Provider } from "./catalog";
import { ContextHint } from "./context-hint";
import { Limits } from "./limits";
import { useLook } from "./look";
import { closeOnBackdrop, keepFocus, usePhone } from "./phone";
import { useUltracodeEffort, type UltracodeEffort } from "./ultracode";

type Composer = ReturnType<typeof useComposer>;
type Selection = NonNullable<Composer["selection"]>;
type Level = NonNullable<Selection["reasoningLevel"]>;

const ULTRACODE = "ultracode";
/** The provider whose Ultracode runs at any effort. See ultracode-effort.ts. */
const CLAUDE = "claude-code";
/** Models in the first list. The others wait under More models. */
const LEADING = 4;

/** What each provider ran with last, for its tab while another one is chosen. */
const lastOf = new Map<string, Selection>();

const modelName = (model: Model) => model.displayName.replace(/^(GPT-[\d.]+)[- ]/, "$1 ");

function levelName(level: string, provider: Provider | undefined): string {
  const label = provider?.reasoningLevels?.find((option) => option.id === level)?.label ?? level;
  return label === "Extra High" ? "Extra" : label.charAt(0).toUpperCase() + label.slice(1);
}

/** Client rects are in screen pixels, styles are not when bb is zoomed. */
function place(
  popover: HTMLElement,
  where: (view: { width: number; height: number }, zoom: number) => Partial<Record<"left" | "right" | "bottom", number>>,
) {
  const zoom = popover.currentCSSZoom ?? 1;
  const at = where({ width: innerWidth, height: innerHeight }, zoom);
  for (const side of ["left", "right", "bottom"] as const) {
    const value = at[side];
    popover.style[side] = value === undefined ? "auto" : `${Math.max(8, value) / zoom}px`;
  }
}

function Item({
  label,
  badge,
  value,
  checked,
  opens,
  onPick,
  onHover,
}: {
  label: string;
  badge?: ReactNode;
  value?: ReactNode;
  checked?: boolean;
  /** Set on rows with a submenu: whether it is open. */
  opens?: boolean;
  onPick: (row: HTMLElement) => void;
  onHover?: (row: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className="cl-item"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      aria-haspopup={opens === undefined ? undefined : "menu"}
      aria-expanded={opens}
      onClick={(event) => onPick(event.currentTarget)}
      onPointerEnter={onHover && ((event) => onHover(event.currentTarget))}
    >
      <span className="cl-item-label">{label}</span>
      {badge}
      <span className="cl-item-value">{checked ? <Icon name="Check" /> : value}</span>
      {opens === undefined ? null : <Icon name="ChevronRight" />}
    </button>
  );
}

function Toggle({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="cl-item cl-toggle" role="menuitemcheckbox" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="cl-item-label">
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <i />
    </button>
  );
}

/** Up and down walk the rows, right and left enter and leave a submenu. */
function onArrows(event: KeyboardEvent<HTMLElement>) {
  const popover = (event.target as HTMLElement).closest<HTMLElement>("[popover]");
  if (!popover) return;
  const rows = [...popover.querySelectorAll<HTMLElement>("button")].filter((row) => row.closest("[popover]") === popover);
  const at = rows.indexOf(document.activeElement as HTMLElement);
  switch (event.key) {
    case "ArrowDown":
      // The first press lands on a model, past the provider tabs.
      rows[at < 0 ? rows.findIndex((row) => row.matches(".cl-item")) : (at + 1) % rows.length]?.focus();
      break;
    case "ArrowUp":
      rows[(at <= 0 ? rows.length : at) - 1]?.focus();
      break;
    case "ArrowRight": {
      if (rows[at]?.getAttribute("aria-haspopup") !== "menu") return;
      rows[at].click();
      popover.querySelector<HTMLElement>(":scope [popover]:popover-open button")?.focus();
      break;
    }
    case "ArrowLeft": {
      const parent = popover.parentElement?.closest<HTMLElement>("[popover]");
      if (!parent) return;
      popover.hidePopover();
      [...parent.querySelectorAll<HTMLElement>("[aria-haspopup]")]
        .find((row) => row.textContent?.startsWith(popover.ariaLabel ?? ""))
        ?.focus();
      break;
    }
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}

function Content({
  composer,
  selection,
  catalog,
  request,
  threadId,
  threadProviderId,
}: Chosen) {
  // On a phone everything is on one sheet, without submenus.
  const isSheet = usePhone();
  const sdk = useSdk();
  const main = useRef<HTMLDivElement>(null);
  const effort = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);
  const leaving = useRef<number>(undefined);
  const [sub, setSub] = useState<"effort" | "more" | null>(null);
  const trackSub = (name: "effort" | "more") => (event: ToggleEvent<HTMLElement>) =>
    setSub((now) => (event.newState === "open" ? name : now === name ? null : now));
  useEffect(() => () => clearTimeout(leaving.current), []);

  // A tab shows its provider's models with the effort and speed they would run
  // at. Any choice made on it moves the composer to that provider.
  const [tab, setTab] = useState(request.providerId);
  const isActive = tab === request.providerId;
  const [ultracodeEffort, saveUltracodeEffort] = useUltracodeEffort(tab === threadProviderId ? threadId : null);
  const shown = useCatalog({ ...request, providerId: tab }) ?? (isActive ? catalog : null);
  const all = shown ? [...shown.models, ...shown.selectedOnlyModels] : [];

  const provider = (shown ?? catalog).providers.find((item) => item.id === tab);
  // A choice shows at once. Over a slow line bb confirms it a moment later.
  const [pending, setPending] = useState<Selection | null>(null);
  const wanted: Selection = { ...(isActive ? selection : lastOf.get(tab)), ...pending };
  const model = all.find((item) => item.model === wanted?.model) ?? (isActive ? undefined : (all.find((item) => item.isDefault) ?? all[0]));
  const levels = model?.supportedReasoningEfforts.map((item) => item.reasoningEffort) ?? [];
  const tiers = (model?.supportedServiceTiers ?? provider?.serviceTiers ?? []).filter((tier) => tier.id !== "default");
  const level = wanted?.reasoningLevel && levels.includes(wanted.reasoningLevel) ? wanted.reasoningLevel : model?.defaultReasoningEffort;
  const isUltracode = level === ULTRACODE;
  const effortLevel = isUltracode ? ultracodeEffort : level;
  const tierId = wanted?.serviceTier ?? "default";

  const leading = all.slice(0, LEADING);
  if (model && !leading.includes(model)) leading.push(model);
  const others = all.filter((item) => !leading.includes(item));

  const apply = async (next: Selection) => {
    setPending(next);
    try {
      // A thread stays with its provider: another one continues it in a new
      // thread, and choosing the first again takes that back.
      if (!isActive && tab === threadProviderId) await exitHandoff(main.current, composer, tab);
      const isSwitch = composer.selection?.providerId !== tab;
      await composer.setSelection(
        isSwitch
          ? { providerId: tab, model: model?.model, reasoningLevel: level, ...(tiers.length > 0 ? { serviceTier: tierId } : {}), ...next }
          : next,
      );
    } catch (error) {
      showErrorToast({ error, fallbackMessage: "Couldn’t change the model" });
    } finally {
      setPending((now) => (now === next ? null : now));
    }
  };
  const pickModel = (next: Model) => {
    const keepsLevel = level && next.supportedReasoningEfforts.some((item) => item.reasoningEffort === level);
    void apply(isActive ? { model: next.model } : { model: next.model, reasoningLevel: keepsLevel ? level : next.defaultReasoningEffort });
  };
  const keepEffort = (next: Level) =>
    saveUltracodeEffort(next as NonNullable<UltracodeEffort>).catch((error: unknown) =>
      showErrorToast({ error, fallbackMessage: "Couldn’t save the effort" }),
    );
  const pickLevel = (next: Level) => {
    if (isUltracode && tab === CLAUDE) {
      void keepEffort(next);
      if (!isActive) void apply({});
    } else if (next !== effortLevel || !isActive) {
      void apply({ reasoningLevel: next });
    }
  };
  const setUltracode = (on: boolean) => {
    if (on && effortLevel && tab === CLAUDE) void keepEffort(effortLevel);
    void apply({ reasoningLevel: on ? ULTRACODE : (effortLevel ?? model?.defaultReasoningEffort ?? "high") });
  };

  const openSub = (sub: HTMLElement | null, row: HTMLElement) => {
    clearTimeout(leaving.current);
    const menu = row.closest<HTMLElement>("[popover]")?.getBoundingClientRect();
    if (!sub || !menu) return;
    const { bottom } = row.getBoundingClientRect();
    place(sub, (view, zoom) => ({
      ...(menu.left > 340 * zoom ? { right: view.width - menu.left + 1 } : { left: menu.right + 1 }),
      bottom: view.height - bottom - 7 * zoom,
    }));
    if (!sub.matches(":popover-open")) sub.showPopover();
  };
  // A moment to cross other rows on the way to an open submenu.
  const leaveSubs = () => {
    clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => {
      effort.current?.hidePopover();
      more.current?.hidePopover();
    }, 180);
  };
  const staySub = () => clearTimeout(leaving.current);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const digit = leading[Number(event.key) - 1];
    if (digit && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      pickModel(digit);
    } else {
      onArrows(event);
    }
  };

  const efforts = levels.filter((item) => item !== ULTRACODE);
  const ultracodeToggle = levels.includes(ULTRACODE) ? (
    <Toggle
      label="Ultracode"
      note="Claude plans and runs the workflow."
      on={isUltracode}
      onChange={setUltracode}
    />
  ) : null;
  const tierToggles = tiers.map((tier) => (
    <Toggle
      key={tier.id}
      label={tier.id === "fast" ? "Fast mode" : (tier.label ?? tier.id)}
      on={tierId === tier.id}
      onChange={(on) => void apply({ serviceTier: on ? tier.id : "default" })}
    />
  ));
  const otherModels = others.map((item) => <Item key={item.id} label={modelName(item)} checked={false} onPick={() => pickModel(item)} />);

  return (
    <div ref={main} role="menu" aria-label="Model" tabIndex={-1} onKeyDown={onKeyDown}>
      {catalog.providers.length > 1 ? (
        <div className="cl-tabs" role="group" aria-label="Provider" onPointerEnter={leaveSubs}>
          {catalog.providers.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.displayName}
              aria-pressed={item.id === tab}
              onPointerEnter={() => loadCatalog(sdk, { ...request, providerId: item.id })}
              onClick={() => {
                loadCatalog(sdk, { ...request, providerId: item.id });
                setTab(item.id);
              }}
            >
              <ProviderIcon providerKind="agent" provider={item} className="cl-provider" aria-hidden />
              {catalog.providers.length < 4 ? item.displayName.replace(" Code", "") : null}
            </button>
          ))}
        </div>
      ) : null}

      {leading.map((item, index) => (
        <Item
          key={item.id}
          label={modelName(item)}
          badge={item.isDefault ? <em>Default</em> : null}
          checked={isActive && item === model}
          value={!isActive && item === model ? <Icon name="Check" className="cl-would" /> : isSheet || index > 8 ? null : index + 1}
          onPick={() => pickModel(item)}
          onHover={leaveSubs}
        />
      ))}
      {shown ? null : <p>Loading models…</p>}
      {threadProviderId && tab !== threadProviderId ? <p>Continues in a new thread.</p> : null}

      {isSheet && others.length > 0 ? (
        sub === "more" ? (
          otherModels
        ) : (
          <Item label="More models" opens={false} onPick={() => setSub("more")} />
        )
      ) : null}
      {isSheet && model ? (
        <>
          <hr />
          {efforts.length > 1 && effortLevel ? (
            <>
              <p>Effort</p>
              <div className="cl-chips" role="radiogroup" aria-label="Effort">
                {efforts.map((item) => (
                  <button key={item} type="button" role="radio" aria-checked={item === effortLevel} onClick={() => pickLevel(item)}>
                    {levelName(item, provider)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {ultracodeToggle}
          {tierToggles}
        </>
      ) : null}

      {!isSheet && (levels.length > 1 || tiers.length > 0) ? (
        <>
          <hr />
          {levels.length > 1 && effortLevel ? (
            <Item
              label="Effort"
              value={levelName(effortLevel, provider)}
              opens={sub === "effort"}
              onPick={(row) => openSub(effort.current, row)}
              onHover={(row) => openSub(effort.current, row)}
            />
          ) : null}
          {tierToggles}
        </>
      ) : null}

      {!isSheet && others.length > 0 ? (
        <>
          <hr />
          <Item
            label="More models"
            opens={sub === "more"}
            onPick={(row) => openSub(more.current, row)}
            onHover={(row) => openSub(more.current, row)}
          />
        </>
      ) : null}

      {isSheet ? null : (
        <>
          <div
            ref={effort}
            popover="auto"
            role="menu"
            aria-label="Effort"
            className="cl-pop cl-effort"
            onPointerEnter={staySub}
            onBeforeToggle={trackSub("effort")}
          >
            <p>Higher effort means more thorough responses, but takes longer and uses your limits faster.</p>
            {efforts.map((item) => (
              <Item
                key={item}
                label={levelName(item, provider)}
                badge={
                  item === model?.defaultReasoningEffort ? <em>Default</em> : item === "max" ? <em className="cl-warn">Uses limits fastest</em> : null
                }
                checked={item === effortLevel}
                onPick={() => pickLevel(item)}
              />
            ))}
            {ultracodeToggle ? <hr /> : null}
            {ultracodeToggle}
          </div>
          <div
            ref={more}
            popover="auto"
            role="menu"
            aria-label="More models"
            className="cl-pop cl-more-models"
            onPointerEnter={staySub}
            onBeforeToggle={trackSub("more")}
          >
            {otherModels}
          </div>
        </>
      )}
    </div>
  );
}

/** Leaves bb's "Handoff to new thread", as its own ✕ does, and waits for it. */
async function exitHandoff(from: Element | null, composer: Composer, providerId: string) {
  const exit = from?.closest("[data-composer-box], form")?.querySelector<HTMLElement>('button[aria-label="Exit handoff"]');
  if (!exit) return;
  exit.click();
  for (let waited = 0; waited < 2000 && composer.selection?.providerId !== providerId; waited += 30) {
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

/** What the composer has chosen, once the lists behind the names are there. */
interface Chosen {
  composer: Composer;
  selection: Selection;
  catalog: Catalog;
  request: CatalogRequest;
  model: Model;
  /** The provider the thread belongs to; null for a thread yet to be made. */
  threadProviderId: string | null;
  threadId: string | null;
  /** The effort Ultracode runs at, whether or not it is on. */
  ultracodeEffort: NonNullable<UltracodeEffort>;
}

function useChosen(): Chosen | null {
  const sdk = useSdk();
  const composer = useComposer();
  const { selection, scope } = composer;
  const environment = selection?.environment;
  const threadId = "threadId" in scope ? scope.threadId : null;
  const threadProviderId = useThread(threadId ?? "").thread?.providerId ?? null;
  const request: CatalogRequest | null = selection?.providerId
    ? {
        providerId: selection.providerId,
        ...(scope.kind === "thread" && scope.environmentId ? { environmentId: scope.environmentId } : {}),
        ...(environment?.type === "host" && environment.hostId ? { hostId: environment.hostId } : {}),
      }
    : null;
  const catalog = useCatalog(request);
  const wanted = JSON.stringify(request);
  useEffect(() => {
    if (request) loadCatalog(sdk, request);
    // `wanted` is `request` by value.
  }, [sdk, wanted]);
  // A handoff makes a new thread, which starts with what new threads have.
  const [ultracodeEffort] = useUltracodeEffort(request?.providerId === threadProviderId ? threadId : null);

  const model = catalog && [...catalog.models, ...catalog.selectedOnlyModels].find((item) => item.model === selection?.model);
  useEffect(() => {
    if (!request || !model || !selection) return;
    const { reasoningLevel, serviceTier } = selection;
    lastOf.set(request.providerId, { model: model.model, reasoningLevel, serviceTier });
  });

  if (!selection || !request || !catalog || !model) return null;
  return { composer, selection, catalog, request, model, threadId, threadProviderId, ultracodeEffort };
}

/** Tells the theme that this menu is there, without a :has() on the whole box. */
const MOUNTED = "data-cl-model";

/**
 * The model button of the composer and its menu, with the plan limits beside
 * it. It stands in for bb's picker, which stays in place underneath: for its
 * shortcuts, and for whenever this one has nothing to show.
 */
export function ModelMenu() {
  const sdk = useSdk();
  const current = useChosen();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const isPhone = usePhone();
  const root = useRef<HTMLDivElement>(null);
  const isShown = current !== null;
  useLayoutEffect(() => {
    const places = [root.current?.closest("[data-composer-box]"), root.current?.closest("[data-plugin-composer-action]")];
    for (const place of places) place?.setAttribute(MOUNTED, "");
    return () => {
      for (const place of places) place?.removeAttribute(MOUNTED);
    };
  }, [isShown]);
  useLook();

  // Halfway through a change of provider the new model is not there yet. The
  // open menu stays up on what was there before.
  const last = useRef(current);
  if (current || !open) last.current = current;
  const chosen = last.current;
  if (!chosen) return null;
  const { catalog, request, selection, model, ultracodeEffort } = chosen;
  const effort = selection.reasoningLevel === ULTRACODE ? ultracodeEffort : selection.reasoningLevel;
  const provider = catalog.providers.find((item) => item.id === request.providerId);
  const { serviceTier } = selection;
  const isNew = chosen.composer.scope.kind !== "thread";

  return (
    <div ref={root} className="cl-model" data-new={isNew || undefined}>
      <Limits providers={catalog.providers} />
      {chosen.composer.scope.kind === "thread" ? <ContextHint threadId={chosen.composer.scope.threadId} /> : null}
      <button
        ref={button}
        type="button"
        className="cl-model-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Model: ${modelName(model)}`}
        popoverTarget={id}
        onMouseDown={keepFocus}
        onPointerEnter={() => loadCatalog(sdk, request)}
      >
        {serviceTier && serviceTier !== "default" ? <Icon name="Zap" /> : null}
        <span className="cl-item-label">{modelName(model)}</span>
        {effort && model.supportedReasoningEfforts.length > 1 ? <span className="cl-level">{levelName(effort, provider)}</span> : null}
        {selection.reasoningLevel === ULTRACODE ? <span className="cl-level">Ultra<span>code</span></span> : null}
        {isNew ? <Icon name="ChevronDown" /> : null}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="cl-pop cl-model-pop"
        onClick={closeOnBackdrop}
        onBeforeToggle={(event) => {
          // React bubbles these up from the submenus, whose closing is not ours.
          if (event.target !== event.currentTarget) return;
          const at = button.current?.getBoundingClientRect();
          if (event.newState === "open" && at) {
            place(event.currentTarget, (view, zoom) => ({ right: view.width - at.right, bottom: view.height - at.top + 6 * zoom }));
          }
          setOpen(event.newState === "open");
        }}
        onToggle={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.newState === "open") (event.currentTarget.firstElementChild as HTMLElement | null)?.focus();
          // Back to typing, unless the click that closed it went elsewhere.
          else if (!isPhone && [document.body, button.current].includes(document.activeElement as HTMLElement)) chosen.composer.focus();
        }}
      >
        {open ? <Content {...chosen} /> : null}
      </div>
    </div>
  );
}
