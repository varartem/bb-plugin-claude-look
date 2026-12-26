/**
 * Folders hold sections of the thread list. bb keeps one flat order of its
 * groups ("pinned", "threads", "section:<id>"), and a folder stands where its
 * first section does. Nothing here touches the page or the server.
 */
export interface Folder {
  id: string;
  name: string;
  /** Groups in it, "section:<id>". The ones bb hides stay in here. */
  sections: string[];
}
export interface Folders {
  folders: Folder[];
  /** Everything on the top level from top to bottom. Gives an empty folder its place. */
  order: string[];
}

/** A folder with the groups it shows now. */
export interface Placed {
  folder: Folder;
  groups: string[];
}
export type Item = string | Placed;
/** Where something goes: into a folder or beside them, before what. Null is the end. */
export interface Target {
  folder: string | null;
  before: string | null;
}

const FOLDER = "folder:";
export const folderKey = (id: string) => FOLDER + id;
export const keyOf = (item: Item) => (typeof item === "string" ? item : folderKey(item.folder.id));
export const isSection = (group: string) => group.startsWith("section:");
/** Folders are for the list by sections, not for the one by project or by machine. */
export const canHaveFolders = (groups: readonly string[]) =>
  groups.length > 0 && groups.every((group) => group === "pinned" || group === "threads" || isSection(group));

export function arrange(groups: readonly string[], { folders, order }: Folders): Item[] {
  const owners = new Map(folders.flatMap(({ id, sections }) => sections.map((section) => [section, id])));
  const placed = new Map<string, Placed>(folders.map((folder) => [folder.id, { folder, groups: [] }]));
  const items: Item[] = [];
  for (const group of groups) {
    const owner = placed.get(owners.get(group) ?? "");
    if (!owner) items.push(group);
    else if (owner.groups.push(group) === 1) items.push(owner);
  }
  // The rest are empty. From the last one up, so that each finds what follows it.
  const empty = [...placed.values()].filter((item) => item.groups.length === 0);
  const placeOf = (item: Item) => order.indexOf(keyOf(item));
  items.push(...empty.filter((item) => placeOf(item) < 0));
  for (const item of empty.filter((item) => placeOf(item) >= 0).sort((one, other) => placeOf(other) - placeOf(one))) {
    const keys = items.map(keyOf);
    const next = order.slice(placeOf(item) + 1).find((key) => keys.includes(key));
    items.splice(next === undefined ? items.length : keys.indexOf(next), 0, item);
  }
  return items;
}

export const flatten = (items: readonly Item[]) => items.flatMap((item) => (typeof item === "string" ? [item] : item.groups));

/** What to keep of an arrangement. */
export const toFolders = (items: readonly Item[]): Folders => ({
  folders: items.flatMap((item) => {
    if (typeof item === "string") return [];
    const { folder, groups } = item;
    const elsewhere = new Set(flatten(items));
    return [{ ...folder, sections: [...groups, ...folder.sections.filter((section) => !elsewhere.has(section))] }];
  }),
  order: items.map(keyOf),
});

/** Puts a group or a whole folder somewhere else. */
export function move(items: readonly Item[], key: string, { folder, before }: Target): Item[] {
  if (before === key) return [...items];
  const moved = items.find((item) => keyOf(item) === key) ?? key;
  const rest = items
    .filter((item) => keyOf(item) !== key)
    .map((item) => (typeof item === "string" ? item : { ...item, groups: item.groups.filter((group) => group !== key) }));
  const insert = <T,>(list: T[], value: T, at: number) => list.splice(at < 0 ? list.length : at, 0, value);
  const target = rest.find((item): item is Placed => typeof item !== "string" && item.folder.id === folder);
  if (target && typeof moved === "string") insert(target.groups, moved, before === null ? -1 : target.groups.indexOf(before));
  else insert(rest, moved, before === null ? -1 : rest.findIndex((item) => keyOf(item) === before));
  return rest;
}

/** The item after this one on the top level, or null. */
export function nextOf(items: readonly Item[], key: string) {
  const next = items[items.findIndex((item) => keyOf(item) === key) + 1];
  return next === undefined ? null : keyOf(next);
}

/** One step up or down among the top level. */
export function step(items: readonly Item[], key: string, by: 1 | -1): Item[] {
  const from = items.findIndex((item) => keyOf(item) === key);
  const next = [...items];
  if (from + by < 0 || from + by >= items.length) return next;
  next.splice(from + by, 0, ...next.splice(from, 1));
  return next;
}

/** A new folder: after the one it was asked for in, else at the top, under Pinned. */
export function add(items: readonly Item[], folder: Folder, after?: string): Item[] {
  const place = after ? items.findIndex((item) => keyOf(item) === after) + 1 : items[0] === "pinned" ? 1 : 0;
  return items.toSpliced(place, 0, { folder, groups: [] });
}

/** Takes a folder away and leaves its sections where they are. */
export const dissolve = (items: readonly Item[], id: string): Item[] =>
  items.flatMap((item) => (typeof item !== "string" && item.folder.id === id ? item.groups : [item]));

/** bb's whole order with the shown groups in a new one. What bb hides now keeps its place. */
export function mergeOrder(stored: readonly string[], shown: readonly string[]): string[] {
  const isShown = new Set(shown);
  const left = [...shown];
  const known = stored.filter((id, index) => stored.indexOf(id) === index && (id === "pinned" || id === "threads" || isSection(id)));
  return [...known.map((id) => (isShown.has(id) ? left.shift()! : id)), ...left];
}
