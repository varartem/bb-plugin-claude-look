import { flatten, isSection, keyOf, nextOf, type Item, type Placed, type Target } from "./folders-model";
import { LINE } from "./groups";

interface Drag {
  event: PointerEvent;
  /** A group of bb or a folder. */
  key: string;
  name: string;
  items: Item[];
  /** What everything is drawn in: bb's groups and the heads of the folders. */
  parent: HTMLElement;
  elementOf: (key: string) => HTMLElement | undefined;
  isOpen: (folder: string) => boolean;
  /** Called with the folder the pointer is in while it moves. */
  onOver: (folder: string | null) => void;
  onDrop: (target: Target) => void;
}

const DISTANCE = 5;
const EDGE = 40;

interface Gap extends Target {
  y: number;
}

const isPlaced = (item: Item): item is Placed => typeof item !== "string";

/** Every place it can go to, with the height of the line that shows it. */
function gapsOf({ items, key, elementOf, isOpen }: Drag): Gap[] {
  const boxOf = (key: string) => elementOf(key)?.getBoundingClientRect();
  const gaps: Gap[] = [];
  let bottom = 0;
  for (const item of items) {
    const head = boxOf(keyOf(item));
    if (!head) continue;
    gaps.push({ folder: null, before: keyOf(item), y: head.top - 2 });
    bottom = head.bottom;
    if (!isPlaced(item)) continue;
    const { folder, groups } = item;
    if (!isOpen(folder.id)) {
      if (isSection(key)) gaps.push({ folder: folder.id, before: null, y: (head.top + head.bottom) / 2 });
      continue;
    }
    const boxes = groups.map((group) => ({ group, box: boxOf(group) }));
    bottom = boxes.at(-1)?.box?.bottom ?? bottom;
    if (!isSection(key)) continue;
    for (const { group, box } of boxes) if (box) gaps.push({ folder: folder.id, before: group, y: box.top });
    gaps.push({ folder: folder.id, before: null, y: bottom - 2 });
  }
  gaps.push({ folder: null, before: null, y: bottom + 2 });
  return gaps;
}

/**
 * Drags a section, or a folder with everything in it. bb's own dragging knows
 * nothing of folders, so it is told to leave the press alone. The line shows
 * where it would land, and Escape puts it back.
 */
export function startDrag(drag: Drag) {
  const { event, key, name, items, parent, elementOf, onOver, onDrop } = drag;
  const scope = new AbortController();
  const { signal } = scope;
  const scroller = parent.closest<HTMLElement>('[data-sidebar="content"]');
  const line = document.createElement("div");
  const chip = document.createElement("div");
  line.className = LINE;
  chip.className = "cl-drag-chip";
  chip.textContent = name;
  let pointer = event;
  let target: Gap | null = null;
  let frame = 0;

  const isMoving = () => frame !== 0;
  const follow = () => {
    frame = requestAnimationFrame(follow);
    const { clientX: x, clientY: y } = pointer;
    if (scroller) {
      const { top, bottom } = scroller.getBoundingClientRect();
      const push = Math.min(0, y - top - EDGE) || Math.max(0, y - bottom + EDGE);
      if (push) scroller.scrollTop += push / 3;
    }
    const zoom = chip.currentCSSZoom ?? 1;
    chip.style.translate = `${(x + 12) / zoom}px ${(y + 8) / zoom}px`;
    target = gapsOf(drag).reduce((best, gap) => (Math.abs(gap.y - y) < Math.abs(best.y - y) ? gap : best));
    onOver(target.folder);
    line.dataset.in = target.folder && !drag.isOpen(target.folder) ? "closed" : target.folder ? "folder" : "";
    line.style.top = `${(target.y - parent.getBoundingClientRect().top) / zoom}px`;
  };
  const begin = () => {
    parent.dataset.clDragging = "";
    elementOf(key)?.setAttribute("data-cl-held", "");
    parent.append(line);
    document.body.append(chip);
    follow();
  };
  const stop = () => {
    scope.abort();
    if (!isMoving()) return;
    cancelAnimationFrame(frame);
    delete parent.dataset.clDragging;
    elementOf(key)?.removeAttribute("data-cl-held");
    line.remove();
    chip.remove();
    onOver(null);
    // The press ends as a click on whatever is below, and that must not open or close anything.
    const swallow = (click: Event) => {
      click.preventDefault();
      click.stopPropagation();
    };
    addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", swallow, true));
  };

  addEventListener("pointermove", (next) => {
    pointer = next;
    if (!isMoving() && Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) >= DISTANCE) begin();
  }, { signal });
  addEventListener("pointerup", () => {
    const place = isMoving() ? target : null;
    stop();
    if (place && !isSamePlace(items, key, place)) onDrop({ folder: place.folder, before: place.before });
  }, { signal });
  addEventListener("pointercancel", stop, { signal });
  addEventListener("blur", stop, { signal });
  addEventListener("keydown", (press) => {
    if (press.key !== "Escape" || !isMoving()) return;
    press.preventDefault();
    press.stopPropagation();
    stop();
  }, { capture: true, signal });
}

function isSamePlace(items: Item[], key: string, { folder, before }: Target) {
  if (before === key) return true;
  const owner = items.find((item): item is Placed => isPlaced(item) && item.groups.includes(key));
  if ((owner?.folder.id ?? null) !== folder) return false;
  const next = owner ? (owner.groups[owner.groups.indexOf(key) + 1] ?? null) : nextOf(items, key);
  return next === before && flatten(items).length > 0;
}
