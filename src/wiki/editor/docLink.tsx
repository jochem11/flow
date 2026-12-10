// A link to a page or board of the project, in a wiki page: typed as `[[` and a
// name. It shows the board's name as it is now (renamed: the new name), and that
// it is gone when it was deleted. Kept as <a data-doc="id">; the server finds
// a page's links by that (backlinks). In the Markdown copy: [name](/d/id).

import { mergeAttributes, Node } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { createEffect, createRoot } from "solid-js";
import { matchScore } from "../../core/match";
import type { DocumentMeta } from "../../core/types";
import { boardTypeOf } from "../../workspace/boardTypes";
import { suggestPopup, type SuggestItem } from "./SuggestList";

export interface WikiContext {
  /** The project's boards and pages (for names, and to pick from) */
  docs: () => DocumentMeta[];
  /** Opens a board or page */
  open: (id: string) => void;
  /** Whether it can be opened from here (none: all can; the public site only opens pages) */
  canOpen?: (id: string) => boolean;
}

type DocItem = SuggestItem & { kind: string };

/** The boards and pages matching what was typed, best first (at most 8) */
export function docMatches(docs: DocumentMeta[], query: string, exclude?: string): DocItem[] {
  return docs
    .filter((d) => d.id !== exclude)
    .map((d) => ({ d, score: matchScore(d.name, query) }))
    .filter((x) => x.score !== null)
    .sort((a, b) => b.score! - a.score! || a.d.name.localeCompare(b.d.name))
    .slice(0, 8)
    .map(({ d }) => ({ id: d.id, label: d.name, kind: d.kind, sub: d.page ? "Page" : boardTypeOf(d.kind, d.diagram).label }));
}

export const DocLink = Node.create<{ ctx: WikiContext | null; current: () => string | undefined }>({
  name: "docLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { ctx: null, current: () => undefined };
  },

  addAttributes() {
    return {
      doc: { default: null, parseHTML: (el) => el.getAttribute("data-doc"), renderHTML: (a) => ({ "data-doc": a.doc }) },
      // The name when it was linked: shown when the board is not there (deleted, or not visible)
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
    };
  },

  parseHTML() {
    // Before the link mark (it would read the <a> as a plain link)
    return [{ tag: "a[data-doc]", priority: 1100 }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["a", mergeAttributes(HTMLAttributes, { href: `/d/${node.attrs.doc}`, class: "doc-link" }), node.attrs.label || "a board"];
  },

  renderMarkdown: (node: { attrs?: { doc?: string; label?: string } }) => `[${node.attrs?.label || "a board"}](/d/${node.attrs?.doc ?? ""})`,

  addNodeView() {
    return ({ node }) => {
      const ctx = this.options.ctx;
      const dom = document.createElement("a");
      dom.className = "doc-link";
      dom.setAttribute("data-doc", node.attrs.doc);
      dom.href = `/d/${node.attrs.doc}`;
      dom.contentEditable = "false";
      const dispose = createRoot((dispose) => {
        createEffect(() => {
          const d = ctx?.docs().find((x) => x.id === node.attrs.doc);
          dom.textContent = d?.name ?? node.attrs.label ?? "a board";
          dom.classList.toggle("missing", !d);
          dom.classList.toggle("is-page", !!d?.page);
          dom.title = d ? `Open ${d.page ? "the page" : boardTypeOf(d.kind, d.diagram).label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} ${d.name}` : "This board is gone (deleted, or not shared with you)";
        });
        return dispose;
      });
      dom.addEventListener("click", (e) => {
        e.preventDefault();
        if (ctx?.docs().some((x) => x.id === node.attrs.doc)) ctx.open(node.attrs.doc);
      });
      return { dom, destroy: dispose, ignoreMutation: () => true };
    };
  },

  addProseMirrorPlugins() {
    const ctx = this.options.ctx;
    if (!ctx) return [];
    return [
      Suggestion<DocItem, DocItem>({
        editor: this.editor,
        pluginKey: new PluginKey("docLinkSuggest"),
        char: "[[",
        allowSpaces: true,
        items: ({ query }) => docMatches(ctx.docs(), query, this.options.current()),
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: "docLink", attrs: { doc: props.id, label: props.label } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: suggestPopup<DocItem>("No board or page with that name"),
      }),
    ];
  },
});
