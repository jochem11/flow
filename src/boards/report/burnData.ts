// The work of a kanban board over time, for burn charts (GET /documents/{id}/burn):
// one request per board, shared by the blocks and the kanban Summary that show it.
// Read again when the window comes back into view, and after the open board saved.

import { createEffect, createResource, createRoot, createSignal, on, type Accessor } from "solid-js";
import { get } from "../../core/server";
import type { BurnData } from "../../core/types";
import { saveState } from "../../workspace/workspace";
import { focusRev } from "./timeData";

const [savedRev, setSavedRev] = createSignal(0);
/** Moves on each time the open board was saved (what the server keeps of it changed) */
export { savedRev };
createRoot(() => createEffect(on(saveState, (s) => s.kind === "saved" && setSavedRev((n) => n + 1), { defer: true })));

const cache = new Map<string, Promise<BurnData>>();

function load(path: string, key: string): Promise<BurnData> {
  let p = cache.get(key);
  if (!p) {
    if (cache.size > 40) cache.clear();
    p = get<BurnData>(path);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** A board's burn data (none: no board) */
export function useBurnData(boardId: Accessor<string | null | undefined>) {
  const [data] = createResource(
    () => (boardId() ? `/documents/${boardId()}/burn#${savedRev()}.${focusRev()}` : null),
    (key) => load(key.split("#")[0], key),
  );
  return data;
}
