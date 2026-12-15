import { describe, expect, it } from "vitest";
import { currentRound, isRevealed, pointsOf, summarize } from "./poker";

describe("planning poker", () => {
  it("follows the round begun last, and whether it is turned over", () => {
    const states = [{ cardId: "a", round: 1, vote: "3" }, { cardId: "b", round: 5 }, null, { cardId: "b", round: 5, vote: "8", revealed: true }];
    expect(currentRound(states)).toEqual({ cardId: "b", round: 5 });
    expect(isRevealed(states, 5)).toBe(true);
    expect(isRevealed(states, 1)).toBe(false);
    expect(currentRound([])).toBeNull();
  });
  it("reads the deck", () => {
    expect([pointsOf("½"), pointsOf("13"), pointsOf("?"), pointsOf("☕")]).toEqual([0.5, 13, null, null]);
  });
  it("sums the votes up and suggests the most picked (the higher on a tie)", () => {
    expect(summarize(["3", "5", "5", "?", "8"])).toEqual({ numbers: [3, 5, 5, 8], min: 3, max: 8, average: 5.3, agreed: false, suggestion: 5 });
    expect(summarize(["3", "5"]).suggestion).toBe(5);
    expect(summarize(["8", "8", "☕"]).agreed).toBe(true);
    expect(summarize(["?"]).suggestion).toBeNull();
  });
});
