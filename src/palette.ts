/**
 * bb's palette searches either threads or commands, and shows which one with a
 * chip in the field. As in Claude, the two are tabs under the field here, with
 * the keys at the bottom. Both only press what bb already has.
 *
 * The theme leaves room for them and announces the field, which bb draws anew
 * for each of the two, with a 1ms animation.
 */
const SHOWN = "cl-palette-shown";
const BAND = "[data-palette-input-band]";
/** In thread search bb's chip has a cross that leads to the commands. */
const TO_COMMANDS = "[data-palette-mode-chip] [data-tab-pill-close]";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

let searchThreads: (() => void) | null = null;
/** The sidebar knows how to open the search of threads. */
export function setThreadSearch(open: (() => void) | null) {
  searchThreads = open;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

function button(label: string, onClick: () => void) {
  const element = make("button", "", label);
  element.type = "button";
  // The field keeps the focus, and with it the keyboard.
  element.onmousedown = (event) => event.preventDefault();
  element.onclick = onClick;
  return element;
}

const hint = (label: string, ...keys: string[]) => make("span", "", label, ...keys.map((key) => make("kbd", "", key)));

function dress(band: HTMLElement) {
  const dialog = band.closest<HTMLElement>('[role="dialog"]');
  if (!dialog || band.querySelector(".cl-palette-tabs")) return;
  const toCommands = band.querySelector<HTMLElement>(TO_COMMANDS);
  const isThreads = toCommands !== null;

  const threads = button("Threads", () => !isThreads && searchThreads?.());
  const commands = button("Commands", () => toCommands?.click());
  threads.ariaPressed = String(isThreads);
  commands.ariaPressed = String(!isThreads);
  band.append(make("div", "cl-palette-tabs", threads, commands));

  const close = button("", () => {
    // Escape would first go back to the commands. A press on the backdrop is
    // the one thing that always closes bb's palette.
    dialog.previousElementSibling?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse" }));
  });
  close.className = "cl-palette-close";
  close.ariaLabel = "Close";
  close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" data-icon="X" data-icon-root="" aria-hidden="true"><path/></svg>';
  band.append(close);

  dialog.querySelector(".cl-palette-keys")?.remove();
  dialog.append(
    make(
      "div",
      "cl-palette-keys",
      hint(isThreads ? "Open" : "Run", "↵"),
      ...(isThreads ? [hint("Open in split", isMac ? "⌘" : "Ctrl", "↵"), hint("Commands", "Esc")] : [hint("Close", "Esc")]),
    ),
  );
}

export function watchPalette(signal: AbortSignal): () => void {
  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === SHOWN) dress(event.target as HTMLElement);
    },
    { capture: true, signal },
  );
  for (const band of document.querySelectorAll<HTMLElement>(BAND)) dress(band);
  return () => {
    for (const element of document.querySelectorAll(".cl-palette-tabs, .cl-palette-close, .cl-palette-keys")) element.remove();
  };
}
