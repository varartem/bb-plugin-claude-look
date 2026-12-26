/**
 * The questions of an agent, asked on one card in the place of the message box.
 *
 * The form is bb's own, with its state, its drafts and its way of answering;
 * the theme gives it the looks. This adds what CSS cannot do: letters choose an
 * answer, the only answer to a question leads to the next one, "(Recommended)"
 * becomes a badge, and the number of chosen answers is told.
 *
 * Nothing here watches the page. The theme gives every question a 1ms
 * animation, and its start event announces it.
 */
const SHOWN = "cl-question-shown";
const FORM = "[data-question-form]";
/** Of a thread of another agent, shown on a small card in its parent's. bb's own looks stay there. */
const INLINE = '[data-presentation="inline"]';
/** One question. bb draws another one for the next. */
const QUESTION = `${FORM} > div > fieldset`;
const ANSWER = "button[aria-pressed]";
const ACTIVE_TAB = "[data-question-tabs] > .bg-muted";
const PICKED = "data-cl-picked";
const RECOMMENDED = "data-cl-recommended";
const BADGE = /\s*\((recommended)\)\s*$/i;

/** So that the check mark is seen before the question goes. */
const NEXT_AFTER_MS = 180;

const answersOf = (question: Element) => [...question.querySelectorAll<HTMLElement>(ANSWER)];
const isPicked = (answer: Element) => answer.ariaPressed === "true";
/** "Something else": the only answer that is not wrapped by bb, for it has no preview. */
const isOwn = (answer: Element) => !answer.nextElementSibling && answer.parentElement?.lastElementChild === answer && answer.parentElement.childElementCount > 1;
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));

export function watchQuestions(signal: AbortSignal): () => void {
  const watched = new Map<HTMLElement, MutationObserver>();
  const renamed = new Map<Text, string>();
  let timer = 0;

  function next(question: HTMLElement) {
    const form = question.closest<HTMLElement>(FORM);
    // With one question, or on the last, the answer is sent by hand only.
    if (!form?.querySelector(ACTIVE_TAB)?.nextElementSibling || !question.isConnected) return;
    form.querySelector<HTMLElement>(":scope > :last-child button:last-child:not(:disabled)")?.click();
    form.focus({ preventScroll: true });
  }

  function count(question: HTMLElement) {
    const footer = question.closest(FORM)?.lastElementChild;
    const picked = question.querySelector(`${ANSWER} > .rounded`) ? answersOf(question).filter(isPicked).length : 0;
    if (picked > 0) footer?.setAttribute(PICKED, `${picked} selected`);
    else footer?.removeAttribute(PICKED);
  }

  function badge(answer: Element) {
    const label = answer.children[1]?.firstElementChild;
    const text = label?.firstChild;
    if (!label || !(text instanceof Text) || !BADGE.test(text.data)) return;
    renamed.set(text, text.data);
    label.setAttribute(RECOMMENDED, "");
    text.data = text.data.replace(BADGE, "");
  }

  function watch(question: HTMLElement) {
    if (watched.has(question) || question.closest(INLINE)) return;
    for (const known of watched.keys()) if (!known.isConnected) forget(known);
    for (const text of renamed.keys()) if (!text.isConnected) renamed.delete(text);
    clearTimeout(timer);
    answersOf(question).forEach(badge);
    count(question);
    // Of clicks and of bb's own keys alike.
    const picks = new MutationObserver((changes) => {
      count(question);
      clearTimeout(timer);
      const picked = changes.map(({ target }) => target as HTMLElement).find(isPicked);
      if (!picked || isOwn(picked) || !picked.querySelector(":scope > .rounded-full")) return;
      // Its preview has just come up, and is there to be looked at.
      if (picked.parentElement?.querySelector("pre")) return;
      timer = window.setTimeout(() => next(question), NEXT_AFTER_MS);
    });
    picks.observe(question, { attributes: true, attributeFilter: ["aria-pressed"], subtree: true });
    watched.set(question, picks);
  }

  function forget(question: HTMLElement) {
    watched.get(question)?.disconnect();
    watched.delete(question);
  }

  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === SHOWN) watch(event.target as HTMLElement);
    },
    { capture: true, signal },
  );

  // By the place of the key, so that a letter works in every layout.
  document.addEventListener(
    "keydown",
    (event) => {
      if (watched.size === 0 || event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (!/^Key[A-J]$/.test(event.code) || isTyping(event.target)) return;
      // A menu or a dialog over the thread has letters of its own.
      if (event.target instanceof Element && event.target.closest('[role="menu"], [role="listbox"], [role="dialog"]')) return;
      const question = [...document.querySelectorAll(QUESTION)].find((shown) => shown.checkVisibility() && !shown.closest(INLINE));
      const answer = question && answersOf(question)[event.code.charCodeAt(3) - 65];
      if (!answer) return;
      event.preventDefault();
      answer.click();
    },
    { signal },
  );

  // bb gives the field the focus on a wide screen only. A phone brings up its keyboard within a press alone.
  document.addEventListener(
    "click",
    (event) => {
      const answer = event.target instanceof Element ? event.target.closest<HTMLElement>(`${QUESTION} ${ANSWER}`) : null;
      if (answer && isOwn(answer) && isPicked(answer) && !answer.closest(INLINE)) answer.closest("fieldset")?.querySelector("textarea")?.focus({ preventScroll: true });
    },
    { signal },
  );

  for (const question of document.querySelectorAll<HTMLElement>(QUESTION)) watch(question);

  return () => {
    clearTimeout(timer);
    for (const question of [...watched.keys()]) forget(question);
    for (const [text, label] of renamed) if (text.isConnected) text.data = label;
    for (const name of [PICKED, RECOMMENDED]) for (const element of document.querySelectorAll(`[${name}]`)) element.removeAttribute(name);
  };
}
