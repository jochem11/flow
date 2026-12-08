// The sums of a project's time report (TimeReport.tsx): the sessions from the
// server (server/src/routes/time.rs), on cards or not (research, meetings: an
// activity and a category instead), cut to the period, filtered, and added up per
// person, category, board, card, label, sprint or day; a week as a grid; one line
// per session; and those as CSV. Plain functions, so they are tested on their own.
//
// Days are the browser's own (local time); a session past midnight counts on both days.

import type { TimeBoard, TimeCard, TimeEntryRow, TimeReport } from "../../core/types";

export const HOUR = 3_600_000;

/** A period: from (inclusive) until (exclusive), in ms */
export interface Period {
  from: number;
  to: number;
}

export type Preset = "today" | "thisWeek" | "lastWeek" | "thisMonth" | "lastMonth";

/** Midnight at the start of the day of `t` (local time) */
export const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** Midnight `n` days after the day of `t` (counted in days, so summer time does not shift it) */
export const addDays = (t: number, n: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
};
/** The Monday the week of `t` starts on */
export const startOfWeek = (t: number) => addDays(startOfDay(t), -((new Date(t).getDay() + 6) % 7));
/** `YYYY-MM-DD` of `t`, local time */
export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The period a preset stands for, around `now` */
export function presetPeriod(p: Preset, now: number): Period {
  const today = startOfDay(now);
  const d = new Date(now);
  switch (p) {
    case "today":
      return { from: today, to: addDays(today, 1) };
    case "thisWeek":
      return { from: startOfWeek(now), to: addDays(startOfWeek(now), 7) };
    case "lastWeek":
      return { from: addDays(startOfWeek(now), -7), to: startOfWeek(now) };
    case "thisMonth":
      return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() };
    case "lastMonth":
      return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), to: new Date(d.getFullYear(), d.getMonth(), 1).getTime() };
  }
}

// ---------- the sessions, cut to the period and filtered ----------

/** What a report can be narrowed down to; an empty field: everything */
export interface Filters {
  person?: string;
  /** See `categoryOf` */
  category?: string;
  /** A board id; "" for time not on a card and not about a board */
  board?: string;
  /** `boardId/cardId` */
  card?: string;
  label?: string;
  sprint?: string;
}

/** The key of a person: their user id ("" for sessions without one, from the desktop app's own files) */
export const personKey = (e: TimeEntryRow) => e.userId ?? "";
export const personName = (e: TimeEntryRow) => e.userName || "Someone";
/** A card's sprint as a filter key ("" for the backlog; time not on a card has its own) */
export const NOT_ON_A_CARD = "\u0000free";
const sprintKey = (c: TimeCard | null) => (c ? (c.sprint ?? "") : NOT_ON_A_CARD);

/** The category of a session as [key, name]: time on cards is one, the rest by the category it was given */
export const CARDS = "\u0000cards";
export function categoryOfEntry(e: TimeEntryRow): [string, string] {
  if (e.cardId) return [CARDS, "Backlog items"];
  const c = e.category?.trim() ?? "";
  return [c, c || "No category"];
}
export const categoryOf = (p: { entry: TimeEntryRow }) => categoryOfEntry(p.entry);

/** What a session not on a card was: its activity, else its category */
export const activityName = (e: TimeEntryRow) => e.activity?.trim() || e.category?.trim() || "Time";

/** A session with its card (none: time not on a card) and board (none: not about one), and the part of it inside the period */
export interface Piece {
  entry: TimeEntryRow;
  card: TimeCard | null;
  board: TimeBoard | null;
  start: number;
  end: number;
  ms: number;
  /** Still running */
  running: boolean;
}

