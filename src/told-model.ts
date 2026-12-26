/**
 * What bb tells a thread about its children, taken apart. bb writes it for the
 * agent, so names, outcomes and reasons are partly in fields and partly in the
 * text. Nothing here knows of the page.
 */
export type Outcome = "completed" | "failed" | "interrupted" | "waiting";
export interface Told {
  threadId: string;
  name: string;
  outcome: Outcome;
  /** What it ended with, if bb told it at once. Of several threads it tells the reasons only. */
  text: string | null;
}

/** The fields of bb's timeline rows that matter here. */
export interface Row {
  id: string;
  kind: string;
  role?: string;
  turnId: string | null;
  text?: string;
  createdAt: number;
  startedAt: number;
  completedAt?: number | null;
  messageSeq?: number;
}
export interface Notice extends Row {
  mentions?: readonly { start: number; end: number; resource: { kind: string; threadId?: string; label?: string } }[];
  systemMessageKind?: string;
  systemMessageSubject?: { kind: string; threadId?: string; threadName?: string; outcomes?: readonly { threadId: string; status: string }[] } | null;
}

const GUIDANCE = /\s*(?:Review the thread before deciding next steps\.|Review the blocker\.[\s\S]*|Threads with a workflow still running[\s\S]*)\s*$/;
const OUTCOMES: Record<string, Outcome> = { "child-completed": "completed", "child-failed": "failed", "child-interrupted": "interrupted", "child-needs-attention": "waiting" };

const sentence = (text: string) => {
  const clean = text.replace(/\s+/g, " ").trim().replace(/\.{2}$/, ".");
  return clean && clean[0].toUpperCase() + clean.slice(1);
};

/** Behind the name of the thread: " completed:\n\n…", " failed: why.", " was interrupted because …", " needs help.\n…". */
function textOf(rest: string, outcome: Outcome): string | null {
  const body = rest.replace(/\n- $/, "").replace(GUIDANCE, "").trim();
  if (outcome === "completed") return /^completed[^\n]*:\n+([\s\S]+)$/.exec(body)?.[1].trim() ?? null;
  if (outcome === "failed") return sentence(body.replace(/^failed(?::\s*|\.?$)/, "")) || "It did not say why.";
  if (outcome === "interrupted") return sentence(body.replace(/^was /, "")) || "Interrupted.";
  return sentence(body.replace(/^needs help\.\s*/, "")) || "It waits for an answer.";
}

/** Whom a message of bb is about, in its order. Empty if it is about something else. */
export function toldOf({ text = "", mentions = [], systemMessageKind = "", systemMessageSubject: subject }: Notice): Told[] {
  const statuses = new Map(subject?.outcomes?.map(({ threadId, status }) => [threadId, status]));
  const threads = mentions.filter(({ resource }) => resource.kind === "thread" && resource.threadId);
  // A report has mentions of its own. The first is always the thread itself.
  const about = systemMessageKind === "child-outcome-batch" ? threads.filter(({ resource }) => statuses.has(resource.threadId!)) : systemMessageKind in OUTCOMES ? threads.slice(0, 1) : [];
  return about.map(({ end, resource }, index) => {
    const outcome = OUTCOMES[systemMessageKind] ?? (statuses.get(resource.threadId!) as Outcome);
    const rest = text.slice(end, about[index + 1]?.start);
    return { threadId: resource.threadId!, name: subject?.threadName ?? resource.label ?? "Thread", outcome, text: textOf(rest, outcome) };
  });
}

const EXCERPT = 420;

/** What a report begins with, as plain words and enough for two lines: all up to its next heading. Headings themselves are left out if anything else is there. */
export function excerpt(markdown: string): string {
  const lines = markdown
    .slice(0, 6_000)
    .replace(/```[\s\S]*?(?:```|$)/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^(?:[-*_]\s*){3,}$/.test(line) && !/^\|?[\s:|-]+\|[\s:|-]*$/.test(line));
  const isHeading = (line: string) => /^#{1,6}\s/.test(line);
  const from = lines.findIndex((line) => !isHeading(line));
  const until = lines.findIndex((line, index) => index > from && isHeading(line));
  return (from < 0 ? lines : lines.slice(from, until < 0 ? undefined : until))
    .map((line) =>
      line
        .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?)+/, "")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/<\/?[a-z][^>]*>/gi, "")
        .replace(/`([^`]*)`/g, "$1")
        .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
        .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,:;!?]|$)/g, "$1$2")
        .replace(/^\||\|$/g, "")
        .replace(/\s*\|\s*/g, ", ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join(" ")
    .slice(0, EXCERPT)
    .trim();
}

export interface Work {
  text: string;
  /** Where the thread is opened. Null if it did not get to an answer. */
  messageSeq: number | null;
  ms: number | null;
}

/**
 * The answer a thread gave before bb told of it, and how long it took. The
 * thread may have gone on since, so it is not simply the last one: the same
 * words are looked for first, then the time. Undefined if it is in none of
 * these rows, which are in their order.
 */
export function workOf(rows: readonly Row[], at: number, told: Pick<Told, "outcome" | "text">): Work | undefined {
  const before = rows.filter((row) => row.createdAt <= at);
  const answers = before.filter((row) => row.kind === "conversation" && row.role === "assistant" && row.text);
  const start = told.text?.slice(0, 200);
  const same = told.outcome === "completed" && start ? answers.findLast((row) => row.text!.trim().startsWith(start)) : undefined;
  const answer = same ?? answers.at(-1);
  const isDone = told.outcome === "completed";
  if (isDone && !answer) return;
  const last = isDone ? answer! : before.at(-1);
  if (!last) return;
  const index = before.lastIndexOf(last);
  const asked = before.findLast((row, place) => place <= index && row.kind === "conversation" && row.role === "user");
  const own = before.filter((row, place) => place <= index && row.kind === "turn" && row.turnId === last.turnId);
  const from = own[0]?.startedAt ?? asked?.createdAt;
  const until = Math.max(last.createdAt, ...own.map((row) => row.completedAt ?? 0));
  return {
    text: isDone ? answer!.text! : "",
    // One that failed is opened at its end, where the reason is.
    messageSeq: isDone ? (answer!.messageSeq ?? null) : null,
    ms: from === undefined ? null : Math.max(0, until - from),
  };
}

/** "42 sec", "14 min", "1 h 5 min". */
export function duration(ms: number): string {
  const seconds = Math.round(ms / 1_000);
  if (seconds < 60) return `${Math.max(1, seconds)} sec`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

/** Whose names stand in the line, and how many more there are. Those that failed must not be among the others. */
export function named<T extends { outcome: Outcome }>(all: readonly T[], most: number): { shown: T[]; more: number } {
  if (all.length <= most) return { shown: [...all], more: 0 };
  const first = [...all].sort((a, b) => Number(b.outcome === "failed") - Number(a.outcome === "failed"));
  const shown = first.slice(0, Math.max(1, most - 1));
  return { shown, more: all.length - shown.length };
}
