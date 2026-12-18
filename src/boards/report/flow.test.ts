import { describe, expect, it } from "vitest";
import type { CardEvent } from "../../core/types";
import { cardTimes, cumulativeFlow, percentile, workEvents } from "./flow";

const D = new Date(2026, 11, 1).getTime();
const day = 86_400_000;
const ev = (cardId: string, kind: CardEvent["kind"], d: number, to?: string, from?: string): CardEvent => ({ cardId, kind, at: D + d * day + 3_600_000, to, from });
const cols = [
  { id: "todo", title: "To do", done: false },
  { id: "doing", title: "Doing", done: false },
  { id: "done", title: "Done", done: true },
];
const events = [
  ev("a", "added", 0, "todo"),
  ev("b", "added", 0, "todo"),
  ev("a", "moved", 1, "doing", "todo"),
  ev("a", "moved", 3, "done", "doing"),
  ev("a", "done", 3, "done", "doing"),
  ev("b", "moved", 2, "doing", "todo"),
  ev("c", "added", 2, "todo"),
  ev("c", "removed", 3, undefined, "todo"),
];

describe("cumulative flow", () => {
  it("counts the cards in each column at the end of each day, done first, then back through the board", () => {
    const f = cumulativeFlow(cols, events, { from: D, to: D + 4 * day });
    expect(f.days).toHaveLength(4);
    expect(f.series.map((s) => [s.column, s.counts])).toEqual([
      ["done", [0, 0, 0, 1]],
      ["doing", [0, 1, 2, 1]],
      ["todo", [2, 1, 1, 0]],
    ]);
  });
});

describe("cycle and lead times", () => {
  it("measures from started and from added to done", () => {
    expect(cardTimes(cols, events, { from: D, to: D + 10 * day })).toEqual([{ cardId: "a", doneAt: D + 3 * day + 3_600_000, cycleDays: 2, leadDays: 3 }]);
  });
  it("leaves out cards done when the history began, and reopened ones", () => {
    const begun = [ev("x", "added", 0, "done"), ev("x", "done", 0, "done")];
    const reopened = [...events, ev("a", "reopened", 4, "doing", "done")];
    expect(cardTimes(cols, begun, { from: D, to: D + 10 * day })).toEqual([]);
    expect(cardTimes(cols, reopened, { from: D, to: D + 10 * day })).toEqual([]);
  });
  it("finds the 85th percentile", () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.85)).toBe(9);
    expect(percentile([4], 0.5)).toBe(4);
    expect(percentile([], 0.85)).toBeNull();
  });
});

describe("the work's events", () => {
  it("leave out the epics, which group the work", () => {
    const columns = [{ cards: [{ id: "a" }, { id: "epic", isEpic: true }] }];
    expect(workEvents([ev("a", "added", 0), ev("epic", "added", 0), ev("gone", "added", 0)], columns).map((e) => e.cardId)).toEqual(["a", "gone"]);
  });
});
