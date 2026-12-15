import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { DocContent } from "../core/types";
import { mergeSnap } from "./merge";
import { isEmptyIn, readSnap, snapOf, writeSnap } from "./snap";

const kanban = {
  kind: "kanban",
  data: {
    columns: [
      { id: "todo", title: "To do", cards: [{ id: "c1", title: "One", timeLog: [{ startedAt: 1 }] }] },
      { id: "done", title: "Done", cards: [{ id: "c2", title: "Two" }] },
    ],
    labels: [{ id: "l1", name: "Bug", color: "red" }],
  },
} as unknown as DocContent;

const flow = {
  kind: "flow",
  data: { nodes: [{ id: "a", kind: "box", text: "A", x: 0, y: 0 }], edges: [], camera: { x: 0, y: 0, zoom: 1 }, diagram: "flowchart" },
} as unknown as DocContent;

describe("boards in the shared document", () => {
  it("reads back what it wrote, for each kind", () => {
    for (const content of [kanban, flow]) {
      const doc = new Y.Doc();
      const kind = content.kind as "kanban" | "flow";
      expect(isEmptyIn(doc, kind)).toBe(true);
      writeSnap(doc, kind, snapOf(content)!);
      expect(isEmptyIn(doc, kind)).toBe(false);
      const back = readSnap(doc, kind);
      expect(back.lists).toEqual(snapOf(content)!.lists);
    }
  });

  it("puts a stopped timer into a board someone else changed meanwhile", () => {
    const doc = new Y.Doc();
    writeSnap(doc, "kanban", snapOf(kanban)!);
    // Someone on the board renames the other card
    const theirs = readSnap(doc, "kanban");
    (theirs.lists.cards[1] as Record<string, unknown>).title = "Two (renamed)";
    writeSnap(doc, "kanban", theirs);
    // Elsewhere: the timer on c1 stopped
    const before = snapOf(kanban)!;
    const after = structuredClone(kanban) as { data: { columns: { cards: { timeLog?: unknown[] }[] }[] } };
    after.data.columns[0].cards[0].timeLog = [{ startedAt: 1, endedAt: 5 }];
    writeSnap(doc, "kanban", mergeSnap(before, snapOf(after as unknown as DocContent)!, readSnap(doc, "kanban")));
    const cards = readSnap(doc, "kanban").lists.cards as Record<string, unknown>[];
    expect(cards.map((c) => [c.title, c.timeLog])).toEqual([
      ["One", [{ startedAt: 1, endedAt: 5 }]],
      ["Two (renamed)", undefined],
    ]);
  });

  it("writes the editor's own objects without sharing them with the shared document", () => {
    const content = structuredClone(flow) as unknown as { data: { nodes: { id: string; lanes?: { id: string; name: string }[] }[] } };
    content.data.nodes[0].lanes = [{ id: "l1", name: "Lane" }];
    const doc = new Y.Doc();
    writeSnap(doc, "flow", snapOf(content as unknown as DocContent, false)!);
    // Changed in place afterwards (as the store does): the shared document keeps what was written
    content.data.nodes[0].lanes![0].name = "Changed";
    const lanes = (readSnap(doc, "flow").lists.nodes[0] as Record<string, unknown>).lanes as { name: string }[];
    expect(lanes[0].name).toBe("Lane");
  });

  it("keeps a kanban board's sprints and ticket key", () => {
    const board = structuredClone(kanban) as unknown as { data: Record<string, unknown> };
    Object.assign(board.data, { key: "WEB", nextNumber: 7, sprints: [{ id: "s1", name: "Sprint 1", goal: "", state: "active" }] });
    const doc = new Y.Doc();
    writeSnap(doc, "kanban", snapOf(board as unknown as DocContent)!);
    const back = readSnap(doc, "kanban");
    // The Scrum commitments always go along, empty as "" and "[]" (so clearing them reaches everyone)
    const none = { productGoal: "", definitionOfDone: "[]", definitionOfReady: "[]" };
    expect(back.values).toEqual({ key: "WEB", nextNumber: 7, ...none });
    expect(back.lists.sprints).toEqual([{ id: "s1", name: "Sprint 1", goal: "", state: "active" }]);
    // A board from before them: no key or sprints in the shared document
    const old = new Y.Doc();
    writeSnap(old, "kanban", snapOf(kanban)!);
    expect(readSnap(old, "kanban").values).toEqual(none);
    expect(readSnap(old, "kanban").lists.sprints).toEqual([]);
  });

  it("keeps a kanban board's Product Goal and Definitions of Done and Ready", () => {
    const board = structuredClone(kanban) as unknown as { data: Record<string, unknown> };
    Object.assign(board.data, { productGoal: "Ordering in three steps", definitionOfDone: ["Reviewed", "Tested"], definitionOfReady: ["Estimated"] });
    const doc = new Y.Doc();
    writeSnap(doc, "kanban", snapOf(board as unknown as DocContent)!);
    expect(readSnap(doc, "kanban").values).toMatchObject({ productGoal: "Ordering in three steps", definitionOfDone: '["Reviewed","Tested"]', definitionOfReady: '["Estimated"]' });
  });
});
