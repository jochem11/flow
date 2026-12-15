// Which cards of a sprint a Cards block lists (blocks: cardsBlock.tsx): the ones done
// (the Increment), the ones not done, or all. A completed sprint keeps its done cards;
// the others went on to another sprint or the backlog, so those come from what the
// server kept of the cards (card events: into another sprint, out of this one).

import type { CardEvent, CardsShow, KanbanCard, KanbanDoc, Sprint } from "../../core/types";

export interface SprintCard {
  card: KanbanCard;
  done: boolean;
  /** Its column now */
  column: string;
}

/** The sprint a block means: the one picked, else the active one, else the last completed */
export function sprintFor(doc: KanbanDoc, picked: string | null | undefined): Sprint | undefined {
  const all = doc.sprints ?? [];
  if (picked) return all.find((s) => s.id === picked);
  return all.find((s) => s.state === "active") ?? [...all].reverse().find((s) => s.state === "done");
}

export function sprintCards(doc: KanbanDoc, sprint: Sprint, events: CardEvent[], show: CardsShow): SprintCard[] {
  const all = doc.columns.flatMap((col) => col.cards.map((card) => ({ card, done: !!col.done, column: col.title })));
  const inIt = all.filter((x) => x.card.sprintId === sprint.id);
  // Gone on from it: into another sprint (or the backlog) after being in this one
  const left = new Set(events.filter((e) => e.kind === "sprint" && e.from === sprint.id).map((e) => e.cardId));
  const carried = sprint.state === "done" ? all.filter((x) => left.has(x.card.id) && x.card.sprintId !== sprint.id) : [];
  const list = [...inIt, ...carried.map((x) => ({ ...x, done: false }))];
  return show === "all" ? list : list.filter((x) => x.done === (show === "done"));
}
