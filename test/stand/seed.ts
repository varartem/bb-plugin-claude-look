import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lendToolchain, ROOT, startBb, type Bb } from "./bb.ts";
import { copyPlugin, writeAgent } from "./install.ts";

/** What the stand greets with, instead of a line drawn at random. */
export const GREETING = "What’s up next?";

/** Everything the tests look at, made once and then copied for every worker. */
export interface Stand {
  dir: string;
  project: string;
  threads: Record<ThreadName, string>;
  sections: { work: string; empty: string };
  /** Plugins of others that were at hand; their tests are skipped without them. */
  plugins: { composer: boolean; terminal: boolean };
}
export type ThreadName =
  | "rich" | "commands" | "long" | "short" | "image" | "codex" | "page" | "ultracode" | "full"
  | "running" | "waiting" | "failed" | "pinned" | "section"
  | "parent" | "child" | "grandchild" | "deepest" | "sibling" | "filling"
  | "lead" | "team";

const GUIDE = `# Ports in tests

How the suites share a machine, see [the runner](https://docs.pytest.org) and \`conftest.py\`.

## Why ports

Every worker needs one of its own. ${"A long line of text shows how wide the page is. ".repeat(6)}

- One worker, one port
- No fixed numbers

## How to run

\`\`\`bash
pytest tests/checkout -n 4
\`\`\`

\`\`\`
git status
\`\`\`

### In parallel

| Flag | Meaning |
| --- | --- |
| \`-n 4\` | four workers |

### One by one

${"Reading takes room, so the page has to scroll. ".repeat(40)}

## When it fails

> Look for a second process first.

${"And the last part is long as well. ".repeat(40)}

## Further reading

The end.
`;

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAHgAAABQCAIAAABd+SbeAAAAcElEQVR42u3QMQEAAAjDMMC/52ECvlRA00nqs3m9BKCBBhpooIEGGmiggQYaaKCBBhpooIEGGmiggQYaaKCBBhpooIEGGmiggQYaaKCBBhpooIEGGmiggQYaaKCBBhpooIEGGmiggQYaaKCBBhr4WcTqA50P6E8UAAAAAElFTkSuQmCC",
  "base64",
);

/** A plugin of someone else: from the folder next to this one, or from the user's own bb. */
export function findPlugin(name: string): string | null {
  const sibling = resolve(ROOT, "..", name);
  for (const place of [process.env[`CL_${name.replace("bb-plugin-", "").replaceAll("-", "_").toUpperCase()}`], sibling]) {
    if (place && existsSync(join(place, "package.json")) && existsSync(join(place, "node_modules"))) return place;
  }
  const cache = join(homedir(), ".bb/plugins/cache/git/github.com");
  if (!existsSync(cache)) return null;
  for (const owner of readdirSync(cache)) {
    const versions = join(cache, owner, name);
    if (!existsSync(versions)) continue;
    const version = readdirSync(versions).find((item) => existsSync(join(versions, item, "package.json")));
    if (version) return join(versions, version);
  }
  return null;
}

