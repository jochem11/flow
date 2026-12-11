import { describe, expect, it } from "vitest";
import type { CardEvent, KanbanDoc } from "../../core/types";
import { sprintCards, sprintFor } from "./cards";

const c = (id: string, sprintId?: string) => ({ id, title: id, description: "", labelIds: [], comments: [], timeEntries: [], sprintId });
const doc = (s1: "active" | "done"): KanbanDoc => ({
  labels: [],
  sprints: [
    { id: "s0", name: "S0", goal: "", state: "done" },
    { id: "s1", name: "S1", goal: "", state: s1 },
    { id: "s2", name: "S2", goal: "", state: "planned" },
  ],
  columns: [
    { id: "todo", title: "To do", done: false, cards: [c("open", "s1"), c("moved", "s2"), c("other", "s2")] },
    { id: "done", title: "Done", done: true, cards: [c("finished", "s1"), c("old", "s0")] },
  ],
});
const ev = (cardId: string, from: string, to: string): CardEvent => ({ cardId, kind: "sprint", from, to, at: 1 });

describe("the cards of a sprint", () => {
  it("picks the active sprint, else the last completed", () => {
    expect(sprintFor(doc("active"), null)?.id).toBe("s1");
    expect(sprintFor(doc("done"), null)?.id).toBe("s1");
    expect(sprintFor(doc("done"), "s0")?.id).toBe("s0");
  });
  it("lists done and not done of a running sprint", () => {
    const d = doc("active");
    expect(sprintCards(d, sprintFor(d, null)!, [], "done").map((x) => x.card.id)).toEqual(["finished"]);
    expect(sprintCards(d, sprintFor(d, null)!, [], "notDone").map((x) => x.card.id)).toEqual(["open"]);
  });
  it("finds what a completed sprint carried over from what the server kept", () => {
    const d = doc("done");
    const s = sprintFor(d, null)!;
    expect(sprintCards(d, s, [ev("moved", "s1", "s2")], "notDone").map((x) => x.card.id)).toEqual(["open", "moved"]);
    expect(sprintCards(d, s, [ev("moved", "s1", "s2")], "all")).toHaveLength(3);
  });
});
