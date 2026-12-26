import type { PluginSidebarThread as Thread } from "@get-bb/plugin-sdk/app";
import { describe, expect, it } from "vitest";
import { dayOf, firstOf, groupBy, isShown, ownersOf } from "../../src/thread-groups";

const thread = (id: string, more: Partial<Thread> = {}) => ({ id, parentThreadId: null, sectionId: null, isHidden: false, isArchived: false, ...more }) as Thread;

describe("the group of a thread", () => {
  it("is its section, or Threads", () => expect([...ownersOf([thread("a", { sectionId: "s" }), thread("b")])]).toEqual([["a", "section:s"], ["b", "threads"]]));
  it("is that of its family for a nested one, in any order", () => {
    const owners = ownersOf([thread("c", { parentThreadId: "b" }), thread("b", { parentThreadId: "a", sectionId: "other" }), thread("a", { sectionId: "s" })]);
    expect([...owners.values()]).toEqual(["section:s", "section:s", "section:s"]);
  });
  it("is its own when the parent is gone", () => expect(ownersOf([thread("a", { parentThreadId: "gone", sectionId: "s" })]).get("a")).toBe("section:s"));
  it("survives threads that are parents of each other", () => expect(ownersOf([thread("a", { parentThreadId: "b" }), thread("b", { parentThreadId: "a" })]).size).toBe(2));
});

describe("the day of a thread", () => {
  const now = new Date(2026, 2, 2, 12).getTime();
  it.each([
    [new Date(2026, 2, 2, 0, 1), "Today"],
    [new Date(2026, 2, 2, 23), "Today"],
    [new Date(2026, 2, 1, 23, 59), "Yesterday"],
    [new Date(2026, 1, 28), "28 February"],
    [new Date(2025, 11, 31), "31 December 2025"],
  ])("%s is %s", (time, name) => expect(dayOf(time.getTime(), now)).toBe(name));
});

describe("lists", () => {
  const threads = ["a", "b", "c", "d"].map((id) => thread(id, { sectionId: id < "c" ? "one" : "two" }));
  const groups = groupBy(threads, (item) => item.sectionId!);
  it("are grouped in the order they come", () => expect(groups.map(({ title, threads }) => [title, threads.map(({ id }) => id).join("")])).toEqual([["one", "ab"], ["two", "cd"]]));
  it.each([[0, []], [1, ["a"]], [3, ["ab", "c"]], [9, ["ab", "cd"]]])("of the first %i threads keep their titles", (limit, result) =>
    expect(firstOf(groups, limit).map(({ threads }) => threads.map(({ id }) => id).join(""))).toEqual(result));
  it("leave out archived threads and those of plugins", () => expect([thread("a"), thread("b", { isArchived: true }), thread("c", { isHidden: true })].filter(isShown).length).toBe(1));
});
