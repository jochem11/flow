// The numbers behind Scrum's events (Scrum Guide 2020) on a kanban board: the
// velocity of completed sprints and the forecast it gives Sprint Planning, the
// hours the Developers have, and what the Daily Scrum looks at (what moved since
// the last working day, what is in progress, what is stuck). Pure: no state here.

import type { CardEvent, KanbanCard, KanbanColumn, Sprint } from "../../core/types";
import { stateOf } from "./tickets";

export interface Velocity {
  sprint: Sprint;
  /** Story points of the cards done in it (they stay with it when it is completed) */
  points: number;
  cards: number;
}

/** The completed sprints, oldest first, with what they got done */
export function velocities(sprints: Sprint[], cards: KanbanCard[], isDone: (c: KanbanCard) => boolean): Velocity[] {
  return sprints
    .filter((s) => stateOf(s) === "done")
    .map((sprint) => {
      const done = cards.filter((c) => c.sprintId === sprint.id && isDone(c));
      return { sprint, points: done.reduce((n, c) => n + (c.points ?? 0), 0), cards: done.length };
    });
}

/** What the next sprint can take on: the average of the last `n` completed sprints (none without any) */
export function forecast(list: Velocity[], n = 3): number | null {
  const last = list.slice(-n);
  if (!last.length) return null;
  return Math.round((last.reduce((s, v) => s + v.points, 0) / last.length) * 10) / 10;
}

/** The hours all of a sprint's people have */
export const capacityHours = (s: Pick<Sprint, "capacity">) => (s.capacity ?? []).reduce((n, c) => n + c.hours, 0);

/** The hours one person has in a sprint (none: not filled in) */
export const capacityOf = (s: Pick<Sprint, "capacity">, userId: string) => s.capacity?.find((c) => c.userId === userId)?.hours ?? null;

/** Midnight at the start of the working day before `now` (a Monday looks back to Friday) */
export function lastWorkday(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  do d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6);
  return d.getTime();
}

export interface DailyPerson {
  /** A user id; "" for cards nobody works on */
  userId: string;
  /** Done since the last working day */
  done: KanbanCard[];
  /** Into another column since then (not done) */
  moved: KanbanCard[];
  /** In a column between the first and done: what they work on now */
  doing: KanbanCard[];
  /** Waiting for another card, or in progress without moving for `staleDays` */
  stuck: { card: KanbanCard; why: string }[];
}

/**
 * The Daily Scrum of a sprint: per person, what changed since `since` and where
 * things stand. `columns` in board order; a card in the first column has not started.
 */
export function daily(cards: KanbanCard[], columns: KanbanColumn[], events: CardEvent[], since: number, now: number, staleDays = 2): DailyPerson[] {
  const colOf = new Map(columns.flatMap((col, i) => col.cards.map((c) => [c.id, { col, i }] as const)));
  // Added and done at once: how the board was when its history began, not work done then
  const added = new Map(events.filter((e) => e.kind === "added").map((e) => [e.cardId, e.at]));
  const recent = events.filter((e) => e.at >= since && !(e.kind === "done" && Math.abs((added.get(e.cardId) ?? -1e15) - e.at) < 1000));
  const lastMove = new Map<string, number>();
  for (const e of events) if (e.kind === "moved" || e.kind === "added") lastMove.set(e.cardId, Math.max(lastMove.get(e.cardId) ?? 0, e.at));
  const openIds = new Set(cards.filter((c) => !colOf.get(c.id)?.col.done).map((c) => c.id));
  const byPerson = new Map<string, DailyPerson>();
  const person = (id: string) => byPerson.get(id) ?? byPerson.set(id, { userId: id, done: [], moved: [], doing: [], stuck: [] }).get(id)!;

  for (const card of cards) {
    const at = colOf.get(card.id);
    if (!at) continue;
    const people = card.assigneeIds?.length ? card.assigneeIds : [""];
    const doneNow = recent.some((e) => e.cardId === card.id && e.kind === "done") && at.col.done;
    const movedNow = !doneNow && recent.some((e) => e.cardId === card.id && e.kind === "moved");
    const doing = !at.col.done && at.i > 0;
    const waitingFor = (card.blockedBy ?? []).filter((id) => openIds.has(id));
    const still = doing && now - (lastMove.get(card.id) ?? now) > staleDays * 86_400_000;
    for (const id of people) {
      const p = person(id);
      if (doneNow) p.done.push(card);
      if (movedNow) p.moved.push(card);
      if (doing) p.doing.push(card);
      if (!at.col.done && waitingFor.length) p.stuck.push({ card, why: `waits for ${waitingFor.length === 1 ? "a card" : `${waitingFor.length} cards`}` });
      else if (still) p.stuck.push({ card, why: `no move in ${Math.floor((now - lastMove.get(card.id)!) / 86_400_000)} days` });
    }
  }
  // People with something to say first; nobody's cards last
  return [...byPerson.values()]
    .filter((p) => p.done.length || p.moved.length || p.doing.length || p.stuck.length)
    .sort((a, b) => (a.userId === "" ? 1 : 0) - (b.userId === "" ? 1 : 0));
}
