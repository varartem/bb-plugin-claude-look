import { useLayoutEffect, useState } from "react";

const GROUP = "data-sidebar-visibility-group";
const MOUNTED = "cl-group-mounted";
/** What this plugin puts between the groups. */
export const HEAD = "cl-folder";
export const LINE = "cl-drop-line";

export interface Groups {
  /** bb's list of groups. The heads of the folders go between them. */
  parent: HTMLElement;
  /** Its groups from top to bottom: "pinned", "threads", "section:<id>"… */
  all: { id: string; element: HTMLElement }[];
}

const isOwn = (child: Element) => child.classList.contains(HEAD) || child.classList.contains(LINE);

export const groupsIn = (parent: HTMLElement): Groups["all"] =>
  ([...parent.children] as HTMLElement[])
    .filter((child) => !isOwn(child))
    // bb names every group but the pinned threads.
    .map((element) => ({ id: element.getAttribute(GROUP) ?? "pinned", element }));

/**
 * The groups bb draws in the thread list. app.css announces a new one with a
 * 1ms animation; that they were moved or taken away is only seen by watching
 * the list itself, not what is in the groups.
 */
export function useGroups(): Groups | null {
  const [groups, setGroups] = useState<Groups | null>(null);
  useLayoutEffect(() => {
    let parent: HTMLElement | null = null;
    const update = () => {
      const all = parent ? groupsIn(parent) : [];
      setGroups((now) => {
        if (!parent) return null;
        const isSame = now?.parent === parent && now.all.length === all.length && all.every(({ id, element }, index) => now.all[index].id === id && now.all[index].element === element);
        return isSame ? now : { parent, all };
      });
    };
    const observer = new MutationObserver(update);
    const settle = () => {
      const found = document.querySelector<HTMLElement>(`[data-testid="app-sidebar-body"] [${GROUP}]`)?.parentElement ?? null;
      if (found === parent) return;
      parent = found;
      observer.disconnect();
      if (found) observer.observe(found, { childList: true });
      update();
    };
    const onAnimation = (event: AnimationEvent) => {
      if (event.animationName === MOUNTED) settle();
    };
    settle();
    document.addEventListener("animationstart", onAnimation, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("animationstart", onAnimation, true);
    };
  }, []);
  return groups;
}

/** Sets or takes away an attribute, only if that changes something: bb's list should not be restyled for nothing. */
export function mark(element: Element, name: string, value: string | null) {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}
