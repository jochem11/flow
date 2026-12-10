// Burn-down and burn-up from the changes the server kept of a kanban board's work
// (GET /documents/{id}/burn, server/src/routes/burn.rs): a value per day, the
// state at the end of that day, and the ideal line. Pure, so it can be tested.

import type { BurnData, BurnEvent, BurnKind, BurnSprint, BurnTotals, BurnUnit } from "../../core/types";
import { addDays, startOfDay, type Period } from "../../workspace/time/sums";

/** A day of a burn chart: none where it is not known (yet) */
export interface BurnDay {
  /** Its start (local midnight, ms) */
  day: number;
  /** Down: the work left. Up: the work done. */
  value: number | null;
  /** All the work (the scope) */
  scope: number | null;
  /** Where the work would be, going evenly; none without dates */
  ideal: number | null;
}

export interface Burn {
  days: BurnDay[];
  /** The last state known in the span */
  total: number;
  done: number;
  /** Work added (or, below 0, taken out) since the first day */
  added: number;
  /** Days left after today (none: the span is over, or not a sprint) */
  daysLeft: number | null;
}

export const UNIT_NAMES: Record<BurnUnit, [string, string]> = {
  points: ["point", "points"],
  hours: ["hour", "hours"],
  cards: ["card", "cards"],
};

/** "3 points", "1 card", "4.5 hours" */
export const amount = (n: number, unit: BurnUnit) => {
  const v = Math.round(n * 10) / 10;
  return `${v} ${UNIT_NAMES[unit][v === 1 ? 0 : 1]}`;
};

export const valueOf = (t: BurnTotals, unit: BurnUnit) => (unit === "points" ? t.points : unit === "hours" ? t.hours : t.cards);

/** `YYYY-MM-DD` as local midnight */
export const dayStart = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).getTime();
};

/** The events of one sprint (none: the whole board), oldest first */
export const eventsOf = (data: BurnData, sprint: string | null) => data.events.filter((e) => (e.sprintId ?? null) === sprint);

/** What to count when the block does not say: story points when the cards have them, else hours, else cards */
export function pickUnit(events: BurnEvent[]): BurnUnit {
  const last = events[events.length - 1];
  if (!last) return "points";
  return last.total.points > 0 ? "points" : last.total.hours > 0 ? "hours" : "cards";
}

/** The active sprint, else none */
export const activeSprint = (data: BurnData): BurnSprint | undefined => data.sprints.find((s) => s.state === "active");

/**
 * The days a sprint's chart has: from its start to its end (or to when it was
 * completed, if later). Without dates: from its first change to today.
 */
export function sprintSpan(s: BurnSprint, events: BurnEvent[], now: number): { period: Period; dated: boolean } {
  const today = startOfDay(now);
  const completed = s.completedOn ? dayStart(s.completedOn) : null;
  if (s.startDate && s.endDate) {
    const end = Math.max(dayStart(s.endDate), completed ?? 0);
    return { period: { from: dayStart(s.startDate), to: addDays(end, 1) }, dated: true };
  }
  const first = events.length ? startOfDay(events[0].at) : today;
  const last = completed ?? today;
  return { period: { from: Math.min(first, last), to: addDays(last, 1) }, dated: false };
}

/**
 * The chart of a span: the state at the end of each day, until now (and, for a
 * completed sprint, until it was completed). `ideal` draws the line it would be on.
 */
export function burnDays(events: BurnEvent[], span: Period, unit: BurnUnit, kind: BurnKind, now: number, opts: { ideal: boolean; until?: number }): Burn {
  const stop = Math.min(now, opts.until ?? Infinity);
  const days: BurnDay[] = [];
  let i = 0;
  let last: BurnEvent | undefined;
  for (let d = startOfDay(span.from); d < span.to; d = addDays(d, 1)) {
    const end = addDays(d, 1);
    // Days not begun are not known yet
    if (d > stop) {
      days.push({ day: d, value: null, scope: null, ideal: null });
      continue;
    }
    while (i < events.length && events[i].at < Math.min(end, stop + 1)) last = events[i++];
    if (!last) {
      days.push({ day: d, value: null, scope: null, ideal: null });
      continue;
    }
    const total = valueOf(last.total, unit);
    const done = valueOf(last.done, unit);
    days.push({ day: d, value: kind === "down" ? total - done : done, scope: total, ideal: null });
  }
  const known = days.filter((x) => x.scope != null);
  const first = known[0];
  const end = known[known.length - 1];
  if (opts.ideal && first && days.length) {
    // Down: from the work there was at the start (none then, as when points came later:
    // all of it now) to nothing. Up: from nothing to all of it now.
    const from = kind === "down" ? first.scope! || end.scope! : 0;
    const to = kind === "down" ? 0 : end.scope!;
    const n = Math.max(1, days.length - 1);
    days.forEach((x, k) => (x.ideal = from + ((to - from) * k) / n));
  }
  const lastDay = days.length ? days[days.length - 1].day : 0;
  const today = startOfDay(now);
  return {
    days,
    total: end?.scope ?? 0,
    done: end ? (kind === "down" ? end.scope! - end.value! : end.value!) : 0,
    added: first && end ? end.scope! - first.scope! : 0,
    daysLeft: lastDay >= today && opts.until == null ? Math.round((lastDay - today) / 86_400_000) : null,
  };
}
