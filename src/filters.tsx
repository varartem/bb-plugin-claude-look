import { useLayoutEffect, useRef, useState } from "react";

const MOUNTED = "cl-filters-mounted";
const SOURCE = ".project-section-filters__controls";
/** What app.css hides: the originals, once their copies are drawn. */
const MIRRORED = "data-cl-mirrored";

interface Filter {
  label: string;
  count: string;
  title: string;
  isOn: boolean;
}

const read = (source: Element): Filter[] =>
  [...source.querySelectorAll("button")].map((button) => {
    const count = button.querySelector("span")?.textContent ?? "";
    return {
      label: (button.textContent ?? "").slice(0, count ? -count.length : undefined),
      count,
      title: button.title,
      isOn: button.ariaPressed === "true",
    };
  });

/**
 * The folders plugin keeps its filters (All, Recent, …) above the thread list,
 * where they would hang over the rows that now scroll. This mirrors them inside
 * the list and presses the originals, which app.css hides. It draws nothing
 * without that plugin. app.css announces the originals with a 1ms animation.
 */
export function Filters({ host }: { host: HTMLElement }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  const source = useRef<Element | null>(null);

  useLayoutEffect(() => {
    const observer = new MutationObserver(() => {
      if (source.current?.isConnected) setFilters(read(source.current));
      else follow();
    });
    function follow() {
      const found = document.querySelector(SOURCE);
      if (found === source.current && found?.isConnected) return;
      source.current = found;
      observer.disconnect();
      if (found) observer.observe(found, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-pressed"] });
      setFilters(found ? read(found) : []);
    }
    const onAnimation = (event: AnimationEvent) => {
      if (event.animationName === MOUNTED) follow();
    };
    follow();
    document.addEventListener("animationstart", onAnimation, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("animationstart", onAnimation, true);
    };
  }, []);

  // Marks, not :has() or :empty: those restyle the whole sidebar whenever a thread is opened.
  const isShown = filters.length > 0;
  const hidden = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const original = (isShown && source.current?.closest(".project-section-filters")?.parentElement) || null;
    if (hidden.current !== original) hidden.current?.removeAttribute(MIRRORED);
    original?.setAttribute(MIRRORED, "");
    hidden.current = original;
    host.toggleAttribute("data-on", isShown);
  });
  useLayoutEffect(() => () => hidden.current?.removeAttribute(MIRRORED), []);

  if (!isShown) return null;
  return (
    <div role="group" aria-label="Thread filters">
      {filters.map(({ label, count, title, isOn }, index) => (
        <button
          key={label}
          type="button"
          title={title || undefined}
          aria-pressed={isOn}
          onClick={() => source.current?.querySelectorAll("button")[index]?.click()}
        >
          {label}
          {count ? <span>{count}</span> : null}
        </button>
      ))}
    </div>
  );
}
