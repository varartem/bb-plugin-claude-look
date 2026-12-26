/** Threads can stand side by side. Of the elements in the map, the one that is with this one: they share the nearest box. */
export function nearestOf<T>(element: Element, all: ReadonlyMap<Element, T>): [Element, T] | undefined {
  for (let box = element.parentElement; box; box = box.parentElement) {
    for (const entry of all) if (box.contains(entry[0])) return entry;
  }
}
