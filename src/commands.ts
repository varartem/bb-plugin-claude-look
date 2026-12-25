import {
  experimental_showErrorToast as showErrorToast,
  useBbNavigate,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { createElement, useEffect, useRef } from "react";

/**
 * A Run button for shell commands where nothing else gives them one: in opened
 * Markdown files, and in messages whose code block does not name its language.
 * The command runs in a terminal of the thread, in the panel on the right.
 *
 * The theme announces a code block with a 1ms animation, so nothing here
 * watches the page.
 */
const SHOWN = "cl-code-shown";
const BLOCK = ".bg-surface-recessed";
const TOOLBAR = ":scope > [data-clipboard-ignore] > :last-child";
/** The inline-terminal plugin already runs these, right under the message. */
const HAS_RUN = "[data-inline-terminal-fence]";
/** For the theme: a block that can be run, and a nameless one that is commands. */
const RUNNABLE = "data-cl-run";
const COMMANDS = "data-cl-commands";

const PROMPT = /^\s*[$%]\s+/;
/** Words that open an English sentence as well are taken only with arguments no sentence has. */
const PROGRAM = new RegExp(
  "^(?:[A-Z_][A-Z0-9_]*=\\S*\\s+)*(?:sudo\\s+)?(?:" +
    "bb|git|gh|glab|npm|npx|pnpm|yarn|bun|bunx|node|deno|uvx?|pip3?|pipx|poetry|python3?|pytest|ruff|mypy|" +
    "docker|docker-compose|kubectl|helm|ssh|scp|rsync|curl|wget|brew|apt|apt-get|cd|ls|cp|mv|rm|mkdir|chmod|chown|" +
    "cat|grep|rg|sed|awk|jq|wc|echo|export|source|pwd|env|which|whoami|ps|lsof|pkill|df|du|ln|xargs|tar|unzip|dig|ping|" +
    "psql|pg_dump|redis-cli|sqlite3|celery|uvicorn|gunicorn|alembic|systemctl|launchctl|defaults|xcrun|xcodebuild|" +
    "cargo|rustup|bundle|gradle|mvn|sh|bash|zsh|claude|codex|" +
    "(?:~|\\.{1,2})?/[\\w./-]+|" +
    "(?:find|open|head|tail|touch|kill|go|sort|diff|tree)(?=\\s+[-./~$\"'\\d])|go(?=\\s+(?:run|test|build|mod|get)\\b)|make(?=\\s*[\\w-]*$)" +
    ")(?=\\s|$)",
);

/** Whether every line of a nameless block is a command, a comment or the rest of a command. */
export function areCommands(code: string): boolean {
  let isContinued = false;
  let found = 0;
  for (const raw of code.split("\n")) {
    const line = raw.replace(PROMPT, "").trim();
    if (!line || line.startsWith("#")) continue;
    if (!isContinued && !/^(?:\||&&)/.test(line)) {
      if (!PROGRAM.test(line) || /[^\s.][.:;,]$/.test(line)) return false;
      found += 1;
    }
    isContinued = /(?:\\|&&|\||<<\s*\S+)$/.test(line);
  }
  return found > 0;
}

/** In a transcript, with "$ " before the commands, the other lines are output. */
export function commandOf(code: string): string {
  const lines = code.trimEnd().split("\n");
  const prompted = lines.filter((line) => PROMPT.test(line));
  return (prompted.length > 0 ? prompted.map((line) => line.replace(PROMPT, "")) : lines).join("\n").trim();
}

const PROMPT_MAX_MS = 3_000;

/** Waits for the shell to have said something and gone quiet: its prompt. */
async function prompt(sdk: ReturnType<typeof useSdk>, terminalId: string) {
  const end = performance.now() + PROMPT_MAX_MS;
  let seen = 0;
  while (performance.now() < end) {
    const { chunks, nextSeq } = await sdk.terminals.output({ terminalId, tailBytes: 4096 });
    if (chunks.length > 0 && nextSeq === seen) return;
    seen = nextSeq;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

type Run = (command: string) => Promise<void>;
const runners = new Map<Element, Run>();

/** Of the threads side by side, the one this block is in: they share the nearest box. */
function runnerOf(block: Element): Run | undefined {
  for (let box = block.parentElement; box; box = box.parentElement) {
    for (const [place, run] of runners) if (box.contains(place)) return run;
  }
}

/**
 * Nothing to see: it stands in the header of a thread, which is there for as
 * long as the thread is, and lends its terminals to the code blocks below.
 */
export function CommandRunner({ threadId }: { threadId: string }) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const mark = place.current;
    if (!mark) return;
    const run: Run = async (command) => {
      try {
        const { id } = await sdk.terminals.create({
          scope: { kind: "thread", threadId },
          cols: 100,
          rows: 24,
          title: command.split("\n")[0].slice(0, 40),
        });
        await navigate.experimental_openTerminal({ terminalId: id });
        await prompt(sdk, id);
        const bytes = new TextEncoder().encode(`${command}\n`);
        await sdk.terminals.input({ terminalId: id, dataBase64: btoa(String.fromCharCode(...bytes)) });
      } catch (error) {
        showErrorToast({ error, fallbackMessage: "Couldn’t run the command" });
      }
    };
    runners.set(mark, run);
    return () => {
      runners.delete(mark);
    };
  }, [sdk, navigate, threadId]);
  return createElement("span", { ref: place, hidden: true });
}

function addRun(block: HTMLElement, code: HTMLElement) {
  const toolbar = block.querySelector(TOOLBAR);
  if (!toolbar || toolbar.querySelector(".cl-run")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cl-run";
  button.title = "Run in a terminal";
  button.ariaLabel = "Run in a terminal";
  // The theme draws bb's icons by name, this one included.
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" data-icon="Play" data-icon-root="" aria-hidden="true"><path/></svg>';
  button.onclick = () => void runnerOf(block)?.(commandOf(code.textContent ?? ""));
  toolbar.prepend(button);
  block.setAttribute(RUNNABLE, "");
}

function removeRun(block: Element) {
  block.querySelector(".cl-run")?.remove();
  block.removeAttribute(RUNNABLE);
  block.removeAttribute(COMMANDS);
}

function onCode(code: HTMLElement) {
  const block = code.closest<HTMLElement>(BLOCK);
  if (!block || block.closest(HAS_RUN)) return;
  if (/\blanguage-/.test(code.className)) return addRun(block, code);

  // A nameless block says what it is only by its text, which a message may
  // still be writing.
  const check = () => {
    if (!areCommands(code.textContent ?? "")) return removeRun(block);
    block.setAttribute(COMMANDS, "");
    addRun(block, code);
  };
  check();
  if (code.closest("[data-message-column]")) {
    new MutationObserver(check).observe(code, { childList: true, characterData: true, subtree: true });
  }
}

export function watchCommands(signal: AbortSignal): () => void {
  // Blocks that were on the page before the plugin have had their animation.
  for (const code of document.querySelectorAll<HTMLElement>("[data-markdown-preview] pre > code")) {
    if (getComputedStyle(code).animationName === SHOWN) onCode(code);
  }
  document.addEventListener(
    "animationstart",
    (event) => {
      if (event.animationName === SHOWN) onCode(event.target as HTMLElement);
    },
    { capture: true, signal },
  );
  return () => {
    for (const block of document.querySelectorAll(`[${RUNNABLE}]`)) removeRun(block);
  };
}
