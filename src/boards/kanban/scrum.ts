// The rules of Scrum's commitments on a kanban board (Scrum Guide 2020): the
// Definition of Done a card must meet before it is done, and limits on the work in
// progress of a column. Pure: no state here (the store is kanban.ts).

import type { KanbanCard, KanbanColumn } from "../../core/types";

/** The lines of the Definition of Done a card does not meet yet (a line is checked by its text) */
export const openDod = (card: Pick<KanbanCard, "doneChecks">, dod: readonly string[] | null | undefined): string[] =>
  (dod ?? []).filter((line) => !(card.doneChecks ?? []).includes(line));

/** The lines of the Definition of Ready a card does not meet yet: not refined enough to plan */
export const openDor = (card: Pick<KanbanCard, "readyChecks">, dor: readonly string[] | null | undefined): string[] =>
  (dor ?? []).filter((line) => !(card.readyChecks ?? []).includes(line));

/** Whether moving a card from one column into another must meet the Definition of Done first */
export const needsDod = (from: Pick<KanbanColumn, "done">, to: Pick<KanbanColumn, "done">, card: Pick<KanbanCard, "doneChecks">, dod: readonly string[] | null | undefined) =>
  !!to.done && !from.done && openDod(card, dod).length > 0;

/** How full a column is against its WIP limit: none without a limit */
export function wip(count: number, limit: number | null | undefined): { text: string; over: boolean; full: boolean } | null {
  if (!limit) return null;
  return { text: `${count}/${limit}`, over: count > limit, full: count >= limit };
}

/** The lines of a Definition of Done as typed: one per line, trimmed, no empty or repeated ones */
export function dodLines(text: string): string[] {
  return [...new Set(text.split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean))];
}
