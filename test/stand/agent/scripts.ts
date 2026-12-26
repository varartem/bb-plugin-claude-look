import type { DeltaPresentation, ThreadDelta } from "@get-bb/plugin-sdk/provider-bridge";

/** Events to send, a pause in ms, a question to the user, or work that never ends by itself. */
export type Step = ThreadDelta[] | number | "ask" | "ask-three" | "hold";
type Key = (name: string) => string;
interface Script {
  steps: Step[];
  /** Tokens in the context afterwards. */
  used: number;
  window?: number;
}

const look = (pending: string, completed: string, glyph: string, title?: string): DeltaPresentation => ({
  label: { pending, completed },
  icon: { glyph },
  ...(title ? { title } : {}),
});

function step(id: string, item: object, presentation: DeltaPresentation, closed: object = {}, close: object = {}): ThreadDelta[] {
  return [
    { kind: "item.open", key: { providerItemId: id }, item, presentation },
    { kind: "item.close", key: { providerItemId: id }, status: "completed", item: { ...item, ...closed }, presentation, ...close },
  ] as ThreadDelta[];
}

const command = (id: string, line: string, output: string, exitCode = 0) =>
  step(id, { type: "command", command: line, cwd: "/work" }, look("Running command", "Ran command", "Terminal", line), { aggregatedOutput: output, exitCode, durationMs: 40 }, { exitCode, aggregatedOutput: output });
const read = (id: string, path: string) => step(id, { type: "fileRead", path }, look("Reading file", "Read file", "FileText", path));
const search = (id: string, query: string) => step(id, { type: "search", mode: "content", query }, look("Searching files", "Searched files", "Search", query));
const edit = (id: string, path: string) =>
  step(id, { type: "fileChange", changes: [{ path, kind: "update", diff: "@@ -1,3 +1,3 @@\n import re\n-TIMEOUT = 5\n+TIMEOUT = 30\n \n" }] }, look("Editing file", "Edited file", "Edit", path));

const say = (id: string, text: string): ThreadDelta[] =>
  [
    { kind: "item.open", key: { providerItemId: id }, item: { type: "agentMessage", text: "" } },
    { kind: "item.textDelta", key: { providerItemId: id }, channel: "agentMessage", text },
    { kind: "item.textClose", key: { providerItemId: id }, channel: "agentMessage", text },
  ] as ThreadDelta[];

const think = (id: string, text: string): ThreadDelta[] =>
  [
    { kind: "item.open", key: { providerItemId: id }, item: { type: "reasoning", summary: [], content: [] } },
    { kind: "item.textDelta", key: { providerItemId: id }, channel: "reasoningSummary", text },
    { kind: "item.textClose", key: { providerItemId: id }, channel: "reasoningSummary", text },
  ] as ThreadDelta[];

/** A helper's turn, inside the turn of the agent. */
function delegate(id: string, label: string, inner: (turn: object, key: Key) => ThreadDelta[]): ThreadDelta[] {
  const turn = `${id}-turn`;
  const item = { type: "delegation", childRef: `${id}-child`, label, background: false };
  const presentation = look("Running agent", "Ran agent", "UserRound", label);
  return [
    { kind: "item.open", key: { providerItemId: id }, item, presentation },
    { kind: "turn.open", providerTurnId: turn, parentRef: id },
    ...inner({ providerTurnId: turn }, (name) => `${id}-${name}`).map((delta) => {
      const { key } = delta as { key?: object };
      return { ...delta, providerTurnId: turn, ...(key ? { key: { ...key, parentRef: id } } : {}) } as ThreadDelta;
    }),
    { kind: "turn.boundary", status: "completed", providerTurnId: turn },
    { kind: "item.close", key: { providerItemId: id }, status: "completed", item: { ...item, summary: "Two tests share a port." }, presentation },
  ] as ThreadDelta[];
}

/** Long enough for bb to say "Worked for 2s" every time. */
const WORK_MS = 2_400;

export const MARKDOWN = `The checkout test fails because **two workers share one port**. I moved the port into a fixture, see \`conftest.py\` and [the guide](docs/guide.md) or [the pytest site](https://docs.pytest.org).

A second paragraph, long enough to wrap on any screen: every worker now asks the system for a free port, keeps it for the whole session and gives it back at the end, so parallel runs no longer meet on the same number and the retries that hid the problem can go.

# First heading

## Second heading

### Third heading

#### Fourth heading

- A dot on the first level
- Another one
  - A ring on the second level
  - And its neighbour
- The last dot

1. First
2. Second
3. Third
4. Fourth
5. Fifth
6. Sixth
7. Seventh
8. Eighth
9. Ninth
10. Tenth, with two digits

- [x] Move the port into a fixture
- [ ] Remove the retries

> A quote that says ports are shared by everyone on the machine.

| Test | Before | After |
| --- | --- | --- |
| \`test_checkout\` | flaky | stable |
| \`test_refund\` | 4.2 s | 1.1 s |

| Name | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| antidisestablishmentarianism | incomprehensibilities | counterrevolutionaries | uncharacteristically | internationalization | telecommunications | misrepresentation | interdisciplinary | compartmentalization |

\`\`\`python
def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]  # the system picks one, and this comment is long enough to run past the edge of the block
\`\`\`

\`\`\`json
{ "workers": 4, "retries": 0 }
\`\`\`

\`\`\`
workers: 4
retries: none
\`\`\``;

