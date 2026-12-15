// A kanban board of the project, for report blocks that show its work (cards,
// velocity, flow): the board a block names (none: the project's first), its content
// from the server, read again after saves and when the window comes back into view.

import { createResource, type Accessor } from "solid-js";
import { get } from "../../core/server";
import type { Document, KanbanDoc } from "../../core/types";
import { projectById } from "../../workspace/workspace";
import { kanbanBoards } from "./burnBlock";
import { savedRev } from "./burnData";
import { focusRev } from "./timeData";

export function useKanbanBoard(projectId: Accessor<string>, picked: Accessor<string | null | undefined>) {
  const onServer = () => !!projectById(projectId())?.role;
  const boardId = () => {
    const boards = kanbanBoards(projectId());
    return (boards.find((b) => b.id === picked()) ?? boards[0])?.id ?? null;
  };
  const [doc] = createResource(
    () => (onServer() && boardId() ? `${boardId()}|${savedRev()}|${focusRev()}` : null),
    async (key) => (await get<Document>(`/documents/${key.split("|")[0]}`)).content,
  );
  const board = (): KanbanDoc | null => {
    const c = doc();
    return c?.kind === "kanban" ? c.data : null;
  };
  return { onServer, boardId, doc, board };
}

/** The ids of the cards in a done column */
export const doneIds = (b: KanbanDoc) => new Set(b.columns.filter((c) => c.done).flatMap((c) => c.cards.map((x) => x.id)));
