import { describe, expect, it } from "vitest";
import type { FlowNode, NodeKind } from "../../core/types";
import { boardType } from "../../workspace/boardTypes";
import { stepKindsOf } from "./blockKinds";
import { board, replaceBoard, select, setSelectionKind, undo } from "./store";

const kinds = (id: Parameters<typeof boardType>[0]) => stepKindsOf(boardType(id)).map((k) => k.kind);

describe("the kinds of block a step can be", () => {
  it("follows the board type's toolbar, with its names", () => {
    expect(kinds("flowchart")).toEqual(["box", "diamond", "pill", "start", "end"]);
    expect(stepKindsOf(boardType("state")).map((k) => k.label)).toEqual(["Initial state", "State", "Choice", "Final state", "History"]);
    expect(kinds("whiteboard")).toEqual(["box", "diamond", "pill", "start", "end"]);
    expect(kinds("usecase")).toEqual(["actor", "usecase"]);
  });

  it("has one kind on a mind map, a sequence and a class diagram (no picker there)", () => {
    expect(kinds("mindmap")).toEqual(["topic"]);
    expect(kinds("sequence")).toEqual(["lifeline"]);
    expect(kinds("class")).toEqual(["class"]);
  });
});

const n = (id: string, kind: NodeKind, x: number, y: number, w: number, h: number, extra: Partial<FlowNode> = {}): FlowNode =>
  ({ id, kind, x, y, w, h, text: id, color: "white", ...extra }) as FlowNode;

const STEPS: NodeKind[] = ["box", "diamond", "pill", "start", "end"];

function start() {
  replaceBoard({
    nodes: [
      n("sec", "section", 0, 0, 600, 400),
      n("a", "box", 100, 100, 180, 60, { parent: "sec", color: "blue", text: "Pay" }),
      n("big", "box", 100, 200, 300, 100, { parent: "sec" }),
      n("locked", "box", 100, 320, 180, 60, { parent: "sec", locked: true }),
      n("c", "comment", 400, 40, 180, 100, { parent: "sec" }),
    ],
    edges: [{ id: "e", from: "a", to: "big" }],
    camera: { x: 0, y: 0, zoom: 1 },
  } as never);
}
const node = (id: string) => board.nodes.find((x) => x.id === id)!;

describe("turning blocks into another kind", () => {
  it("a block at its usual size takes the new kind's, around the same middle; text, color and lines stay", () => {
    start();
    select(["a"]);
    setSelectionKind("diamond", STEPS);
    const a = node("a");
    expect([a.kind, a.w, a.h, a.x + a.w / 2, a.y + a.h / 2]).toEqual(["diamond", 180, 120, 190, 130]);
    expect([a.text, a.color, a.parent]).toEqual(["Pay", "blue", "sec"]);
    expect(board.edges).toHaveLength(1);
  });

  it("a resized block keeps its size; a kind of a fixed size gets that", () => {
    start();
    select(["big"]);
    setSelectionKind("pill", STEPS);
    expect([node("big").kind, node("big").w, node("big").h]).toEqual(["pill", 300, 100]);
    setSelectionKind("end", STEPS);
    expect([node("big").kind, node("big").w, node("big").h, node("big").text]).toEqual(["end", 40, 40, "big"]);
  });

  it("leaves locked blocks, frames and what is not a step alone; one undo takes it back", () => {
    start();
    select(["a", "locked", "sec", "c"]);
    setSelectionKind("pill", STEPS);
    expect(["a", "locked", "sec", "c"].map((id) => node(id).kind)).toEqual(["pill", "box", "section", "comment"]);
    undo();
    expect(node("a").kind).toBe("box");
    expect([node("a").w, node("a").h, node("a").x, node("a").y]).toEqual([180, 60, 100, 100]);
  });
});
