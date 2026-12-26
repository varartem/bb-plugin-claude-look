/**
 * A message that takes much of the window can be folded into one line, so that
 * the chat behind it is read. The arrow for it comes up in the corner only then.
 *
 * Folding hides the text and the attachments and touches neither. Whatever
 * changes the message unfolds it: sending, another thread, a voice, a file.
 */
import { phone } from "./phone";

const MAIN = "[data-promptbox-main]";
const EDITOR = ".ProseMirror";
const SCROLL = "[data-promptbox-editor-scroll]";
const ATTACHED = `${MAIN} > [data-promptbox-expanded-only] .flex-wrap > *`;
const BIG = "data-cl-big";
const FOLDED = "data-cl-folded";
const BUTTON = "cl-fold";

/** Of the height of the window. Two numbers, for the arrow takes room itself and must not flicker. */
const BIG_FROM = 1 / 3;
const BIG_UNTIL = 0.3;
const SHOWN_CHARS = 300;

export const isFolded = (form: Element) => form.hasAttribute(FOLDED);

const attached = (form: Element) => form.querySelectorAll(ATTACHED).length;
const textOf = (form: Element) => [...(form.querySelector(EDITOR)?.children ?? [])].map((block) => block.textContent).join(" ").replace(/\s+/g, " ").trim();
const messageOf = (form: Element) => `${attached(form)} ${textOf(form)}`;

const folded = new WeakMap<Element, { message: string; scroll: number }>();

function say(form: Element) {
  const button = form.querySelector(`.${BUTTON}`);
  if (!button) return;
  const isOpen = !isFolded(form);
  const files = isOpen ? 0 : attached(form);
  button.ariaExpanded = `${isOpen}`;
  button.ariaLabel = isOpen ? "Fold the message" : `Unfold the message${files ? `, ${files} attached` : ""}`;
  button.children[0].textContent = isOpen ? "" : textOf(form).slice(0, SHOWN_CHARS);
  button.children[1].textContent = files ? `${files}` : "";
}

function fold(form: Element) {
  folded.set(form, { message: messageOf(form), scroll: form.querySelector(SCROLL)?.scrollTop ?? 0 });
  form.setAttribute(FOLDED, "");
  say(form);
}

function unfold(form: Element) {
  form.removeAttribute(FOLDED);
  say(form);
  const scroll = form.querySelector(SCROLL);
  if (scroll) scroll.scrollTop = folded.get(form)?.scroll ?? 0;
}

/** Unfolds the message if it is not the one that was folded. */
export function unfoldChanged(form: Element) {
  if (isFolded(form) && folded.get(form)?.message !== messageOf(form)) unfold(form);
}

/** Shows or takes away the arrow. `changed` is told of every press of it. */
export function offerFold(form: HTMLElement, changed: () => void) {
  if (isFolded(form)) return;
  const share = form.getBoundingClientRect().height / innerHeight;
  const isBig = share > (form.hasAttribute(BIG) ? BIG_UNTIL : BIG_FROM);
  if (isBig === form.hasAttribute(BIG)) return;
  form.toggleAttribute(BIG, isBig);
  if (!isBig || form.querySelector(`.${BUTTON}`)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = BUTTON;
  button.append(document.createElement("span"), document.createElement("span"));
  button.addEventListener("click", () => {
    if (isFolded(form)) {
      unfold(form);
      // A phone would bring up its keyboard, over what one may only want to read.
      if (!phone.matches) form.querySelector<HTMLElement>(EDITOR)?.focus({ preventScroll: true });
    } else {
      fold(form);
    }
    changed();
  });
  form.querySelector(MAIN)?.append(button);
  say(form);
}

export function forgetFolds() {
  for (const form of document.querySelectorAll(`[${FOLDED}]`)) unfold(form);
  for (const form of document.querySelectorAll(`[${BIG}]`)) form.removeAttribute(BIG);
  for (const button of document.querySelectorAll(`.${BUTTON}`)) button.remove();
}