/** The sessions of the report inside the period (cut to it) that pass the filters, oldest first. */
export function pieces(report: TimeReport, period: Period, filters: Filters, now: number): Piece[] {
  const cards = new Map(report.cards.map((c) => [c.id + "\u0000" + c.boardId, c]));
  const boards = new Map(report.boards.map((b) => [b.id, b]));
  const out: Piece[] = [];
  for (const entry of report.entries) {
    const card = entry.cardId ? cards.get(entry.cardId + "\u0000" + entry.boardId) : null;
    const board = entry.boardId ? (boards.get(entry.boardId) ?? null) : null;
    // A card's session needs its card and board
    if (entry.cardId && (!card || !board)) continue;
    const labels = card?.labels ?? [];
    if (filters.person !== undefined && personKey(entry) !== filters.person) continue;
    if (filters.category !== undefined && categoryOfEntry(entry)[0] !== filters.category) continue;
    if (filters.board !== undefined && (entry.boardId ?? "") !== filters.board) continue;
    if (filters.card !== undefined && `${entry.boardId}/${entry.cardId}` !== filters.card) continue;
    if (filters.label !== undefined && !(filters.label === "" ? labels.length === 0 : labels.includes(filters.label))) continue;
    if (filters.sprint !== undefined && sprintKey(card ?? null) !== filters.sprint) continue;
    const running = entry.endedAt == null;
    const start = Math.max(entry.startedAt, period.from);
    // A timer started after `now` was taken still shows (at 0 so far)
    const end = Math.max(Math.min(entry.endedAt ?? now, period.to), running && entry.startedAt < period.to ? start : -Infinity);
    if (end < start || (end === start && !running)) continue;
    out.push({ entry, card: card ?? null, board, start, end, ms: end - start, running });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** A span of time spread over the days it touches: [day key, ms] per day */
export function perDay(start: number, end: number): [string, number][] {
  const out: [string, number][] = [];
  let t = start;
  while (t < end) {
    const next = Math.min(end, addDays(startOfDay(t), 1));
    out.push([dayKey(t), next - t]);
    t = next;
  }
  return out;
}

// ---------- grouping ----------

export type GroupBy = "person" | "category" | "board" | "card" | "label" | "sprint" | "day";

export const GROUP_NAMES: Record<GroupBy, string> = {
  person: "Person",
  category: "Category",
  board: "Board",
  card: "Card or activity",
  label: "Label",
  sprint: "Sprint",
  day: "Day",
};

/** The group(s) a piece of time falls in, as [key, name, ms]. A card with two labels counts for both. */
function groupsOf(p: Piece, by: GroupBy): [string, string, number][] {
  switch (by) {
    case "person":
      return [[personKey(p.entry), personName(p.entry), p.ms]];
    case "category": {
      const [key, name] = categoryOf(p);
      return [[key, name, p.ms]];
    }
    case "board":
      return p.board ? [[p.board.id, p.board.name, p.ms]] : [["", "No board", p.ms]];
    case "card":
      // Time not on a card: one group per category and activity
      return p.card && p.board
        ? [[p.board.id + "/" + p.card.id, cardName(p.card), p.ms]]
        : [[`${NOT_ON_A_CARD}/${p.entry.category ?? ""}/${activityName(p.entry)}`, activityName(p.entry), p.ms]];
    case "label":
      return p.card?.labels.length ? p.card.labels.map((l) => [l, l, p.ms]) : [["", "No label", p.ms]];
    case "sprint":
      return [[sprintKey(p.card), p.card ? (p.card.sprint ?? "Backlog") : "Not on a card", p.ms]];
    case "day":
      return perDay(p.start, p.end).map(([d, ms]) => [d, d, ms]);
  }
}

export const cardName = (c: TimeCard) => (c.ticket ? `${c.ticket} ${c.title}` : c.title);

export interface Group {
  key: string;
  name: string;
  ms: number;
  /** The cards time was spent on in it (time not on a card does not count) */
  cards: number;
  /** For a card: its estimate and total as the board shows them */
  card?: TimeCard;
  children?: Group[];
}

/**
 * Time per group, most first (days in order of date), each with its subgroups
 * when `sub` is given (Person, then Board in each person, …).
 */
export function summarize(list: Piece[], by: GroupBy, sub?: GroupBy): Group[] {
  const groups = new Map<string, { group: Group; cards: Set<string>; pieces: Piece[] }>();
  for (const p of list) {
    for (const [key, name, ms] of groupsOf(p, by)) {
      let g = groups.get(key);
      if (!g) {
        g = { group: { key, name, ms: 0, cards: 0, ...(by === "card" && p.card ? { card: p.card } : {}) }, cards: new Set(), pieces: [] };
        groups.set(key, g);
      }
      g.group.ms += ms;
      if (p.card && p.board) g.cards.add(p.board.id + "/" + p.card.id);
      // Only the part in this group goes into its subgroups (a day's part of a session)
      g.pieces.push(by === "day" ? { ...p, ...dayPart(p, key) } : p);
    }
  }
  const out = [...groups.values()].map(({ group, cards, pieces: ps }) => ({
    ...group,
    cards: cards.size,
    ...(sub && sub !== by ? { children: summarize(ps, sub) } : {}),
  }));
  return by === "day" ? out.sort((a, b) => a.key.localeCompare(b.key)) : out.sort((a, b) => b.ms - a.ms || a.name.localeCompare(b.name));
}

/** The part of a piece on one day */
function dayPart(p: Piece, day: string): Pick<Piece, "start" | "end" | "ms"> {
  const [y, m, d] = day.split("-").map(Number);
  const from = new Date(y, m - 1, d).getTime();
  const start = Math.max(p.start, from);
  const end = Math.min(p.end, addDays(from, 1));
  return { start, end, ms: Math.max(0, end - start) };
}

export const totalMs = (list: Piece[]) => list.reduce((s, p) => s + p.ms, 0);

// ---------- a week as a grid ----------

export interface WeekRow {
  key: string;
  name: string;
  /** Monday to Sunday */
  days: number[];
  total: number;
}

/** The week from `monday`: a row per person or card, a column per day. */
export function week(list: Piece[], monday: number, rows: "person" | "card"): { days: number[]; rows: WeekRow[]; totals: number[]; total: number } {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const keys = days.map(dayKey);
  const byKey = new Map<string, WeekRow>();
  for (const p of list) {
    const [key, name] = groupsOf(p, rows)[0];
    const row = byKey.get(key) ?? { key, name, days: [0, 0, 0, 0, 0, 0, 0], total: 0 };
    for (const [day, ms] of perDay(p.start, p.end)) {
      const i = keys.indexOf(day);
      if (i < 0) continue;
      row.days[i] += ms;
      row.total += ms;
    }
    if (row.total) byKey.set(key, row);
  }
  const out = [...byKey.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const totals = keys.map((_, i) => out.reduce((s, r) => s + r.days[i], 0));
  return { days, rows: out, totals, total: totals.reduce((a, b) => a + b, 0) };
}

/** Most series a chart shows (its palette); the rest are "Other" */
export const MAX_SERIES = 8;

/**
 * Time per day (or per week, from Monday) and per series (person or board), for
 * the chart: every day or week of the period, in order. Series in order of name, so
 * each keeps its color when a filter takes others away; past MAX_SERIES, the
 * smallest go together as "Other" (last).
 */
export function chartData(
  list: Piece[],
  period: Period,
  series: "person" | "board",
  bucket: "day" | "week" = "day",
): { buckets: { key: string; from: number }[]; series: { key: string; name: string; ms: number[] }[] } {
  const buckets: { key: string; from: number }[] = [];
  const first = bucket === "week" ? startOfWeek(period.from) : startOfDay(period.from);
  for (let t = first; t < period.to; t = addDays(t, bucket === "week" ? 7 : 1)) buckets.push({ key: dayKey(t), from: t });
  const index = new Map<string, number>();
  for (let i = 0; i < buckets.length; i++) {
    for (let d = 0; d < (bucket === "week" ? 7 : 1); d++) index.set(dayKey(addDays(buckets[i].from, d)), i);
  }
  const bySeries = new Map<string, { key: string; name: string; ms: number[] }>();
  for (const p of list) {
    const [key, name] = groupsOf(p, series)[0];
    const s = bySeries.get(key) ?? { key, name, ms: buckets.map(() => 0) };
    for (const [day, ms] of perDay(p.start, p.end)) {
      const i = index.get(day);
      if (i !== undefined) s.ms[i] += ms;
    }
    bySeries.set(key, s);
  }
  const total = (s: { ms: number[] }) => s.ms.reduce((a, b) => a + b, 0);
  let out = [...bySeries.values()];
  if (out.length > MAX_SERIES) {
    const kept = new Set([...out].sort((a, b) => total(b) - total(a)).slice(0, MAX_SERIES - 1).map((s) => s.key));
    const other = { key: "\u0000other", name: "Other", ms: buckets.map(() => 0) };
    for (const s of out) if (!kept.has(s.key)) s.ms.forEach((v, i) => (other.ms[i] += v));
    out = [...out.filter((s) => kept.has(s.key)).sort((a, b) => a.name.localeCompare(b.name)), other];
  } else out.sort((a, b) => a.name.localeCompare(b.name));
  return { buckets, series: out };
}

// ---------- CSV ----------

/** Hours as `h:mm` */
export const hmm = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};
const hours = (ms: number) => (Math.round((ms / HOUR) * 100) / 100).toFixed(2);
const time = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** A CSV field: quoted when it has a comma, quote or line break */
const field = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** Lines of fields as CSV, with a BOM so that Excel reads the letters right */
export const toCsv = (rows: string[][]) => "﻿" + rows.map((r) => r.map(field).join(",")).join("\r\n") + "\r\n";

/** One line per session (the Detailed tab) */
export function detailedCsv(list: Piece[]): string {
  return toCsv([
    ["Date", "Start", "End", "Duration (h)", "Duration (h:mm)", "Person", "Category", "Activity", "Board", "Ticket", "Card", "Column", "Labels", "Sprint", "Note"],
    ...list.map((p) => [
      dayKey(p.start),
      time(p.start),
      p.running ? "running" : time(p.end),
      hours(p.ms),
      hmm(p.ms),
      personName(p.entry),
      categoryOf(p)[1],
      p.card ? "" : (p.entry.activity ?? ""),
      p.board?.name ?? "",
      p.card?.ticket ?? "",
      p.card?.title ?? "",
      p.card?.column ?? "",
      p.card?.labels.join("; ") ?? "",
      p.card?.sprint ?? "",
      p.entry.note ?? "",
    ]),
  ]);
}

/** The groups and their subgroups (the Summary tab) */
export function summaryCsv(groups: Group[], by: GroupBy, sub?: GroupBy): string {
  const head = sub && sub !== by ? [GROUP_NAMES[by], GROUP_NAMES[sub]] : [GROUP_NAMES[by]];
  const rows: string[][] = [[...head, "Duration (h)", "Duration (h:mm)", "Cards"]];
  for (const g of groups) {
    if (g.children?.length) for (const c of g.children) rows.push([g.name, c.name, hours(c.ms), hmm(c.ms), String(c.cards)]);
    else rows.push([g.name, ...(head.length > 1 ? [""] : []), hours(g.ms), hmm(g.ms), String(g.cards)]);
  }
  return toCsv(rows);
}

/** The period as text for a file name: `2026-12-01 to 2026-12-07` */
export const periodName = (p: Period) => `${dayKey(p.from)} to ${dayKey(p.to - 1)}`;

