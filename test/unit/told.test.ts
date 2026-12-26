import { describe, expect, it } from "vitest";
import { duration, excerpt, named, toldOf, workOf, type Notice, type Row } from "../../src/told-model";

const at = (text: string, ids: [string, string][]) => {
  let from = 0;
  return ids.map(([threadId, label]) => {
    const start = text.indexOf(`@thread:${threadId}`, from);
    from = start + 1;
    return { start, end: start + `@thread:${threadId}`.length, resource: { kind: "thread", threadId, label } };
  });
};
const notice = (kind: string, text: string, ids: [string, string][], subject: Notice["systemMessageSubject"]): Notice =>
  ({ id: "thr_p:user-seed:5", kind: "conversation", role: "user", turnId: "t2", createdAt: 100, startedAt: 100, messageSeq: 5, text, mentions: at(text, ids), systemMessageKind: kind, systemMessageSubject: subject });
const one = (kind: string, rest: string) => notice(kind, `[bb system]\n\n@thread:thr_a${rest}`, [["thr_a", "Reviewer"]], { kind: "thread", threadId: "thr_a", threadName: "Reviewer", outcomes: [] });

describe("what bb tells of a child", () => {
  it("a report comes whole", () => {
    expect(toldOf(one("child-completed", " completed:\n\n**Done.**\n\n### Why\n\nText"))).toEqual([{ threadId: "thr_a", name: "Reviewer", outcome: "completed", text: "**Done.**\n\n### Why\n\nText" }]);
    expect(toldOf(one("child-completed", " completed, with 1 workflow still running:\n\nSo far so good."))[0].text).toBe("So far so good.");
  });
  it("a thread mentioned in the report is not one that finished", () => {
    const text = "[bb system]\n\n@thread:thr_a completed:\n\nSee @thread:thr_b too";
    expect(toldOf(notice("child-completed", text, [["thr_a", "Reviewer"], ["thr_b", "Other"]], { kind: "thread", threadId: "thr_a", threadName: "Reviewer" }))).toMatchObject([{ threadId: "thr_a", text: "See @thread:thr_b too" }]);
  });
  it.each([
    ["child-failed", " failed: The connection was lost..\n\nReview the thread before deciding next steps.", "failed", "The connection was lost."],
    ["child-failed", " failed.\n\nReview the thread before deciding next steps.", "failed", "It did not say why."],
    ["child-interrupted", " was interrupted because the bb server restarted.\n\nReview the thread before deciding next steps.", "interrupted", "Interrupted because the bb server restarted."],
    ["child-interrupted", " was interrupted.\n\nReview the thread before deciding next steps.", "interrupted", "Interrupted."],
    ["child-needs-attention", " needs help.\nWhich database should it be?\n\nReview the blocker. If you can resolve it from existing context, reply.", "waiting", "Which database should it be?"],
  ])("%s%s", (kind, rest, outcome, text) => {
    expect(toldOf(one(kind, rest))).toMatchObject([{ outcome, text }]);
  });
  it("several at once have names and reasons, the reports have to be asked for", () => {
    const text = "[bb system]\n\nChild thread updates:\n\n- @thread:thr_a completed.\n- @thread:thr_b failed: No quota left.\n- @thread:thr_c was interrupted.";
    const outcomes = [{ threadId: "thr_a", status: "completed" }, { threadId: "thr_b", status: "failed" }, { threadId: "thr_c", status: "interrupted" }];
    expect(toldOf(notice("child-outcome-batch", text, [["thr_a", "Reviewer 1"], ["thr_b", "Reviewer 2"], ["thr_c", "Developer"]], { kind: "thread-batch", outcomes }))).toEqual([
      { threadId: "thr_a", name: "Reviewer 1", outcome: "completed", text: null },
      { threadId: "thr_b", name: "Reviewer 2", outcome: "failed", text: "No quota left." },
      { threadId: "thr_c", name: "Developer", outcome: "interrupted", text: "Interrupted." },
    ]);
  });
  it("other messages of bb are none of its business", () => {
    expect(toldOf(one("ownership-assigned", " is yours now."))).toEqual([]);
    expect(toldOf(one("unlabeled", " completed:\n\nx"))).toEqual([]);
  });
});

