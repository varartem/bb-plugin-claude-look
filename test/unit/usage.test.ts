import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { elapsedOf, levelOf, periodOf, runsOut, shortLabel, tightest, untilReset, type Limit } from "../../src/usage";

const NOW = Date.parse("2026-03-02T12:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

const limit = (used: number, resetsIn: number | null, period: number | null = 10 * HOUR): Limit => ({
  label: "x",
  used,
  resetsAt: resetsIn === null ? null : NOW + resetsIn,
  period,
});

describe("periodOf", () => {
  it.each([
    ["Five-hour limit", 5 * HOUR],
    ["five hour limit", 5 * HOUR],
    ["5-hr", 5 * HOUR],
    ["12 hours", 12 * HOUR],
    ["Daily limit", DAY],
    ["day", DAY],
    ["Weekly limit", 7 * DAY],
    ["Weekly · Fable", 7 * DAY],
    ["week", 7 * DAY],
    ["Monthly limit", null],
    ["Credits", null],
    ["", null],
  ])("%j", (label, period) => expect(periodOf(label)).toBe(period));

  // Known defect: this is what bb calls these two, so they get no mark of the pace.
  it.fails.each([
    ["Current session", 5 * HOUR],
    ["Fable", 7 * DAY],
  ])("%j, as bb names it", (label, period) => expect(periodOf(label)).toBe(period));
});

describe("levelOf", () => {
  it.each([
    [0, undefined],
    [79, undefined],
    [80, "warning"],
    [94, "warning"],
    [95, "critical"],
    [100, "critical"],
  ])("%d%%", (used, level) => expect(levelOf(used)).toBe(level));
});

describe("tightest", () => {
  const plan = (...used: number[]) => ({ providerId: "p", name: "P", plan: null, limits: used.map((value) => limit(value, null)) });
  it("is the fullest limit", () => expect(tightest(plan(10, 88, 62)).used).toBe(88));
  it("is the first of equals", () => {
    const { limits, ...rest } = plan(50, 50);
    expect(tightest({ ...rest, limits })).toBe(limits[0]);
  });
  it("is the only one", () => expect(tightest(plan(7)).used).toBe(7));
});

describe("elapsedOf", () => {
  it.each([
    ["half of the period", 5 * HOUR, 50],
    ["just started", 10 * HOUR, 0],
    ["about to reset", 0, 100],
    ["overdue", -HOUR, 100],
    ["resets later than a whole period", 12 * HOUR, 0],
  ])("%s", (_name, resetsIn, share) => expect(elapsedOf(limit(1, resetsIn))).toBe(share));
  it("is unknown without a reset or a period", () => {
    expect(elapsedOf(limit(1, null))).toBeNull();
    expect(elapsedOf(limit(1, HOUR, null))).toBeNull();
  });
});

describe("runsOut", () => {
  it.each([
    ["used faster than time passes", 60, 5 * HOUR, true],
    ["used slower", 40, 5 * HOUR, false],
    ["exactly at the pace", 50, 5 * HOUR, false],
    ["the first minutes say nothing", 90, 9.8 * HOUR, false],
    ["barely used", 3, 9.9 * HOUR, false],
  ])("%s", (_name, used, resetsIn, answer) => expect(runsOut(limit(used, resetsIn))).toBe(answer));
  it("says nothing without a period", () => expect(runsOut(limit(99, HOUR, null))).toBe(false));
});

describe("shortLabel", () => {
  it.each([
    ["Five-hour limit", "5 hours"],
    ["Weekly limit", "Week"],
    ["Weekly · Fable", "Week · Fable"],
    ["Weekly Opus limit", "Week Opus"],
    ["5h limit", "5h"],
    ["Credits", "Credits"],
  ])("%j", (label, short) => expect(shortLabel(label)).toBe(short));
});

describe("untilReset", () => {
  it.each([
    [null, ""],
    [0, "now"],
    [-HOUR, "now"],
    [1, "1m"],
    [MINUTE, "1m"],
    [59 * MINUTE, "59m"],
    [HOUR, "1h 0m"],
    [2.5 * HOUR, "2h 30m"],
    [DAY - MINUTE, "23h 59m"],
    [DAY, "1d 0h"],
    [60 * HOUR, "2d 12h"],
  ])("%j ms", (resetsIn, text) => expect(untilReset(resetsIn === null ? null : NOW + resetsIn)).toBe(text));
  it("is empty for a broken date", () => expect(untilReset(NaN)).toBe(""));
});
