/**
 * The theme slides a collapsed sidebar over the chat while the pointer is at
 * the left edge or on the toggle. Right after the user hides the sidebar the
 * pointer is often still there, so `data-cl-hold` keeps it hidden until the
 * pointer has left. The theme announces the collapse with a 1ms animation, and
 * the pointer is only listened to for as long as the hold lasts.
 */
const HOLD = "data-cl-hold";
const COLLAPSED = "cl-sidebar-collapsed";
const SIDEBAR = "[data-sidebar=panel], [data-sidebar=gap], [data-sidebar=trigger]";

export function watchSidebar(signal: AbortSignal): () => void {
  let release: (() => void) | undefined;

  function hold(shell: HTMLElement) {
    release?.();
    shell.setAttribute(HOLD, "");
    const onMove = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.(SIDEBAR)) release?.();
    };
    release = () => {
      document.removeEventListener("pointermove", onMove);
      shell.removeAttribute(HOLD);
      release = undefined;
    };
    document.addEventListener("pointermove", onMove, { passive: true });
  }

  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName !== COLLAPSED) return;
      const shell = (event.target as HTMLElement).parentElement;
      // The pointer may have left before the news came, or never have been there.
      if (shell && document.querySelector(`:is(${SIDEBAR}):hover`)) hold(shell);
    },
    { capture: true, signal },
  );

  return () => release?.();
}
