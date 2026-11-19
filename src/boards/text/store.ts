// The open text document: its text as Markdown, and with all its formatting as
// HTML (see RichTextEditor and WordToolbar). Like the other boards' stores:
// `textRev` goes up on every change of ours, which the workspace saves.

import { createSignal } from "solid-js";
import type { TextDoc } from "../../core/types";

const [text, setTextRaw] = createSignal("");
/** The text with all its formatting (null: only its markdown, from before formatting was kept) */
const [textHtml, setTextHtml] = createSignal<string | null>(null);
const [textRev, setTextRev] = createSignal(0);
export { text, textHtml, textRev };

/** A change in the editor (ours): saved */
export function setText(markdown: string, html?: string) {
  setTextRaw(markdown);
  if (html !== undefined) setTextHtml(html);
  setTextRev((r) => r + 1);
}

/** A document's text into the store (opening it). Not a change. */
export function replaceText(doc: TextDoc) {
  setTextRaw(doc.markdown);
  setTextHtml(doc.html ?? null);
}

export const textSnapshot = (): TextDoc => ({ markdown: text(), ...(textHtml() !== null ? { html: textHtml() } : {}) });

// The open text document's editor, to put an old version in (set by RichTextEditor):
// the editor holds the text (and, editing together, the shared document does)
let replaceInEditor: ((markdown: string, html?: string | null) => void) | null = null;
export const setTextReplacer = (fn: ((markdown: string, html?: string | null) => void) | null) => (replaceInEditor = fn);

/** An old version, as a change of ours (through the editor, so everyone editing gets it) */
export const restoreText = (doc: TextDoc) => replaceInEditor?.(doc.markdown, doc.html);
