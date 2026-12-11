import { describe, expect, it } from "vitest";
import { dodLines, needsDod, openDod, wip } from "./scrum";

const DOD = ["Reviewed", "Tests pass", "Deployed to staging"];

describe("Definition of Done", () => {
  it("knows what a card does not meet yet", () => {
    expect(openDod({ doneChecks: ["Tests pass"] }, DOD)).toEqual(["Reviewed", "Deployed to staging"]);
    expect(openDod({}, [])).toEqual([]);
    expect(openDod({ doneChecks: DOD }, DOD)).toEqual([]);
  });
  it("asks only on the way into done, and only when something is open", () => {
    expect(needsDod({ done: false }, { done: true }, {}, DOD)).toBe(true);
    expect(needsDod({ done: false }, { done: true }, { doneChecks: DOD }, DOD)).toBe(false);
    expect(needsDod({ done: true }, { done: true }, {}, DOD)).toBe(false);
    expect(needsDod({ done: false }, { done: false }, {}, DOD)).toBe(false);
    expect(needsDod({ done: false }, { done: true }, {}, undefined)).toBe(false);
  });
  it("reads the lines as typed", () => {
    expect(dodLines("- Reviewed\n\n* Tests pass \n• Reviewed\n  Deployed  ")).toEqual(["Reviewed", "Tests pass", "Deployed"]);
  });
});

describe("WIP limits", () => {
  it("says how full a column is", () => {
    expect(wip(3, undefined)).toBeNull();
    expect(wip(3, 4)).toEqual({ text: "3/4", over: false, full: false });
    expect(wip(4, 4)).toEqual({ text: "4/4", over: false, full: true });
    expect(wip(5, 4)).toEqual({ text: "5/4", over: true, full: true });
  });
});
