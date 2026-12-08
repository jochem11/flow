import { describe, expect, it } from "vitest";
import type { TimeCard, TimeEntryRow, TimeReport } from "../../core/types";
import { CARDS, chartData, detailedCsv, hmm, perDay, pieces, presetPeriod, startOfWeek, summarize, summaryCsv, toCsv, week, HOUR } from "./sums";

// Local times, so the tests hold in every time zone
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

const card = (id: string, extra: Partial<TimeCard> = {}): TimeCard => ({
  id,
  boardId: "b1",
  ticket: null,
  title: id,
  column: "Doing",
  done: false,
  labels: [],
  sprint: null,
  expectedHours: null,
  spentHours: 0,
  undatedHours: 0,
  ...extra,
});
const entry = (id: string, cardId: string, user: string, from: number, to: number | null, extra: Partial<TimeEntryRow> = {}): TimeEntryRow => ({
  id,
  cardId,
  boardId: "b1",
  userId: user,
  userName: user.toUpperCase(),
  startedAt: from,
  endedAt: to,
  note: "",
  activity: null,
  category: null,
  ...extra,
});
/** Time not on a card */
const free = (id: string, user: string, from: number, to: number, category: string, activity: string, boardId: string | null = null): TimeEntryRow =>
  entry(id, "", user, from, to, { cardId: null, boardId, category, activity });

// Monday 7 December 2026 is the start of the week
const report: TimeReport = {
  boards: [
    { id: "b1", name: "Web" },
    { id: "b2", name: "App" },
  ],
  cards: [
    card("login", { ticket: "WEB-1", labels: ["Bug", "Urgent"], sprint: "Sprint 1", expectedHours: 4 }),
    card("signup", { ticket: "WEB-2" }),
    card("icons", { boardId: "b2", labels: ["Design"] }),
  ],
  entries: [
    entry("e1", "login", "ann", at(7, 9), at(7, 11)), // Mon 2h
    entry("e2", "login", "bo", at(8, 22), at(9, 2)), // Tue 22:00 to Wed 2:00: 2h + 2h
    entry("e3", "signup", "ann", at(9, 13), at(9, 14, 30), { note: 'Fixed "this", and that' }), // Wed 1.5h
    entry("e4", "icons", "bo", at(10, 10), null, { boardId: "b2" }), // Thu, running
  ],
  categories: [],
};
// The same, with time not on a card: research on no board, a meeting about the "App" board
const withFree: TimeReport = {
  ...report,
  entries: [...report.entries, free("f1", "ann", at(11, 9), at(11, 12), "Research", "Payment providers"), free("f2", "bo", at(11, 14), at(11, 15), "Meeting", "Planning", "b2")],
  categories: ["Research", "Meeting"],
};
const now = at(10, 12); // Thursday noon: e4 has run 2h
const thisWeek = { from: at(7, 0), to: at(14, 0) };

