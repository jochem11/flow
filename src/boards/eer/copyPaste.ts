// Copy, cut and paste on an EER diagram (App.tsx hands them over through
// boards/registry.ts): tables of this app, or tables written elsewhere (a
// Mermaid ER diagram, SQL or DBML).

import { pasteTables, tablesFormat } from "../flow/pasteDiagram";
import { fromClipboard, putOnClipboard } from "../flow/store";
import { copyEerSelection, deleteEerSelection, type EerClip, eerPastePoint, pasteEer } from "./eer";

export function copyEer(e: ClipboardEvent, cut: boolean) {
  const clip = copyEerSelection();
  if (!clip) return;
  putOnClipboard(e, clip, clip.entities.map((t) => t.name).join("\n"));
  if (cut) deleteEerSelection();
}

export function pasteEerFrom(e: ClipboardEvent) {
  const clip = fromClipboard<EerClip>(e, "eer");
  if (clip) {
    e.preventDefault();
    pasteEer(clip, eerPastePoint());
    return;
  }
  const text = e.clipboardData?.getData("text/plain") ?? "";
  if (tablesFormat(text)) {
    e.preventDefault();
    void pasteTables(text, eerPastePoint());
  }
}