describe("two lines of a report", () => {
  it("are plain words", () => {
    expect(excerpt("**МР готов:** [!5690](https://example.com/a_b), черновик. Поле `is_new` и *новая* проверка, 2 * 3 * 4.")).toBe("МР готов: !5690, черновик. Поле is_new и новая проверка, 2 * 3 * 4.");
  });
  it("leave out headings, rules, code and frames of tables", () => {
    expect(excerpt("# Review\n\n---\n\nNo blockers.\n\n```py\nx = 1\n```\n\n- [x] One\n- Two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |")).toBe("No blockers. One Two A, B 1, 2");
    expect(excerpt("# Review\n\nNo blockers.\nTwo remarks.\n\n### Why\n\nA long story")).toBe("No blockers. Two remarks.");
    expect(excerpt("## Only a heading")).toBe("Only a heading");
    expect(excerpt("```\nonly code")).toBe("");
  });
  it("stay short, however long the report is", () => {
    expect(excerpt("word ".repeat(5_000)).length).toBeLessThanOrEqual(420);
  });
});

describe("the work of a child", () => {
  const row = (over: Partial<Row>): Row => ({ id: "", kind: "conversation", turnId: null, createdAt: 0, startedAt: over.createdAt ?? 0, ...over });
  const rows = [
    row({ role: "user", createdAt: 1_000, messageSeq: 1, text: "Review" }),
    row({ kind: "turn", turnId: "t1", createdAt: 61_000, startedAt: 2_000, completedAt: 61_000 }),
    row({ role: "assistant", turnId: "t1", createdAt: 61_000, messageSeq: 9, text: "First report" }),
    row({ role: "user", createdAt: 90_000, messageSeq: 11, text: "Again" }),
    row({ role: "assistant", turnId: "t2", createdAt: 95_000, messageSeq: 14, text: "Second report" }),
  ];
  it("is that before the message, not the last", () => {
    expect(workOf(rows, 63_000, { outcome: "completed", text: null })).toEqual({ text: "First report", messageSeq: 9, ms: 59_000 });
    expect(workOf(rows, 99_000, { outcome: "completed", text: null })).toEqual({ text: "Second report", messageSeq: 14, ms: 5_000 });
  });
  it("is known by its words when bb told of it late", () => {
    expect(workOf(rows, 99_000, { outcome: "completed", text: "First report" })?.messageSeq).toBe(9);
  });
  it("is looked for on an older page when it is not here", () => {
    expect(workOf(rows.slice(3), 63_000, { outcome: "completed", text: null })).toBeUndefined();
  });
  it("one that failed is opened at its end", () => {
    const failed = [...rows.slice(0, 1), row({ kind: "system", turnId: "t1", createdAt: 31_000 })];
    expect(workOf(failed, 33_000, { outcome: "failed", text: "No quota" })).toEqual({ text: "", messageSeq: null, ms: 30_000 });
  });
});

it("tells the time in words", () => {
  expect([400, 42_000, 59_700, 840_000, 3_600_000, 3_900_000].map(duration)).toEqual(["1 sec", "42 sec", "1 min", "14 min", "1 h", "1 h 5 min"]);
});

it("names those that failed before it counts the others", () => {
  const all = ["completed", "completed", "completed", "failed"].map((outcome, id) => ({ id, outcome }) as { id: number; outcome: "completed" | "failed" });
  expect(named(all.slice(0, 3), 3)).toEqual({ shown: all.slice(0, 3), more: 0 });
  expect(named(all, 3)).toEqual({ shown: [all[3], all[0]], more: 2 });
  expect(named(all, 1)).toEqual({ shown: [all[3]], more: 3 });
});