function writeProject(root: string) {
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs/guide.md"), GUIDE);
  writeFileSync(join(root, "docs/short.md"), "# Short\n\nTwo headings only.\n\n## Second\n\nNo outline here.\n");
  writeFileSync(join(root, "docs/many.md"), `# Many\n\n${Array.from({ length: 14 }, (_, index) => `## Part ${index + 1}\n\nText.\n\n### Detail A\n\nText.\n\n### Detail B\n\nText.\n`).join("\n")}`);
  writeFileSync(join(root, "app.py"), "import socket\n\n\ndef free_port() -> int:\n    with socket.socket() as probe:\n        probe.bind((\"127.0.0.1\", 0))\n        return probe.getsockname()[1]\n");
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Stand", "-c", "user.email=stand@example.com", ...args], { cwd: root, stdio: "ignore" });
  git("init", "-b", "main");
  git("add", ".");
  git("commit", "-m", "Start");
}

export async function seed(dir: string, plugin = ROOT): Promise<Stand> {
  rmSync(dir, { recursive: true, force: true });
  lendToolchain(dir);
  const root = join(dir, "shop");
  writeProject(root);
  const bb = await startBb(dir);
  try {
    return await fill(bb, root, plugin);
  } finally {
    await bb.stop();
  }
}

async function fill(bb: Bb, root: string, plugin: string): Promise<Stand> {
  const { sdk, cli, dir } = bb;
  for (const pluginId of ["provider-claude-code", "provider-codex", "provider-pi", "provider-acp", "bb-account", "bb--github-star"]) {
    await sdk.plugins.disable({ pluginId });
  }
  // Off in a new bb. It asks the questions that have previews.
  await sdk.plugins.enable({ pluginId: "ask-user-question" });
  const install = (path: string) => cli("plugin", "install", path, "--yes");
  install(writeAgent(dir, "claude"));
  install(writeAgent(dir, "codex"));
  install(copyPlugin(dir, plugin));
  // Others are installed and switched off; a test switches on the one it is about.
  const others = { composer: "markdown-composer", terminal: "inline-terminal" } as const;
  const plugins = { composer: false, terminal: false };
  for (const [key, id] of Object.entries(others) as [keyof typeof others, string][]) {
    const place = findPlugin(`bb-plugin-${id}`);
    if (!place) continue;
    install(copyPlugin(dir, place));
    await sdk.plugins.disable({ pluginId: id });
    plugins[key] = true;
  }
  // The same in every run; the tests of the greeting take it away.
  cli("plugin", "config", "claude-look", "set", "greeting", GREETING);
  cli("settings", "ui", "set", "sidebar.chronologicalSort", "created");
  cli("settings", "ui", "set", "threadContextCard.pinned", "false");
  // "Worked for…", as the user has it.
  cli("settings", "completed-turns", "claude-code", "collapse");

  const [machine] = await sdk.hosts.list();
  const project = (JSON.parse(cli("project", "create", "--name", "Shop", "--root", root, "--machine", machine.id, "--json")) as { id: string }).id;
  const section = (name: string) => (JSON.parse(cli("thread", "section", "create", name, "--json")) as { id: string }).id;
  const sections = { work: section("Work"), empty: section("Later") };

  type Options = { provider?: "claude-code" | "codex"; model?: string; level?: string; tier?: string; parent?: ThreadName; section?: string; pinned?: boolean; image?: boolean; settles?: boolean };
  const threads = {} as Stand["threads"];
  const settling: Promise<unknown>[] = [];
  const picture = join(dir, "picture.png");
  writeFileSync(picture, PIXEL);
  const add = async (name: ThreadName, title: string, prompt: string, options: Options = {}) => {
    const { provider = "claude-code", model = provider === "codex" ? "astra" : "opus", level = "high", tier, parent, settles = true } = options;
    const args = ["thread", "spawn", "--project", project, "--environment", root, "--machine", machine.id, "--provider", provider, "--model", model, "--reasoning-level", level, "--title", title, "--prompt", prompt, "--json"];
    if (tier) args.push("--service-tier", tier);
    if (parent) args.push("--parent-thread", threads[parent], "--parent-notifications", "off");
    if (options.section) args.push("--section", options.section);
    if (options.pinned) args.push("--pinned");
    if (options.image) args.push("--image", picture);
    threads[name] = (JSON.parse(cli(...args)) as { id: string }).id;
    if (settles) settling.push(sdk.threads.wait({ threadId: threads[name], status: "idle", timeoutMs: 20_000 }));
  };
  // The first is the oldest, so it ends up at the bottom of the list.
  await add("filling", "Read half of the books", "Fill the context to 85%");
  await add("full", "Read the whole repository", "Fill the context to 96%");
  await add("page", "Draw the test times", "Show a page");
  await add("ultracode", "Rewrite the runner", "Which effort is this?", { level: "ultracode" });
  await add("short", "Say it is done", "ok");
  await add("image", "Look at the screenshot", "What is wrong here?", { image: true });
  await add("codex", "Compare the two runners", "Compare them", { provider: "codex", tier: "fast" });
  await add("failed", "Reach the staging server", "Fail", { settles: false });
  await add("long", "Migrate every suite", "Work for long");
  await add("commands", "How to run the checks", "Show the commands");
  // Four levels are the most bb allows.
  await add("parent", "Split the release", "Plan the release");
  await add("child", "Release the backend", "Do the backend", { parent: "parent" });
  await add("grandchild", "Write the migration", "Write the migration", { parent: "child" });
  await add("deepest", "Check the migration", "Check it", { parent: "grandchild" });
  await add("sibling", "Release the frontend", "Do the frontend", { parent: "parent" });
  await add("section", "Update the changelog", "Update it", { section: sections.work });
  await add("pinned", "Things to remember", "Remember this", { pinned: true });
  await add("waiting", "Choose a database", "Ask me", { settles: false });
  await add("running", "Search for the leak", "Keep working", { settles: false });
  await add("rich", "Fix the flaky checkout test", "Fix the flaky checkout test. Start with `conftest.py` and explain **why** it fails.");
  // Two whose children have finished: one child, and three at once. Hidden, so that the sidebar stays as it is.
  const hidden = (title: string, prompt: string, parentThreadId?: string) =>
    sdk.threads.spawn({ projectId: project, environment: { type: "project-default" }, providerId: "claude-code", model: "opus", reasoningLevel: "high", title, prompt, visibility: "hidden", ...(parentThreadId ? { parentThreadId } : {}) } as never) as Promise<{ id: string }>;
  const family = async (title: string, children: [string, string][]) => {
    const { id } = await hidden(title, "ok");
    await sdk.threads.wait({ threadId: id, status: "idle", timeoutMs: 20_000 });
    await Promise.all(children.map(([name, prompt]) => hidden(name, prompt, id)));
    for (let tries = 0; ; tries += 1) {
      const { rows } = await sdk.threads.timeline({ threadId: id });
      const last = rows.at(-1);
      if (last?.kind === "conversation" && last.role === "assistant" && rows.some((row) => row.kind === "conversation" && row.role === "user" && row.initiator === "system")) return id;
      if (tries > 100) throw new Error(`${title} was not told of its children`);
      await new Promise((done) => setTimeout(done, 200));
    }
  };
  const families = Promise.all([family("Lead a review", [["Reviewer 1", "Review it"]]), family("Lead a team", [["Reviewer 1", "Review it"], ["Reviewer 2", "Break off"], ["Developer", "Review last"]])]);
  [threads.lead, threads.team] = await families;
  await Promise.all(settling);
  // Opening an unread thread marks it read, and later pictures would differ. One stays unread.
  for (const [name, threadId] of Object.entries(threads)) if (name !== "pinned") await sdk.threads.markRead({ threadId });
  return { dir, project, threads, sections, plugins };
}
