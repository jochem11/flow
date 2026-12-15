import { describe, expect, it } from "vitest";
import type { FlowNode } from "../../../core/types";
import { renamed, type ModelClass } from "./model";

const node = (id: string, kind: FlowNode["kind"], text: string, nodeId?: string) => ({ id, kind, text, x: 0, y: 0, w: 100, h: 50, color: "white", ...(nodeId ? { modelRef: { documentId: "d", nodeId } } : {}) }) as FlowNode;
const cls = (nodeId: string, name: string): ModelClass => ({ documentId: "d", documentName: "Domain", nodeId, name, usedIn: [] });

describe("one model", () => {
  it("renames the blocks whose class was renamed, keeping their own name and values", () => {
    const nodes = [node("a", "lifeline", "order : Order", "o"), node("b", "instance", "c1 : Client\n--\nname = Ann", "c"), node("c", "object", "Order", "o"), node("d", "lifeline", "App"), node("e", "lifeline", ": Gone", "x")];
    expect(renamed(nodes, [cls("o", "Purchase"), cls("c", "Client")])).toEqual([
      { id: "a", text: "order : Purchase" },
      { id: "c", text: "Purchase" },
    ]);
  });
});
