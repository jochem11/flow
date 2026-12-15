import { describe, expect, it } from "vitest";
import type { TimingData } from "../../../core/types";
import { niceStep, timeLabel, timingLayout, timingProblems } from "./timing";

const data: TimingData = {
  unit: "s",
  end: 10,
  lanes: [
    {
      id: "a",
      name: "User",
      states: ["Busy", "Idle"],
      changes: [
        { at: 4, state: "Busy" },
        { at: 0, state: "Idle" },
        { at: 6, state: "Gone" },
      ],
    },
  ],
};

describe("timing diagrams", () => {
  it("step between states over time, as the export draws them", () => {
    const g = timingLayout(data, 400, 200);
    expect([g.x0, g.x1, g.axisY]).toEqual([188, 380, 170]);
    const [busy, idle] = g.lanes[0].rows.map((r) => r.y);
    expect(busy).toBeLessThan(idle);
    const at4 = 188 + 0.4 * 192;
    expect(g.lanes[0].points).toEqual([[188, idle], [at4, idle], [at4, busy], [380, busy]]);
    expect(g.ticks.map((t) => t.value)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it("have round steps on the axis", () => {
    expect([niceStep(10), niceStep(100), niceStep(3)]).toEqual([2, 20, 0.5]);
    expect([timeLabel(0.1 + 0.2), timeLabel(4)]).toEqual(["0.3", "4"]);
  });

  it("point out changes to unknown states and outside the axis", () => {
    const t = { ...data, lanes: [{ ...data.lanes[0], changes: [...data.lanes[0].changes, { at: 12, state: "Idle" }] }] };
    expect(timingProblems(t)).toEqual(["“User” goes into “Gone” at 6, a state it does not have", "“User” changes at 12, outside the axis (0 to 10)"]);
  });
});
