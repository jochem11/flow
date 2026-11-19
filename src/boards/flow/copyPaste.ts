// Copy, cut and paste on a flowchart (App.tsx hands them over through
// boards/registry.ts): blocks of this app, pictures, a diagram from another
// tool (Mermaid, draw.io, Excalidraw), or text, a block per line.

import { addImages, copyImage, isImageFile } from "../../core/files";
import { openDoc } from "../../workspace/workspace";
import { pastePoint } from "./camera";
import { diagramFormat, pasteDiagram } from "./pasteDiagram";
import { fromClipboard, onFlowCopy, onFlowPaste } from "./store";

export function copyFlow(e: ClipboardEvent, cut: boolean) {
  onFlowCopy(e, cut, openDoc()?.id);
}

export function pasteFlow(e: ClipboardEvent) {
  // Pictures from elsewhere (a screenshot, a copied image)
  const images = [...(e.clipboardData?.files ?? [])].filter(isImageFile);
  if (images.length) {
    e.preventDefault();
    void addImages(images, pastePoint());
    return;
  }
  // A diagram from another tool becomes blocks and lines
  const text = e.clipboardData?.getData("text/plain") ?? "";
  if (!fromClipboard(e, "flow") && diagramFormat(text)) {
    e.preventDefault();
    void pasteDiagram(text, pastePoint());
    return;
  }
  onFlowPaste(e, pastePoint(), openDoc()?.id, copyImage);
}
