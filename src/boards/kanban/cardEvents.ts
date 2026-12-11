// What happened to the cards of the open board, from the server (GET
// /documents/{id}/card-events, server/src/routes/card_events.rs): read again after
// the board was saved, and when the window comes back into view.

import { createResource, type Accessor } from "solid-js";
import { get } from "../../core/server";
import type { CardEvent } from "../../core/types";
import { savedRev } from "../report/burnData";
import { focusRev } from "../report/timeData";

/** The changes of a board's cards from `from` (ms) on; none for a board not on the server */
export function useCardEvents(docId: Accessor<string | null | undefined>, from: Accessor<number>) {
  const [events] = createResource(
    () => (docId() ? `${docId()}|${from()}|${savedRev()}|${focusRev()}` : null),
    (key) => {
      const [id, since] = key.split("|");
      return get<CardEvent[]>(`/documents/${id}/card-events?from=${since}`);
    },
  );
  return events;
}
