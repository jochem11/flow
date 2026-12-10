import { describe, expect, it } from "vitest";
import type { BurnEvent, BurnSprint } from "../../core/types";
import { addDays } from "../../workspace/time/sums";
import { amount, burnDays, dayStart, pickUnit, sprintSpan } from "./burn";

const D = dayStart("2026-03-02");
const t = (points: number, done: number) => ({ total: { cards: 0, points, hours: 0 }, done: { cards: 0, points: done, hours: 0 } });
const ev = (day: number, hour: number, points: number, done: number): BurnEvent => ({ sprintId: "s", at: addDays(D, day) + hour * 3_600_000, ...t(points, done) });
const sprint: BurnSprint = { id: "s", name: "S", startDate: "2026-03-02", endDate: "2026-03-06", state: "active" };

describe("burn charts", () => {
  const events = [ev(0, 9, 10, 0), ev(1, 15, 10, 3), ev(1, 17, 10, 4), ev(3, 10, 13, 6)];
  const now = addDays(D, 3) + 12 * 3_600_000; // day 4, noon

  it("takes the state at the end of each day, and keeps it on days without changes", () => {
    const { period } = sprintSpan(sprint, events, now);
    const b = burnDays(events, period, "points", "down", now, { ideal: true });
    expect(b.days.map((d) => d.value)).toEqual([10, 6, 6, 7, null]);
    expect(b.days.map((d) => d.scope)).toEqual([10, 10, 10, 13, null]);
    // Ideal: from 10 at the start to nothing on the last day
    expect(b.days.map((d) => d.ideal)).toEqual([10, 7.5, 5, 2.5, 0]);
    expect({ total: b.total, done: b.done, added: b.added, daysLeft: b.daysLeft }).toEqual({ total: 13, done: 6, added: 3, daysLeft: 1 });
  });

  it("burns up against all the work", () => {
    const { period } = sprintSpan(sprint, events, now);
    const b = burnDays(events, period, "points", "up", now, { ideal: true });
    expect(b.days.map((d) => d.value)).toEqual([0, 4, 4, 6, null]);
    expect(b.days[4].ideal).toBe(13);
  });

  it("knows nothing before the first change", () => {
    const late = [ev(2, 9, 8, 1)];
    const b = burnDays(late, sprintSpan(sprint, late, now).period, "points", "down", now, { ideal: true });
    expect(b.days.map((d) => d.value)).toEqual([null, null, 7, 7, null]);
  });

  it("draws the ideal line from all the work when there was none at the start", () => {
    const later = [ev(0, 9, 0, 0), ev(2, 9, 8, 0)];
    const b = burnDays(later, sprintSpan(sprint, later, now).period, "points", "down", now, { ideal: true });
    expect(b.days[0].ideal).toBe(8);
  });

  it("stops where a completed sprint was completed", () => {
    const done: BurnSprint = { ...sprint, state: "done", completedOn: "2026-03-04" };
    const later = [...events, ev(4, 9, 13, 13)];
    const until = addDays(dayStart("2026-03-04"), 1) - 1;
    const b = burnDays(later, sprintSpan(done, later, addDays(D, 9)).period, "points", "down", addDays(D, 9), { ideal: true, until });
    expect(b.days.map((d) => d.value)).toEqual([10, 6, 6, null, null]);
    expect(b.daysLeft).toBeNull();
  });

  it("a sprint without dates runs from its first change to today, without an ideal line", () => {
    const loose = { ...sprint, startDate: undefined, endDate: undefined };
    const s = sprintSpan(loose, events, now);
    expect(s).toEqual({ period: { from: D, to: addDays(D, 4) }, dated: false });
  });

  it("picks what to count, and says it", () => {
    expect(pickUnit(events)).toBe("points");
    expect(pickUnit([{ ...ev(0, 1, 0, 0), total: { cards: 2, points: 0, hours: 3 } }])).toBe("hours");
    expect(pickUnit([{ ...ev(0, 1, 0, 0), total: { cards: 2, points: 0, hours: 0 } }])).toBe("cards");
    expect([amount(1, "points"), amount(4.25, "hours"), amount(3, "cards")]).toEqual(["1 point", "4.3 hours", "3 cards"]);
  });
});
