import { useSyncExternalStore, type MouseEvent } from "react";

/** bb's own line between its phone layout and the wide one. */
const query = matchMedia("(max-width: 767px)");

const subscribe = (listener: () => void) => {
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export const usePhone = () => useSyncExternalStore(subscribe, () => query.matches);

/**
 * For buttons that open a sheet from the composer. On iOS the press takes the
 * focus off the message before the click arrives; bb then folds the composer
 * away, and the button with it, so the click lands on nothing.
 */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/**
 * A press beside an open popover closes it and also lands on what is below.
 * Under a sheet the backdrop takes the press instead (app.css), and hands it
 * here as a click on the sheet that is outside of its box.
 */
export const closeOnBackdrop = ({ target, currentTarget, clientY }: MouseEvent<HTMLElement>) => {
  if (target === currentTarget && clientY < currentTarget.getBoundingClientRect().top) currentTarget.hidePopover();
};
