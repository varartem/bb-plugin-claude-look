/**
 * One types, and the text goes to the message box, wherever the focus was.
 *
 * The box is given the focus while the key is still going down, so the browser
 * itself puts the letter there: in any layout, and once.
 */
const COMPOSER = '[data-follow-up-composer], [data-testid="root-compose-compact-composer"]';
const EDITOR = 'form[data-promptbox] .ProseMirror[contenteditable="true"]';
const PANE = "[data-split-pane-id]";
/** These take letters themselves, to write or to find by. */
const TAKES_LETTERS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="menubar"], [role="listbox"], [role="tree"], [role="grid"], [data-app-terminal], [data-app-browser]';
/** Something lies over the page and waits for an answer. A card of this plugin is there all the time, but open only at times. */
const OVER = ':popover-open, [aria-modal="true"], [role="alertdialog"], [role="dialog"]:not([popover]), [role="menu"], [role="listbox"]';

/** After ⌘K and the like something is about to open, and the letters are meant for that. */
const OPENS_WITHIN_MS = 500;

const editorOf = (composer: Element) => {
  if (!composer.checkVisibility()) return null;
  return composer.querySelector<HTMLElement>(EDITOR);
};

/** Threads can stand side by side: the box nearest to where one was, or that of the pane bb calls focused. */
function nearestEditor(from: Element): HTMLElement | null {
  for (let box: Element | null = from; box; box = box.parentElement) {
    const found = [...box.querySelectorAll(COMPOSER)].flatMap((composer) => editorOf(composer) ?? []);
    if (found.length > 1) return found.find((editor) => editor.closest(PANE)?.getAttribute("data-focused") === "true") ?? found[0];
    if (found.length === 1) return found[0];
  }
  return null;
}

/** A draft that was not touched yet has its caret before the text. One goes on after it. */
function toEnd(editor: HTMLElement) {
  const selection = getSelection();
  if (!selection?.isCollapsed || !editor.textContent || !editor.contains(selection.anchorNode)) return;
  const before = document.createRange();
  before.selectNodeContents(editor);
  before.setEnd(selection.anchorNode!, selection.anchorOffset);
  if (before.toString()) return;
  selection.selectAllChildren(editor);
  selection.collapseToEnd();
}

export function typeAnywhere(signal: AbortSignal) {
  /** Pressing text focuses nothing, but tells where one is. */
  let pressed: Element | null = null;
  document.addEventListener("pointerdown", ({ target }) => (pressed = target instanceof Element ? target : null), { capture: true, passive: true, signal });

  let opensUntil = 0;

  // On the window, to come after what the page does with the key.
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.metaKey || event.ctrlKey) {
        // Whether the page made use of it is known once all have heard of the key.
        setTimeout(() => {
          if (event.defaultPrevented) opensUntil = performance.now() + OPENS_WITHIN_MS;
        });
        return;
      }
      if (event.defaultPrevented || event.isComposing || event.altKey || performance.now() < opensUntil) return;
      // Space scrolls and presses buttons.
      if (event.key === " " || (event.key.length !== 1 && event.key !== "Dead")) return;
      const target = event.target instanceof Element ? event.target : document.body;
      if (target.closest(TAKES_LETTERS)) return;
      if ([...document.querySelectorAll(OVER)].some((element) => element.checkVisibility())) return;
      const from = target === document.body && pressed?.isConnected ? pressed : target;
      const editor = nearestEditor(from);
      if (!editor) return;
      // A folded message is opened first, for one cannot write into what is not there.
      editor.closest<HTMLElement>("form[data-cl-folded]")?.querySelector<HTMLElement>(".cl-fold")?.click();
      editor.focus({ preventScroll: true });
      toEnd(editor);
    },
    { signal },
  );
}
