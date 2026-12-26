/**
 * The composer of a thread is one line tall until the message needs more room.
 * CSS cannot see where text wraps, so this marks the form with `data-cl-multi`
 * once it does; the theme does the rest. With a picture or a file attached it
 * is always the tall one, however short the message.
 *
 * On a phone bb folds the empty box away together with the keyboard, and with
 * it the model, the limits and the context. Here it stays open: see hold().
 *
 * Nothing here polls or observes the page. The theme gives a composer's input
 * region a 1ms animation, and its start event announces a mounted composer.
 */
import { forgetFolds, isFolded, offerFold, unfoldChanged } from "./composer-fold";
import { phone } from "./phone";

const REGION = "[data-promptbox-input-region]";
const FORM = "form[data-promptbox]";
const EDITOR = ".ProseMirror";
/** Where bb puts attachments: always there, empty without them. */
const ATTACHMENTS = "[data-promptbox-main] > [data-promptbox-expanded-only]";
const MULTI = "data-cl-multi";
const MOUNTED = "cl-composer-mounted";

const COMPOSER = "[data-follow-up-composer]";
/** The composer of the start page. It has one line on a phone; elsewhere the theme always gives it two. */
const START = '[data-testid="root-compose-compact-composer"]';
const OPEN = "data-follow-up-composer-expanded";
const HOLD = "cl-hold-open";

/**
 * bb opens the box when a button in it gets the focus, and does not fold it
 * while one of its menus is open. So it is told of a focus that no button got,
 * which brings up no keyboard, and finds the mark of a menu that is not there.
 */
function hold(region: HTMLElement) {
  const composer = region.closest<HTMLElement>(COMPOSER);
  if (!composer) return;
  const mark = composer.querySelector(`:scope > .${HOLD}`);
  if (!phone.matches) return mark?.remove();
  if (!mark) {
    const made = document.createElement("span");
    made.className = HOLD;
    made.hidden = true;
    made.ariaHasPopup = "true";
    made.ariaExpanded = "true";
    composer.append(made);
  }
  if (!composer.hasAttribute(OPEN)) composer.querySelector("button")?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
}

/** Heights of the input region: 43px on one line (48px on a phone), 37px (40px) once it is stacked. */
const ONE_LINE_MAX = 54;
const STACKED_ONE_LINE_MAX = 44;
/** Buttons and padding beside the text while it shares their line. */
const BESIDE_TEXT = 190;

function fitsBesideButtons(form: HTMLElement, region: HTMLElement): boolean {
  const editor = region.querySelector(EDITOR);
  if (!editor || region.offsetHeight > STACKED_ONE_LINE_MAX) return false;
  // One line, so the text nodes sit side by side and their widths add up.
  const range = document.createRange();
  const texts = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let width = 0;
  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    width += range.getBoundingClientRect().width;
  }
  // Client rects include bb's zoom, offsetWidth does not.
  const zoom = form.getBoundingClientRect().width / form.offsetWidth || 1;
  return width / zoom < form.offsetWidth - BESIDE_TEXT;
}

export function watchComposers(signal: AbortSignal): () => void {
  const regions = new Set<HTMLElement>();
  const edits = new Map<HTMLElement, MutationObserver>();

  const sizes = new ResizeObserver((entries) => {
    for (const entry of entries) update(entry.target as HTMLElement);
  });

  function setMulti(form: HTMLElement, region: HTMLElement, multi: boolean) {
    // Switching layouts resizes the region. Look away for a frame so the
    // observer does not chase its own change.
    sizes.unobserve(region);
    form.toggleAttribute(MULTI, multi);
    requestAnimationFrame(() => {
      if (!signal.aborted && region.isConnected) sizes.observe(region);
    });
  }

  function update(region: HTMLElement) {
    const form = region.closest<HTMLElement>(FORM);
    if (!region.isConnected || !form) return forget(region);
    // A folded message lies on the one line, whatever its length.
    if (isFolded(form)) return void (form.hasAttribute(MULTI) && setMulti(form, region, false));
    if (form.querySelector(ATTACHMENTS)?.childElementCount) {
      if (!form.hasAttribute(MULTI)) setMulti(form, region, true);
    } else if (form.hasAttribute(MULTI)) {
      if (fitsBesideButtons(form, region)) setMulti(form, region, false);
    } else if (region.offsetHeight > ONE_LINE_MAX) {
      setMulti(form, region, true);
    }
    // On the start page there is no chat to look at.
    if (form.closest(COMPOSER)) offerFold(form, () => update(region));
  }

  function watch(region: HTMLElement) {
    if (regions.has(region)) return;
    for (const known of regions) if (!known.isConnected) forget(known);
    regions.add(region);
    sizes.observe(region);
    hold(region);

    // Runs right after the edit and before the frame is drawn, so the box
    // changes shape together with the text. The size observer above is left
    // with what no edit causes: resized panes and loaded images.
    const edit = new MutationObserver(() => {
      const form = region.closest(FORM);
      if (form) unfoldChanged(form);
      update(region);
    });
    edit.observe(region, { childList: true, characterData: true, subtree: true });
    const attachments = region.closest(FORM)?.querySelector(ATTACHMENTS);
    if (attachments) edit.observe(attachments, { childList: true });
    edits.set(region, edit);
  }

  function forget(region: HTMLElement) {
    regions.delete(region);
    sizes.unobserve(region);
    edits.get(region)?.disconnect();
    edits.delete(region);
  }

  phone.addEventListener("change", () => regions.forEach(hold), { signal });
  // What is big in a small window may not be so in a large one.
  addEventListener("resize", () => regions.forEach(update), { signal });
  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === MOUNTED) watch(event.target as HTMLElement);
    },
    { capture: true, signal },
  );
  for (const region of document.querySelectorAll<HTMLElement>(`${COMPOSER} ${REGION}, ${START} ${REGION}`)) watch(region);

  return () => {
    sizes.disconnect();
    for (const region of [...regions]) forget(region);
    forgetFolds();
    for (const form of document.querySelectorAll(`[${MULTI}]`)) form.removeAttribute(MULTI);
    for (const mark of document.querySelectorAll(`.${HOLD}`)) mark.remove();
  };
}
