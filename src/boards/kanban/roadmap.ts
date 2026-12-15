// Epics and releases on a kanban board: an epic is a large piece of work other cards
// are part of (card.epicId); a release is what goes out by a date (card.releaseId; a
// card in an epic goes with its epic's release unless it has one of its own).
// Pure: how far an epic or a release is. The view is KanbanRoadmap.tsx.

import type { KanbanCard, Release } from "../../core/types";

export interface Progress {
  cards: number;
  done: number;
  points: number;
  pointsDone: number;
}

const tally = (cards: KanbanCard[], isDone: (c: KanbanCard) => boolean): Progress =>
  cards.reduce(
    (p, c) => {
      const d = isDone(c);
      return { cards: p.cards + 1, done: p.done + (d ? 1 : 0), points: p.points + (c.points ?? 0), pointsDone: p.pointsDone + (d ? (c.points ?? 0) : 0) };
    },
    { cards: 0, done: 0, points: 0, pointsDone: 0 },
  );

/** The cards that are part of an epic */
export const cardsOf = (epicId: string, cards: KanbanCard[]) => cards.filter((c) => c.epicId === epicId && !c.isEpic);

/** How far an epic is: its cards, done and in points */
export const epicProgress = (epicId: string, cards: KanbanCard[], isDone: (c: KanbanCard) => boolean) => tally(cardsOf(epicId, cards), isDone);

/** The release a card goes out with: its own, else its epic's */
export function releaseOf(card: KanbanCard, byId: Map<string, KanbanCard>): string | null {
  if (card.releaseId) return card.releaseId;
  const epic = card.epicId ? byId.get(card.epicId) : undefined;
  return epic?.releaseId ?? null;
}

/** The cards (not the epics themselves) that go out with a release (none: with none) */
export function cardsIn(releaseId: string | null, cards: KanbanCard[]): KanbanCard[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  return cards.filter((c) => !c.isEpic && releaseOf(c, byId) === releaseId);
}

export const releaseProgress = (releaseId: string | null, cards: KanbanCard[], isDone: (c: KanbanCard) => boolean) => tally(cardsIn(releaseId, cards), isDone);

/** Releases by date, the ones without a date last */
export const byDate = (list: Release[]) => [...list].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.name.localeCompare(b.name));
