// Flow on a kanban board, from what the server kept of its cards (card events):
// how many cards were in each column at the end of each day (cumulative flow), and
// how long cards took to get done: from started (out of the first column) to done
// (cycle time), and from added to done (lead time). Pure: no state here.

import type { CardEvent, KanbanCard, KanbanColumn } from "../../core/types";
import { addDays, startOfDay, type Period } from "../../workspace/time/sums";

const DAY = 86_400_000;

/**
 * The events of the work: not of epics, which group it (the server keeps none for
 * them now; a board from before that may have some, and a card may have become one).
 */
export function workEvents(events: CardEvent[], columns: { cards: Pick<KanbanCard, "id" | "isEpic">[] }[]): CardEvent[] {
  const epics = new Set(columns.flatMap((c) => c.cards.filter((x) => x.isEpic).map((x) => x.id)));
  return epics.size ? events.filter((e) => !epics.has(e.cardId)) : events;
}

export interface CumulativeFlow {
  /** The start of each day (local midnight) */
  days: number[];
  /** Per column, from the bottom of the chart up: done first, then back through the board (the last step nearest to done) */
  series: { column: string; title: string; done: boolean; counts: number[] }[];
}

export function cumulativeFlow(columns: Pick<KanbanColumn, "id" | "title" | "done">[], events: CardEvent[], period: Period): CumulativeFlow {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const where = new Map<string, string>();
  const days: number[] = [];
  for (let d = startOfDay(period.from); d < period.to; d = addDays(d, 1)) days.push(d);
  const ordered = [...columns.filter((c) => c.done), ...columns.filter((c) => !c.done).reverse()];
  const counts = new Map(ordered.map((c) => [c.id, [] as number[]]));
  let i = 0;
  for (const day of days) {
    const end = addDays(day, 1);
    for (; i < sorted.length && sorted[i].at < end; i++) {
      const e = sorted[i];
      if (e.kind === "added" || e.kind === "moved") where.set(e.cardId, e.to ?? "");
      else if (e.kind === "removed") where.delete(e.cardId);
    }
    const tally = new Map<string, number>();
    for (const col of where.values()) tally.set(col, (tally.get(col) ?? 0) + 1);
    for (const c of ordered) counts.get(c.id)!.push(tally.get(c.id) ?? 0);
  }
  return { days, series: ordered.map((c) => ({ column: c.id, title: c.title, done: !!c.done, counts: counts.get(c.id)! })) };
}

export interface CardTime {
  cardId: string;
  doneAt: number;
  /** Days from leaving the first column to done; none when it never was in progress */
  cycleDays: number | null;
  /** Days from added to done */
  leadDays: number | null;
}

/** How long the cards done in the period took; `columns` in board order (the first is "not started") */
export function cardTimes(columns: Pick<KanbanColumn, "id">[], events: CardEvent[], period: Period): CardTime[] {
  const first = columns[0]?.id;
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const added = new Map<string, number>();
  const started = new Map<string, number>();
  const done = new Map<string, number>();
  for (const e of sorted) {
    if (e.kind === "added" && !added.has(e.cardId)) added.set(e.cardId, e.at);
    if (e.kind === "moved" && e.to !== first && !started.has(e.cardId)) started.set(e.cardId, e.at);
    if (e.kind === "done") done.set(e.cardId, e.at);
    // Reopened: not done (yet) again
    if (e.kind === "reopened") done.delete(e.cardId);
  }
  const out: CardTime[] = [];
  for (const [cardId, at] of done) {
    if (at < period.from || at >= period.to) continue;
    // Added and done at once: how the board was when its history began, no time to tell
    const a = added.get(cardId);
    if (a != null && Math.abs(a - at) < 1000) continue;
    const s = started.get(cardId);
    out.push({ cardId, doneAt: at, cycleDays: s != null && s <= at ? round((at - s) / DAY) : null, leadDays: a != null ? round((at - a) / DAY) : null });
  }
  return out.sort((x, y) => y.doneAt - x.doneAt);
}

const round = (n: number) => Math.round(n * 10) / 10;

/** The value under which `p` (0–1) of the numbers fall (nearest rank); none without numbers */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}
