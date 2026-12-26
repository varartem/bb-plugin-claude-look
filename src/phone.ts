import { useSyncExternalStore, type MouseEvent } from "react";

/** bb's own line between its phone layout and the wide one. */
export const phone = matchMedia("(max-width: 767px)");

const subscribe = (listener: () => void) => {
  phone.addEventListener("change", listener);
  return () => phone.removeEventListener("change", listener);
};

export const usePhone = () => useSyncExternalStore(subscribe, () => phone.matches);

/** On a phone the sidebar lies over the thread. bb closes it after its own rows, a plugin has to press its button. */
export const closeSidebar = () => document.querySelector<HTMLElement>('[data-sidebar="trigger"][aria-expanded="true"]')?.click();

/**
 * For buttons that open a sheet from the composer. On iOS the press takes the
 * focus off the message before the click arrives; bb then folds the composer
 * away, and the button with it, so the click lands on nothing.
 */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/**
 * A press beside an open popover closes it and also lands on what is below.
 * Under a sheet the backdrop takes the press instead (app.css), and hands it
 * here as a click on the sheet that is outside of its box. Safari's backdrop
 * takes nothing: see guardSheets.
 */
export const closeOnBackdrop = ({ target, currentTarget, clientY }: MouseEvent<HTMLElement>) => {
  if (target === currentTarget && clientY < currentTarget.getBoundingClientRect().top) currentTarget.hidePopover();
};

const SHEETS = ".cl-model-pop, .cl-limits-card, .cl-nav-more";
const PRESS = ["pointerdown", "touchstart", "pointerup", "touchend", "mousedown", "mouseup", "click"] as const;

/** Keeps a press beside an open sheet from what lies below. The browser closes the sheet by itself. */
export function guardSheets(signal: AbortSignal) {
  let isBeside = false;
  const guard = (event: Event) => {
    if (event.type === "pointerdown") {
      const open = phone.matches ? [...document.querySelectorAll(SHEETS)].find((sheet) => sheet.matches(":popover-open")) : undefined;
      isBeside = open !== undefined && !open.contains(event.target as Node);
    }
    if (!isBeside) return;
    event.stopPropagation();
    // A click would still follow a link or open what a button points to.
    if (event.type === "click") event.preventDefault();
  };
  for (const type of PRESS) window.addEventListener(type, guard, { capture: true, passive: false, signal });
}
