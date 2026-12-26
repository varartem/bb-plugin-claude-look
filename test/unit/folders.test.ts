import { describe, expect, it } from "vitest";
import { add, arrange, canHaveFolders, dissolve, flatten, keyOf, mergeOrder, move, nextOf, step, toFolders, type Folder, type Item } from "../../src/folders-model";

const [A, B, C, D] = ["section:a", "section:b", "section:c", "section:d"];
const folder = (id: string, ...sections: string[]): Folder => ({ id, name: id.toUpperCase(), sections });
/** Short, to read what came out: "pinned", "work[section:a section:b]". */
const show = (items: Item[]) => items.map((item) => (typeof item === "string" ? item : `${item.folder.id}[${item.groups.join(" ")}]`));

describe("where folders stand", () => {
  it("is where their first section is", () =>
    expect(show(arrange(["pinned", A, B, "threads", C], { folders: [folder("x", B), folder("y", C)], order: [] }))).toEqual(["pinned", A, `x[${B}]`, "threads", `y[${C}]`]));
  it("gathers sections that are apart in bb", () =>
    expect(show(arrange(["pinned", A, "threads", B, C], { folders: [folder("x", C, A)], order: [] }))).toEqual(["pinned", `x[${A} ${C}]`, "threads", B]));
  it("leaves out what bb does not draw", () => expect(show(arrange(["threads", A], { folders: [folder("x", A, B)], order: [] }))).toEqual(["threads", `x[${A}]`]));
  it("keeps an empty folder before what followed it", () => {
    const order = ["pinned", "folder:x", "folder:y", A, "threads"];
    expect(show(arrange(["pinned", A, "threads"], { folders: [folder("y"), folder("x")], order }))).toEqual(["pinned", "x[]", "y[]", A, "threads"]);
    // Its neighbour is gone: the next one that is left counts.
    expect(show(arrange(["pinned", "threads"], { folders: [folder("x")], order: ["pinned", "folder:x", A, "threads"] }))).toEqual(["pinned", "x[]", "threads"]);
  });
  it("puts an empty folder nobody placed at the end", () => expect(show(arrange(["pinned", "threads"], { folders: [folder("x")], order: [] }))).toEqual(["pinned", "threads", "x[]"]));
  it("comes back the same from what is kept of it", () => {
    const items = arrange(["pinned", A, B, "threads", C], { folders: [folder("x", A, B), folder("y"), folder("z", C)], order: ["pinned", "folder:x", "folder:y", "threads", "folder:z"] });
    expect(show(arrange(flatten(items), toFolders(items)))).toEqual(show(items));
  });
  it("is only for the list by sections", () => {
    expect(canHaveFolders(["pinned", "threads", A])).toBe(true);
    expect(canHaveFolders(["pinned", "project:1", "threads"])).toBe(false);
    expect(canHaveFolders(["machine:1"])).toBe(false);
    expect(canHaveFolders([])).toBe(false);
  });
});

describe("moving", () => {
  const items = arrange(["pinned", A, B, "threads", C], { folders: [folder("x", A, B, D), folder("y")], order: ["pinned", "folder:x", "threads", C, "folder:y"] });
  it.each([
    ["into a folder, before a section", C, { folder: "x", before: B }, ["pinned", `x[${A} ${C} ${B}]`, "threads", "y[]"]],
    ["to the end of a folder", C, { folder: "x", before: null }, ["pinned", `x[${A} ${B} ${C}]`, "threads", "y[]"]],
    ["from one folder to another", A, { folder: "y", before: null }, ["pinned", `x[${B}]`, "threads", C, `y[${A}]`]],
    ["within its folder", A, { folder: "x", before: null }, ["pinned", `x[${B} ${A}]`, "threads", C, "y[]"]],
    ["out of a folder", B, { folder: null, before: "threads" }, ["pinned", `x[${A}]`, B, "threads", C, "y[]"]],
    ["to the very end", A, { folder: null, before: null }, ["pinned", `x[${B}]`, "threads", C, "y[]", A]],
    ["a folder with all in it", "folder:x", { folder: null, before: null }, ["pinned", "threads", C, "y[]", `x[${A} ${B}]`]],
    ["a folder before another", "folder:y", { folder: null, before: "folder:x" }, ["pinned", "y[]", `x[${A} ${B}]`, "threads", C]],
    ["nowhere, before itself", A, { folder: "x", before: A }, ["pinned", `x[${A} ${B}]`, "threads", C, "y[]"]],
  ])("%s", (_name, key, target, result) => expect(show(move(items, key, target))).toEqual(result));
  it("changes nothing in what it was given", () => {
    const before = show(items);
    move(items, A, { folder: "y", before: null });
    expect(show(items)).toEqual(before);
  });
  it("remembers sections of a folder that bb hides", () => expect(toFolders(items).folders[0].sections).toEqual([A, B, D]));
  it("takes a hidden section out as well", () => expect(toFolders(move(items, D, { folder: null, before: "threads" })).folders[0].sections).toEqual([A, B]));
  it("steps up and down, and stops at the ends", () => {
    expect(show(step(items, "folder:x", 1)).slice(0, 3)).toEqual(["pinned", "threads", `x[${A} ${B}]`]);
    expect(show(step(items, "folder:x", -1)).slice(0, 2)).toEqual([`x[${A} ${B}]`, "pinned"]);
    expect(show(step(items, "pinned", -1))).toEqual(show(items));
    expect(show(step(items, "folder:y", 1))).toEqual(show(items));
  });
  it("knows what comes next", () => {
    expect(nextOf(items, "folder:x")).toBe("threads");
    expect(nextOf(items, "folder:y")).toBeNull();
  });
});

describe("making and deleting", () => {
  const items = arrange(["pinned", A, "threads"], { folders: [folder("x", A)], order: [] });
  it("puts a new folder under the pinned threads", () => expect(add(items, folder("n")).map(keyOf)).toEqual(["pinned", "folder:n", "folder:x", "threads"]));
  it("puts it first when nothing is pinned", () => expect(add(["threads"], folder("n")).map(keyOf)).toEqual(["folder:n", "threads"]));
  it("puts it after the one it was asked for in", () => expect(add(items, folder("n"), "folder:x").map(keyOf)).toEqual(["pinned", "folder:x", "folder:n", "threads"]));
  it("leaves the sections of a deleted folder where they are", () => {
    expect(show(dissolve(items, "x"))).toEqual(["pinned", A, "threads"]);
    expect(toFolders(dissolve(items, "x")).folders).toEqual([]);
  });
});

describe("bb's own order", () => {
  it("takes the new one", () => expect(mergeOrder(["pinned", A, B, "threads"], ["pinned", B, A, "threads"])).toEqual(["pinned", B, A, "threads"]));
  it("leaves hidden groups in their places", () => expect(mergeOrder(["pinned", A, D, B, "threads"], [B, A, "threads"])).toEqual(["pinned", B, D, A, "threads"]));
  it("adds what it did not know", () => expect(mergeOrder([], ["pinned", A])).toEqual(["pinned", A]));
  it("drops doubles and names from older versions of bb", () => expect(mergeOrder(["pinned", "sections", A, A, "threads"], [A, "threads"])).toEqual(["pinned", A, "threads"]));
});
