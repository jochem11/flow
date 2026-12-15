import { describe, expect, it } from "vitest";
import type { FlowEdge } from "../../../core/types";
import { arrowChar, compareSeq, nextSeq, seqProblems } from "./umlMessages";

const edge = (id: string, ...seqs: string[]): FlowEdge =>
  ({ id, from: "a", to: "b", messages: seqs.map((seq, i) => ({ id: `${id}${i}`, seq, text: "m" })) }) as unknown as FlowEdge;

describe("communication messages", () => {
  it("points arrows the way a line goes", () => {
    expect(arrowChar(1, 0)).toBe("→");
    expect(arrowChar(0, 1)).toBe("↓");
    expect(arrowChar(-1, -1)).toBe("↖");
    expect(arrowChar(-1, 0.1)).toBe("←");
  });

  it("orders numbers as numbers, nested ones after their parent", () => {
    expect(["2", "10", "1.2", "1", "1.1"].sort(compareSeq)).toEqual(["1", "1.1", "1.2", "2", "10"]);
  });

  it("numbers a new message after the highest", () => {
    expect(nextSeq([])).toBe("1");
    expect(nextSeq([edge("e", "1", "1.1"), edge("f", "3")])).toBe("4");
  });

  it("finds numbers used twice or skipped", () => {
    expect(seqProblems([edge("e", "1", "1.1", "2"), edge("f", "3")])).toEqual([]);
    const p = seqProblems([edge("e", "1", "1.2"), edge("f", "1", "3")]);
    expect(p.map((x) => x.message)).toEqual(["Message 1 is there 2 times", "Message 1.2 comes without 1.1", "Message 3 comes without 2"]);
    expect(p[0].edgeIds).toEqual(["e", "f"]);
  });
});
