import { beforeEach, describe, expect, it, vi } from "vitest";

const LIST = [
  "What’s next, {name}?", "Ready to make things happen?", "Let’s make today count.", "What’s the big idea?", "Great things start here.", "What are we building today?",
  "Let’s dream bigger.", "What’s your next move?", "Make something great today.", "Where are we headed?", "Let’s make it happen.", "What’s possible today?",
  "Ready for something great?", "The day is yours, {name}.", "What’s on your mind?", "Let’s do something remarkable.", "Think big, {name}.", "What shall we explore today?",
  "Good things are ahead.", "Let’s get to the good stuff.", "What’s worth creating today?", "Today is full of possibilities.", "Let’s go further.", "What’s our next adventure?",
  "Something great awaits.", "Let’s see what’s possible.", "Where to, {name}?", "Ready to make a difference?", "The future starts now.", "What if we dream bigger?",
  "What if we think bigger?", "How big can we dream?", "What if we aim higher?", "Let’s imagine more.", "What’s the next big thing?", "Let’s think beyond.",
  "What if we could?", "What’s your wildest idea?", "Let’s make history.", "Why not dream bigger?", "What if anything were possible?", "Let’s challenge the ordinary.",
  "How far can we go?", "Let’s think the unthinkable.", "What if we change the game?", "Let’s be bold.", "What’s beyond the obvious?", "What if we go all in?",
  "Let’s build the future.", "What’s stopping us?", "What if we go further?", "Let’s redefine what’s possible.", "What’s never been done?", "Let’s dream without limits.",
  "What if we surprise ourselves?", "Let’s create what’s next.", "What’s the bigger picture?", "What if we make it real?", "Let’s go beyond expectations.", "Why not us, {name}?",
];

class FakeStorage {
  readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
}

/** The module as a window that has just been opened has it. */
async function openWindow() {
  vi.resetModules();
  vi.stubGlobal("sessionStorage", new FakeStorage());
  return import("../../src/greetings");
}

beforeEach(() => {
  vi.stubGlobal("localStorage", new FakeStorage());
});

describe("the list", () => {
  it("has the sixty lines that were asked for, and the one from before", async () => {
    const { GREETINGS } = await openWindow();
    expect(GREETINGS).toEqual(["What’s up next, {name}?", ...LIST]);
    expect(LIST).toHaveLength(60);
    expect(new Set(GREETINGS).size).toBe(61);
  });
  it("has nobody's name in it, only the place for one", async () => {
    const { GREETINGS } = await openWindow();
    expect(GREETINGS.filter((line) => line.includes("{name}"))).toHaveLength(6);
    // A name would stand after a comma at the end.
    for (const line of GREETINGS) expect(line).not.toMatch(/, (?!\{name\})\p{L}+[.?!]$/u);
  });
  it("has typographic quotes only", async () => {
    const { GREETINGS } = await openWindow();
    for (const line of GREETINGS) expect(line).not.toMatch(/['"]/);
  });
});

describe("draw", () => {
  /** Every line that can come up, by going through the whole range of the random number. */
  const all = async (name: string, before: string | null) => {
    const { draw } = await openWindow();
    return new Set(Array.from({ length: 6_100 }, (_, index) => draw(name, before, () => index / 6_100)));
  };
  it("without a name never takes a line that needs one", async () => {
    const lines = await all("", null);
    expect(lines.size).toBe(55);
    for (const line of lines) expect(line).not.toContain("{name}");
  });
  it("with a name can take every line", async () => expect((await all("Sam", null)).size).toBe(61));
  it("does not repeat the line before", async () => {
    const lines = await all("Sam", "Let’s be bold.");
    expect(lines.size).toBe(60);
    expect(lines).not.toContain("Let’s be bold.");
  });
  it("finds a line at both ends of the random number", async () => {
    const { draw } = await openWindow();
    for (const random of [0, 0.999_999_999]) expect(draw("", null, () => random)).toEqual(expect.any(String));
  });
});

describe("greet", () => {
  it.each([["nothing", ""], ["spaces", "   "], ["no setting", undefined], ["null", null], ["not a text", 5]])("with %s for a name uses no name, however often bb is opened", async (_what, name) => {
    for (let index = 0; index < 300; index += 1) {
      const { greet } = await openWindow();
      expect(greet(name)).not.toMatch(/\{name\}|undefined|null|, [.?]|,[.?]/);
    }
  });
  it("puts the given name in, without the spaces around it", async () => {
    for (const [name, line] of [["Sam", "Think big, Sam."], ["  Мария ", "Think big, Мария."], ["Jean-Luc O’Neil", "Think big, Jean-Luc O’Neil."], ["$& $1 $$", "Think big, $& $1 $$."]]) {
      const { greet } = await openWindow();
      sessionStorage.setItem("claude-look:greeting", "Think big, {name}.");
      expect(greet(name)).toBe(line);
    }
  });
  it("says the same for as long as the window is open", async () => {
    const { greet } = await openWindow();
    const line = greet("");
    for (let index = 0; index < 50; index += 1) expect(greet("")).toBe(line);
  });
  it("says the same after a reload", async () => {
    const { greet } = await openWindow();
    const line = greet("");
    vi.resetModules();
    const again = await import("../../src/greetings");
    expect(again.greet("")).toBe(line);
  });
  it("says something else each time bb is opened", async () => {
    let before = "";
    for (let index = 0; index < 200; index += 1) {
      const { greet } = await openWindow();
      const line = greet("");
      expect(line).not.toBe(before);
      before = line;
    }
  });
  it("in time says everything", async () => {
    const heard = new Set<string>();
    for (let index = 0; index < 1_500; index += 1) heard.add((await openWindow()).greet("Sam"));
    expect(heard.size).toBe(61);
  });
  it("follows a new name, and draws anew when the name is taken away", async () => {
    const { greet } = await openWindow();
    sessionStorage.setItem("claude-look:greeting", "Where to, {name}?");
    expect(greet("Sam")).toBe("Where to, Sam?");
    expect(greet("Maria")).toBe("Where to, Maria?");
    expect(greet("")).not.toMatch(/Where to|Maria/);
  });
  it("does not change when a name is given later", async () => {
    const { greet } = await openWindow();
    const line = greet("");
    expect(greet("Sam")).toBe(line);
  });
  it("works without a storage", async () => {
    vi.resetModules();
    const closed = { getItem: () => { throw new Error("closed"); }, setItem: () => { throw new Error("closed"); } };
    vi.stubGlobal("sessionStorage", closed);
    vi.stubGlobal("localStorage", closed);
    const { greet } = await import("../../src/greetings");
    const line = greet("");
    expect(line).not.toBe("");
    expect(greet("")).toBe(line);
  });
});