describe("time report", () => {
  it("knows the periods", () => {
    const wed = at(9, 15);
    expect(presetPeriod("today", wed)).toEqual({ from: at(9, 0), to: at(10, 0) });
    expect(presetPeriod("thisWeek", wed)).toEqual(thisWeek);
    expect(presetPeriod("lastWeek", wed)).toEqual({ from: at(0, 0), to: at(7, 0) });
    expect(presetPeriod("thisMonth", wed)).toEqual({ from: at(1, 0), to: new Date(2027, 0, 1).getTime() });
    expect(startOfWeek(at(13, 23))).toBe(at(7, 0)); // a Sunday still belongs to the week before
  });

  it("cuts sessions to the period and filters them", () => {
    const all = pieces(report, thisWeek, {}, now);
    expect(all.map((p) => [p.entry.id, p.ms / HOUR])).toEqual([["e1", 2], ["e2", 4], ["e3", 1.5], ["e4", 2]]);
    expect(all.find((p) => p.entry.id === "e4")!.running).toBe(true);
    // Only Wednesday: the part of e2 after midnight, and e3
    const wed = pieces(report, { from: at(9, 0), to: at(10, 0) }, {}, now);
    expect(wed.map((p) => [p.entry.id, p.ms / HOUR])).toEqual([["e2", 2], ["e3", 1.5]]);
    expect(pieces(report, thisWeek, { person: "bo" }, now).map((p) => p.entry.id)).toEqual(["e2", "e4"]);
    expect(pieces(report, thisWeek, { board: "b2" }, now).map((p) => p.entry.id)).toEqual(["e4"]);
    expect(pieces(report, thisWeek, { card: "b1/login" }, now).map((p) => p.entry.id)).toEqual(["e1", "e2"]);
    expect(pieces(report, thisWeek, { label: "Bug" }, now).map((p) => p.entry.id)).toEqual(["e1", "e2"]);
    expect(pieces(report, thisWeek, { label: "" }, now).map((p) => p.entry.id)).toEqual(["e3"]);
    expect(pieces(report, thisWeek, { sprint: "" }, now).map((p) => p.entry.id)).toEqual(["e3", "e4"]);
  });

  it("shows a timer that started after now was taken", () => {
    const late: TimeReport = { ...report, entries: [entry("late", "signup", "ann", now + 5_000, null)] };
    expect(pieces(late, thisWeek, {}, now).map((p) => [p.entry.id, p.ms, p.running])).toEqual([["late", 0, true]]);
    // but not one that starts after the period
    expect(pieces(late, { from: at(7, 0), to: at(8, 0) }, {}, now)).toEqual([]);
  });

  it("spreads a session over the days it touches", () => {
    expect(perDay(at(8, 22), at(9, 2))).toEqual([
      ["2026-12-08", 2 * HOUR],
      ["2026-12-09", 2 * HOUR],
    ]);
  });

  it("adds up per group, with subgroups", () => {
    const all = pieces(report, thisWeek, {}, now);
    const people = summarize(all, "person", "board");
    expect(people.map((g) => [g.name, g.ms / HOUR, g.cards])).toEqual([["BO", 6, 2], ["ANN", 3.5, 2]]);
    expect(people[0].children!.map((g) => [g.name, g.ms / HOUR])).toEqual([["Web", 4], ["App", 2]]);
    // A card with two labels counts for both
    expect(summarize(all, "label").map((g) => [g.name, g.ms / HOUR])).toEqual([["Bug", 6], ["Urgent", 6], ["Design", 2], ["No label", 1.5]]);
    // Days in order, with the night of e2 split over Tuesday and Wednesday
    const days = summarize(all, "day", "person");
    expect(days.map((g) => [g.key, g.ms / HOUR])).toEqual([["2026-12-07", 2], ["2026-12-08", 2], ["2026-12-09", 3.5], ["2026-12-10", 2]]);
    expect(days[2].children!.map((g) => [g.name, g.ms / HOUR])).toEqual([["BO", 2], ["ANN", 1.5]]);
    expect(summarize(all, "card")[0].card?.ticket).toBe("WEB-1");
  });

  it("makes a week grid", () => {
    const w = week(pieces(report, thisWeek, {}, now), at(7, 0), "person");
    expect(w.rows.map((r) => [r.name, r.days.map((d) => d / HOUR)])).toEqual([
      ["BO", [0, 2, 2, 2, 0, 0, 0]],
      ["ANN", [2, 0, 1.5, 0, 0, 0, 0]],
    ]);
    expect(w.totals.map((d) => d / HOUR)).toEqual([2, 2, 3.5, 2, 0, 0, 0]);
    expect(w.total / HOUR).toBe(9.5);
  });

  it("makes chart series per day or week, in order of name", () => {
    const c = chartData(pieces(report, thisWeek, {}, now), thisWeek, "board");
    expect(c.buckets).toHaveLength(7);
    expect(c.series.map((s) => [s.name, s.ms.map((d) => d / HOUR)])).toEqual([
      ["App", [0, 0, 0, 2, 0, 0, 0]],
      ["Web", [2, 2, 3.5, 0, 0, 0, 0]],
    ]);
    const month = { from: at(1, 0), to: new Date(2027, 0, 1).getTime() };
    const weeks = chartData(pieces(report, month, {}, now), month, "person", "week");
    // 1 December is a Tuesday: weeks from 30 November
    expect(weeks.buckets[0].key).toBe("2026-11-30");
    expect(weeks.series.map((s) => [s.name, s.ms.map((d) => d / HOUR)])).toEqual([
      ["ANN", [0, 3.5, 0, 0, 0]],
      ["BO", [0, 6, 0, 0, 0]],
    ]);
  });

  it("puts the smallest series together as Other past eight", () => {
    const many: TimeReport = {
      ...report,
      entries: Array.from({ length: 10 }, (_, i) => entry(`m${i}`, "signup", `p${i}`, at(7, 8), at(7, 8, 10 + i))),
    };
    const c = chartData(pieces(many, thisWeek, {}, now), thisWeek, "person");
    expect(c.series).toHaveLength(8);
    expect(c.series[7].name).toBe("Other");
    expect(c.series.slice(0, 7).map((s) => s.name)).toEqual(["P3", "P4", "P5", "P6", "P7", "P8", "P9"]);
  });

  it("counts time not on a card", () => {
    const all = pieces(withFree, thisWeek, {}, now);
    expect(all).toHaveLength(6);
    expect(all.find((p) => p.entry.id === "f1")!.card).toBeNull();
    expect(summarize(all, "category").map((g) => [g.name, g.ms / HOUR, g.cards])).toEqual([["Backlog items", 9.5, 3], ["Research", 3, 0], ["Meeting", 1, 0]]);
    expect(summarize(all, "board").map((g) => [g.name, g.ms / HOUR])).toEqual([["Web", 7.5], ["App", 3], ["No board", 3]]);
    expect(summarize(all, "card").map((g) => g.name)).toContain("Payment providers");
    expect(summarize(all, "sprint").map((g) => [g.name, g.ms / HOUR])).toEqual([["Sprint 1", 6], ["Not on a card", 4], ["Backlog", 3.5]]);
    // Filters: a category, cards only, no board
    expect(pieces(withFree, thisWeek, { category: "Research" }, now).map((p) => p.entry.id)).toEqual(["f1"]);
    expect(pieces(withFree, thisWeek, { category: CARDS }, now)).toHaveLength(4);
    expect(pieces(withFree, thisWeek, { board: "" }, now).map((p) => p.entry.id)).toEqual(["f1"]);
    expect(pieces(withFree, thisWeek, { board: "b2" }, now).map((p) => p.entry.id)).toEqual(["e4", "f2"]);
    const csv = detailedCsv(pieces(withFree, thisWeek, { category: "Research" }, now)).slice(1).trim().split("\r\n");
    expect(csv[1]).toBe("2026-12-11,09:00,12:00,3.00,3:00,ANN,Research,Payment providers,,,,,,,");
  });

  it("writes CSV", () => {
    expect(hmm(1.5 * HOUR)).toBe("1:30");
    expect(toCsv([["a", "b,c"], ['say "hi"', "line\nbreak"]])).toBe('﻿a,"b,c"\r\n"say ""hi""","line\nbreak"\r\n');
    const lines = detailedCsv(pieces(report, thisWeek, {}, now)).slice(1).trim().split("\r\n");
    expect(lines[0]).toBe("Date,Start,End,Duration (h),Duration (h:mm),Person,Category,Activity,Board,Ticket,Card,Column,Labels,Sprint,Note");
    expect(lines[1]).toBe("2026-12-07,09:00,11:00,2.00,2:00,ANN,Backlog items,,Web,WEB-1,login,Doing,Bug; Urgent,Sprint 1,");
    expect(lines[3]).toContain('"Fixed ""this"", and that"');
    expect(lines[4]).toContain(",running,");
    const sum = summaryCsv(summarize(pieces(report, thisWeek, {}, now), "person", "board"), "person", "board").slice(1).trim().split("\r\n");
    expect(sum).toEqual(["Person,Board,Duration (h),Duration (h:mm),Cards", "BO,Web,4.00,4:00,1", "BO,App,2.00,2:00,1", "ANN,Web,3.50,3:30,2"]);
  });
});
