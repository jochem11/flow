import { describe, expect, it } from "vitest";
import { addBlock, duplicateBlock, moveBlock, normalize, redoReport, removeBlock, replaceReport, report, reportRev, undoReport, updateBlock } from "./store";

const text = (id: string, markdown = id) => ({ type: "text" as const, id, markdown });
const ids = () => report.blocks.map((b) => b.id);

describe("report store", () => {
  it("fills in what a saved report leaves out", () => {
    expect(normalize({})).toEqual({ period: { kind: "preset", preset: "thisWeek" }, blocks: [] });
    expect(normalize({ blocks: [text("a")] }).blocks).toHaveLength(1);
  });

  it("adds, moves, copies and removes blocks, and undoes that", () => {
    replaceReport({ blocks: [text("a"), text("b")] });
    const rev = reportRev();
    addBlock(text("c"), "a");
    expect(ids()).toEqual(["a", "c", "b"]);
    expect(reportRev()).toBeGreaterThan(rev);
    moveBlock("c", 1);
    expect(ids()).toEqual(["a", "b", "c"]);
    moveBlock("a", -1); // already first: nothing
    expect(ids()).toEqual(["a", "b", "c"]);
    duplicateBlock("a");
    expect(report.blocks).toHaveLength(4);
    expect(report.blocks[1]).toMatchObject({ type: "text", markdown: "a" });
    expect(report.blocks[1].id).not.toBe("a");
    updateBlock("b", { markdown: "changed" });
    expect(report.blocks[2]).toMatchObject({ id: "b", markdown: "changed" });
    removeBlock("b");
    expect(ids()).not.toContain("b");
    undoReport();
    expect(ids()).toContain("b");
    undoReport();
    expect(report.blocks[2]).toMatchObject({ id: "b", markdown: "b" });
    redoReport();
    expect(report.blocks[2]).toMatchObject({ id: "b", markdown: "changed" });
    addBlock(text("end"));
    expect(ids()[ids().length - 1]).toBe("end");
  });
});
