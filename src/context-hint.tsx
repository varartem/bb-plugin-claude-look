import { useRef, useState } from "react";
import { usePhone } from "./phone";

const COMPOSER = "[data-follow-up-composer]";
const METER = 'button[aria-label^="Context window"]';
const CARD_SHOWN = "cl-context-card";
const FRESH_MS = 5_000;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

async function readUsage(threadId: string): Promise<{ used: number; window: number } | null> {
  const response = await fetch(`/api/v1/threads/${threadId}/context`);
  if (!response.ok) return null;
  const { usage } = (await response.json()) as {
    usage?: {
      usedTokens?: number;
      modelContextWindow?: number;
      snapshot?: { usedTokens: number; contextWindowTokens: number };
    } | null;
  };
  const used = usage?.usedTokens ?? usage?.snapshot?.usedTokens;
  const window = usage?.modelContextWindow ?? usage?.snapshot?.contextWindowTokens;
  return used && window ? { used, window } : null;
}

/**
 * bb's context card comes up small and has its breakdown behind "Show
 * details". The theme announces the card with a 1ms animation, this opens the
 * breakdown, and there is only the full card.
 */
export function watchContextCard(signal: AbortSignal) {
  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName !== CARD_SHOWN) return;
      (event.target as Element).querySelector<HTMLElement>(':scope > button[aria-expanded="false"]')?.click();
    },
    { capture: true, signal },
  );
}

/**
 * bb opens its context card as soon as the pointer touches the meter. As in
 * Claude, pointing at it only names the numbers, and a click opens the card.
 *
 * This button lies over the meter, so the pointer never reaches it. bb's card
 * follows the focus of the meter, and that is what a click moves. The keyboard
 * finds the meter itself, and so does touch: there the button is not drawn.
 */
export function ContextHint({ threadId }: { threadId: string }) {
  const isPhone = usePhone();
  const cover = useRef<HTMLButtonElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const loadedAt = useRef(0);
  const wasOpen = useRef(false);
  const [text, setText] = useState("");
  if (isPhone) return null;

  const findMeter = () => cover.current?.closest(COMPOSER)?.querySelector<HTMLElement>(METER) ?? null;
  const isOpen = (meter: HTMLElement) => meter.dataset.state === "open";
  const hide = () => {
    if (hint.current?.matches(":popover-open")) hint.current.hidePopover();
  };
  const show = () => {
    const meter = findMeter();
    if (!meter || !hint.current || isOpen(meter)) return;
    const at = meter.getBoundingClientRect();
    const zoom = hint.current.currentCSSZoom ?? 1;
    hint.current.style.right = `${Math.max(8, innerWidth - at.right) / zoom}px`;
    hint.current.style.bottom = `${(innerHeight - at.top) / zoom + 6}px`;
    if (!hint.current.matches(":popover-open")) hint.current.showPopover();

    const percent = /\d+%/.exec(meter.ariaLabel ?? "")?.[0] ?? "";
    setText((now) => now || `Context ${percent}`);
    if (Date.now() - loadedAt.current < FRESH_MS) return;
    readUsage(threadId).then(
      (usage) => {
        if (!usage) return;
        loadedAt.current = Date.now();
        setText(`Context ${compact.format(usage.used)} / ${compact.format(usage.window)} (${percent})`);
      },
      () => {},
    );
  };

  return (
    <>
      <button
        ref={cover}
        type="button"
        className="cl-meter-cover"
        tabIndex={-1}
        aria-hidden
        onPointerEnter={show}
        onPointerLeave={hide}
        onPointerDown={() => {
          hide();
          // Before the click bb closes an open card, as for any press beside it.
          const meter = findMeter();
          wasOpen.current = !!meter && isOpen(meter);
        }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          const meter = findMeter();
          meter?.blur();
          if (wasOpen.current) return;
          meter?.focus({ preventScroll: true });
          // On a tablet the card does not follow the focus.
          if (matchMedia("(pointer: coarse)").matches) meter?.click();
        }}
      />
      <div ref={hint} popover="manual" role="tooltip" className="cl-hint">
        {text}
      </div>
    </>
  );
}
