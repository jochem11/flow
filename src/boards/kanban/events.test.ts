import { describe, expect, it } from "vitest";
import type { CardEvent, KanbanCard, KanbanColumn, Sprint } from "../../core/types";
import { capacityHours, daily, forecast, lastWorkday, velocities } from "./events";

const card = (id: string, extra: Partial<KanbanCard> = {}): KanbanCard => ({ id, title: id, description: "", labelIds: [], comments: [], timeEntries: [], ...extra });
const sprint = (id: string, state: Sprint["state"], extra: Partial<Sprint> = {}): Sprint => ({ id, name: id, goal: "", state, ...extra });

describe("velocity and forecast", () => {
  const sprints = [sprint("s1", "done"), sprint("s2", "done"), sprint("s3", "done"), sprint("s4", "done"), sprint("s5", "active")];
  const cards = [
    card("a", { sprintId: "s1", points: 10 }),
    card("b", { sprintId: "s2", points: 20 }),
    card("c", { sprintId: "s3", points: 15 }),
    card("d", { sprintId: "s4", points: 25 }),
    card("e", { sprintId: "s4", points: 8 }), // not done: does not count
    card("f", { sprintId: "s5", points: 3 }),
  ];
  const v = velocities(sprints, cards, (c) => c.id !== "e");
  it("counts the points done in each completed sprint", () => {
    expect(v.map((x) => [x.sprint.id, x.points, x.cards])).toEqual([["s1", 10, 1], ["s2", 20, 1], ["s3", 15, 1], ["s4", 25, 1]]);
  });
  it("forecasts the average of the last three", () => {
    expect(forecast(v)).toBe(20);
    expect(forecast(v.slice(0, 1))).toBe(10);
    expect(forecast([])).toBeNull();
  });
  it("adds up capacity", () => {
    expect(capacityHours({ capacity: [{ userId: "a", hours: 30 }, { userId: "b", hours: 12.5 }] })).toBe(42.5);
  });
});

describe("the Daily Scrum", () => {
  it("looks back to the last working day", () => {
    const monday = new Date(2026, 11, 14, 9).getTime();
    expect(new Date(lastWorkday(monday)).getDay()).toBe(5);
    expect(new Date(lastWorkday(new Date(2026, 11, 10, 9).getTime())).getDate()).toBe(9);
  });

  const H = 3_600_000;
  const now = new Date(2026, 11, 10, 9).getTime();
  const since = now - 24 * H;
  const cols: KanbanColumn[] = [
    { id: "todo", title: "To do", done: false, cards: [card("t", { assigneeIds: ["noor"] })] },
    { id: "doing", title: "Doing", done: false, cards: [card("x", { assigneeIds: ["alex"] }), card("old", { assigneeIds: ["sam"] }), card("wait", { assigneeIds: ["sam"], blockedBy: ["t"] })] },
    { id: "done", title: "Done", done: true, cards: [card("y", { assigneeIds: ["alex"] }), card("z")] },
  ];
  const cards = cols.flatMap((c) => c.cards);
  const ev = (cardId: string, kind: CardEvent["kind"], at: number): CardEvent => ({ cardId, kind, at });
  const events = [
    ev("x", "moved", now - 2 * H),
    ev("y", "moved", now - 3 * H),
    ev("y", "done", now - 3 * H),
    ev("z", "done", now - 50 * H),
    ev("old", "moved", now - 80 * H),
    ev("wait", "moved", now - 5 * H),
  ];
  const d = daily(cards, cols, events, since, now);
  const of = (id: string) => d.find((p) => p.userId === id)!;
  it("says per person what was done and moved since, and what they work on", () => {
    expect(of("alex").done.map((c) => c.id)).toEqual(["y"]);
    expect(of("alex").moved.map((c) => c.id)).toEqual(["x"]);
    expect(of("alex").doing.map((c) => c.id)).toEqual(["x"]);
  });
  it("finds what is stuck: waiting for an open card, or not moving", () => {
    expect(of("sam").stuck.map((s) => [s.card.id, s.why])).toEqual([["old", "no move in 3 days"], ["wait", "waits for a card"]]);
  });
  it("does not count cards that were already done when the history began", () => {
    const begun = [ev("y", "added", now - H), ev("y", "done", now - H)];
    const p = daily(cards, cols, begun, since, now).find((x) => x.userId === "alex")!;
    expect(p.done).toEqual([]);
  });
  it("leaves out people with nothing to say, and done long ago", () => {
    expect(d.map((p) => p.userId)).toEqual(["alex", "sam"]);
  });
});