export const COMMANDS = `Run it like this:

\`\`\`bash
npm test
\`\`\`

\`\`\`bash
CI=1 pytest tests/checkout --maxfail=1 -k "not slow" --durations=10 --junitxml=reports/checkout.xml --cov=shop --cov-report=term-missing --cov-fail-under=90
\`\`\`

\`\`\`sh
# start the database first
docker compose up -d
git commit -m "Give every worker its own port"
\`\`\`

\`\`\`
git status
git push origin main
\`\`\`

\`\`\`console
$ echo hello
hello
\`\`\`

\`\`\`
This is only a note.
It has two lines.
\`\`\`

\`\`\`python
print("not a shell command")
\`\`\``;

/** For the pictures in the README and in the store. */
export const SHOWCASE = `The test fails because **two workers share one port**. Each of them starts the payment server on 8080, and whoever is second gets the answers of the first.

I moved the port into a fixture in \`conftest.py\`: every worker now asks the system for a free one and keeps it for the whole session. The retries that hid the problem are gone.

| Test | Before | After |
| --- | --- | --- |
| \`test_checkout\` | fails 1 in 6 | stable in 50 runs |
| \`test_refund\` | 4.2 s | 1.1 s |

To see for yourself:

\`\`\`bash
pytest tests/checkout -n 4 --count 50
\`\`\`

> Two more suites start servers of their own. They were lucky so far.

Next I would:

1. Move their ports into the same fixture
2. Drop the \`flaky\` marks from all three`;

/** As long as reports are: it begins with the outcome, and goes on for several screens. */
export const REPORT = `**No blockers.** Two small remarks: old orders may still be [announced as new](docs/guide.md), and a comment in \`orders.py\` says more than is true.

${["The problem", "What was done", "How it was checked", "What was not checked"].map((title) => `### ${title}\n\n${"Orders that were copied from the old shop have no record of their first sale, so they looked new to the robot. ".repeat(9)}`).join("\n\n")}`;

const FIXED = "**Both remarks are fixed.** Orders from the old shop are no longer announced, and the comment says what the code does. All 24 tests pass.";

const steps = (key: Key): ThreadDelta[] => [
  ...think(key("think"), "**Looking for the shared state**\n\nThe test passes alone and fails in parallel, so something is shared."),
  ...command(key("run"), "pytest tests/checkout -n 4", "1 failed, 23 passed in 4.21s\n", 1),
  ...read(key("read"), "/work/tests/conftest.py"),
  ...search(key("search"), "PORT ="),
  ...edit(key("edit"), "/work/tests/conftest.py"),
  ...delegate(key("agent"), "Check the other suites", (_turn, inner) => [
    ...command(inner("run"), "pytest tests/refund -n 4", "12 passed\n"),
    ...read(inner("read"), "/work/tests/refund/conftest.py"),
    ...say(inner("say"), "Two tests share a port."),
  ]),
  ...command(key("again"), "pytest tests/checkout -n 4", "24 passed in 1.08s\n"),
];

const LONG_WORK = 260;

