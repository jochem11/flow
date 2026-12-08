import { describe, expect, it } from "vitest";
import { budgetState } from "./budget";

describe("budget", () => {
  it("says what is left, or how much over", () => {
    expect(budgetState(30, 40)).toEqual({ spent: 30, budget: 40, rest: 10, over: false, percent: 75 });
    expect(budgetState(46, 40)).toMatchObject({ rest: 6, over: true, percent: 115 });
    expect(budgetState(40, 40)).toMatchObject({ rest: 0, over: false, percent: 100 });
    // No budget: nothing to be over
    expect(budgetState(5, 0)).toMatchObject({ over: false, percent: 0 });
    expect(budgetState(5, -3)).toMatchObject({ budget: 0, over: false });
  });
});
