/**
 * The lines the New thread screen greets with. One is drawn when bb opens and
 * stays until its window is closed. The lines with {name} are only for those
 * who gave their name in the settings of the plugin.
 */
export const GREETINGS: readonly string[] = [
  "What’s up next, {name}?",
  "What’s next, {name}?",
  "Ready to make things happen?",
  "Let’s make today count.",
  "What’s the big idea?",
  "Great things start here.",
  "What are we building today?",
  "Let’s dream bigger.",
  "What’s your next move?",
  "Make something great today.",
  "Where are we headed?",
  "Let’s make it happen.",
  "What’s possible today?",
  "Ready for something great?",
  "The day is yours, {name}.",
  "What’s on your mind?",
  "Let’s do something remarkable.",
  "Think big, {name}.",
  "What shall we explore today?",
  "Good things are ahead.",
  "Let’s get to the good stuff.",
  "What’s worth creating today?",
  "Today is full of possibilities.",
  "Let’s go further.",
  "What’s our next adventure?",
  "Something great awaits.",
  "Let’s see what’s possible.",
  "Where to, {name}?",
  "Ready to make a difference?",
  "The future starts now.",
  "What if we dream bigger?",
  "What if we think bigger?",
  "How big can we dream?",
  "What if we aim higher?",
  "Let’s imagine more.",
  "What’s the next big thing?",
  "Let’s think beyond.",
  "What if we could?",
  "What’s your wildest idea?",
  "Let’s make history.",
  "Why not dream bigger?",
  "What if anything were possible?",
  "Let’s challenge the ordinary.",
  "How far can we go?",
  "Let’s think the unthinkable.",
  "What if we change the game?",
  "Let’s be bold.",
  "What’s beyond the obvious?",
  "What if we go all in?",
  "Let’s build the future.",
  "What’s stopping us?",
  "What if we go further?",
  "Let’s redefine what’s possible.",
  "What’s never been done?",
  "Let’s dream without limits.",
  "What if we surprise ourselves?",
  "Let’s create what’s next.",
  "What’s the bigger picture?",
  "What if we make it real?",
  "Let’s go beyond expectations.",
  "Why not us, {name}?",
];

const NAME = "{name}";
/** Lives as long as the window: through a reload, but not through closing bb. */
const CURRENT = "claude-look:greeting";
/** Outlives it, so that bb does not open twice in a row with the same line. */
const LAST = "claude-look:last-greeting";

const isFor = (line: string, name: string) => name !== "" || !line.includes(NAME);

/** A line for this name, other than the one before. */
export function draw(name: string, before: string | null, random = Math.random): string {
  const lines = GREETINGS.filter((line) => isFor(line, name) && line !== before);
  return lines[Math.floor(random() * lines.length)];
}

/** Without a storage, as in a private window, the line lasts until a reload. */
const memory = new Map<string, string>();
function recall(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}
function keep(storage: () => Storage, key: string, line: string) {
  memory.set(key, line);
  try {
    storage().setItem(key, line);
  } catch {
    // The memory has it.
  }
}

/** What this window greets with. Asked again it says the same, with the name of the moment. */
export function greet(givenName: unknown): string {
  const name = typeof givenName === "string" ? givenName.trim() : "";
  let line = recall(() => sessionStorage, CURRENT);
  // Drawn anew only when it can no longer be used: the name was taken away, or the list has changed.
  if (line === null || !GREETINGS.includes(line) || !isFor(line, name)) {
    line = draw(name, recall(() => localStorage, LAST));
    keep(() => sessionStorage, CURRENT, line);
    keep(() => localStorage, LAST, line);
  }
  // A function, since in a plain replacement “$&” and the like have a meaning.
  return line.replace(NAME, () => name);
}