/** The answer to a message, by how the message starts. */
export function scriptFor(text: string, key: Key, env: Record<string, string>): Script {
  const starts = (words: string) => text.trimStart().startsWith(words);
  if (starts("Fix the flaky")) return { steps: [steps(key), WORK_MS, say(key("say"), MARKDOWN)], used: 84_000 };
  if (starts("Show the commands")) return { steps: [say(key("say"), COMMANDS)], used: 31_000 };
  if (starts("Work for long")) {
    const many = Array.from({ length: LONG_WORK }, (_, index) => command(key(`c${index}`), `echo step ${index + 1}`, `step ${index + 1}\n`)).flat();
    return { steps: [many, WORK_MS, say(key("say"), "All steps are done.")], used: 120_000 };
  }
  if (starts("Keep working")) return { steps: [steps(key), "hold"], used: 52_000 };
  if (starts("Memory grows")) return { steps: [say(key("say"), "It grows by the same amount with every order, so something keeps them. I am comparing two snapshots of the heap."), [...command(key("run"), "python heap.py --compare before after", "Order: +10000\n"), ...read(key("read"), "/work/shop/events.py"), ...search(key("search"), "listeners"), ...edit(key("edit"), "/work/shop/events.py")], "hold"], used: 52_000 };
  if (starts("Think for long")) return { steps: [say(key("say"), "Let me see."), think(key("think"), "**Weighing two ways**\n\nBoth would work.").slice(0, 2), "hold"], used: 7_000 };
  if (starts("Ask three things")) return { steps: ["ask-three", say(key("say"), "Then I know enough.")], used: 9_000 };
  if (starts("Ask me")) return { steps: ["ask", say(key("say"), "Then PostgreSQL it is.")], used: 9_000 };
  if (starts("Which effort")) return { steps: [say(key("say"), `effort: ${env.CLAUDE_CODE_EFFORT_LEVEL ?? "unset"}`)], used: 5_000 };
  // Those of one parent end one after another, so that bb tells of them in the same order every time.
  if (starts("Fix the remarks")) return { steps: [edit(key("edit"), "/work/shop/orders.py"), WORK_MS + 900, say(key("say"), FIXED)], used: 30_000 };
  if (starts("Review")) return { steps: [read(key("read"), "/work/shop/orders.py"), starts("Review last") ? WORK_MS + 900 : WORK_MS, say(key("say"), REPORT)], used: 40_000 };
  if (starts("Break off")) return { steps: [WORK_MS + 450, [{ kind: "provider.error", message: "The quota of the provider is used up until 21:40.", settlesTurn: true } as ThreadDelta]], used: 5_000 };
  if (starts("Why is the checkout test flaky")) return { steps: [steps(key), WORK_MS, say(key("say"), SHOWCASE)], used: 84_000 };
  if (starts("Is port 8080 free")) return { steps: [say(key("say"), "It should be, now that every worker asks the system for a port of its own. Have a look yourself:\n\n```bash\nlsof -i :8080 || echo \"nobody listens on port 8080\"\n```\n\nIf something turns up, stop it and run the suite again:\n\n```bash\npytest tests/checkout -n 4 --durations=5\n```")], used: 21_000 };
  if (starts("Send events about orders")) return { steps: [say(key("say"), "Before I write the migration, three things are yours to decide."), "ask-three"], used: 32_000 };
  if (starts("Get the release reviewed")) return { steps: [say(key("say"), "Three are on it: two reviewers and a developer for the remarks. I will come back when they are done.")], used: 26_000 };
  // What came of a command that was run from the chat.
  if (starts("[inline-terminal]") && text.includes(":8080")) return { steps: [say(key("say"), "Port 8080 is free, so the two workers no longer meet there. You can run the whole suite.")], used: 22_000 };
  if (starts("[inline-terminal]")) return { steps: [say(key("say"), `The command ended with ${/Exit code: (\d+)/.exec(text)?.[1]} and said “${/Output:\n`+\n([\s\S]*?)\n`+$/.exec(text)?.[1]}”.`)], used: 6_000 };
  if (starts("Give me a command")) return { steps: [say(key("say"), "Here it is:\n\n```bash\necho one; echo two\n```\n\n```bash\nread name; echo \"hi $name\"; exit 3\n```")], used: 6_000 };
  // What bb tells a thread whose child has finished.
  if (starts("[bb system]")) return { steps: [command(key("run"), "git log --oneline -3", "62d910a Start\n"), WORK_MS, say(key("say"), "Everybody is done, and **nothing blocks the release**.\n\n- One small remark is left\n- The tests are green")], used: 21_000 };
  if (starts("Fail")) {
    return { steps: [[{ kind: "provider.error", message: "The connection was lost.", settlesTurn: true } as ThreadDelta]], used: 5_000 };
  }
  if (starts("Fill the context")) {
    const share = Number(/\d+/.exec(text)?.[0] ?? 50);
    return { steps: [say(key("say"), `The context is ${share}% full.`)], used: share * 2_000 };
  }
  if (starts("Show a page")) {
    return { steps: [say(key("say"), 'Here is the chart:\n\n```inline-vis\n<!doctype html><body style="margin:0"><div id="page" style="height:120px;background:#ddd"></div></body>\n```\n\nThat is all.')], used: 8_000 };
  }
  if (starts("Stream slowly")) {
    const id = key("say");
    const parts = ["Two commands:\n\n", "```\n", "git status\n", "git push\n", "git log\n"];
    const end = "and then some prose follows.\n```\n";
    const delta = (text: string) => [{ kind: "item.textDelta", key: { providerItemId: id }, channel: "agentMessage", text }] as ThreadDelta[];
    return {
      steps: [
        [{ kind: "item.open", key: { providerItemId: id }, item: { type: "agentMessage", text: "" } }] as ThreadDelta[],
        ...parts.flatMap((part) => [delta(part), 200]),
        1_500,
        delta(end),
        [{ kind: "item.textClose", key: { providerItemId: id }, channel: "agentMessage", text: parts.join("") + end }] as ThreadDelta[],
      ],
      used: 6_000,
    };
  }
  return { steps: [say(key("say"), "Done.")], used: 4_000 };
}
