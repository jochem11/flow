// A kanban ticket named in a wiki page: typing `SB-12` (a key of one of the
// project's boards) makes it a chip with the card's title and status, kept up
// to date. A click opens the card. Kept as <span data-ticket>; in Markdown, SB-12.

import { InputRule, mergeAttributes, Node, PasteRule } from "@tiptap/core";
import { Show } from "solid-js";
import { render } from "solid-js/web";
import { openLinkedCard } from "../../boards/kanban/links";
import { isTicketKey, keyOf, ticket } from "./ticketStore";

export const Ticket = Node.create<{ projectId: () => string | undefined }>({
  name: "ticket",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { projectId: () => undefined };
  },

  addAttributes() {
    return { key: { default: "", parseHTML: (el) => el.getAttribute("data-ticket") ?? "", renderHTML: (a) => ({ "data-ticket": a.key }) } };
  },

  parseHTML() {
    return [{ tag: "span[data-ticket]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "ticket-chip" }), node.attrs.key];
  },

  renderMarkdown: (node: { attrs?: { key?: string } }) => node.attrs?.key ?? "",

  addInputRules() {
    const known = (key: string) => {
      const pid = this.options.projectId();
      const k = keyOf(key);
      return !!pid && !!k && isTicketKey(pid, k);
    };
    return [
      // `SB-12` and then a space or a punctuation mark
      new InputRule({
        find: /(?:^|[\s(])([A-Z][A-Z0-9]{1,5}-\d{1,6})([\s.,;:!?)])$/,
        handler: ({ range, match, chain }) => {
          const key = match[1];
          if (!known(key)) return null;
          const start = range.from + match[0].indexOf(key);
          chain()
            .insertContentAt({ from: start, to: range.to }, [
              { type: "ticket", attrs: { key } },
              { type: "text", text: match[2] },
            ])
            .run();
        },
      }),
    ];
  },

  addPasteRules() {
    const pid = () => this.options.projectId();
    return [
      new PasteRule({
        find: /\b([A-Z][A-Z0-9]{1,5}-\d{1,6})\b/g,
        handler: ({ range, match, chain }) => {
          const key = match[1];
          const p = pid();
          const k = keyOf(key);
          if (!p || !k || !isTicketKey(p, k)) return null;
          chain().insertContentAt(range, { type: "ticket", attrs: { key } }).run();
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "ticket-chip";
      dom.contentEditable = "false";
      const pid = this.options.projectId();
      const key = node.attrs.key as string;
      const dispose = render(() => {
        const t = () => (pid ? ticket(pid, key) : null);
        return (
          <span
            class="ticket-chip-inner"
            classList={{ done: !!t()?.done, missing: t() === null }}
            title={t() ? `${t()!.title} (${t()!.status}). Click to open the card` : t() === null ? "No such ticket (or not shared with you)" : key}
            onClick={() => {
              const x = t();
              if (x) void openLinkedCard(x.boardId, x.cardId);
            }}
          >
            <span class="ticket-key">{key}</span>
            <Show when={t()}>
              {(x) => (
                <>
                  <span class="ticket-chip-title">{x().title}</span>
                  <span class="ticket-chip-status">{x().status}</span>
                </>
              )}
            </Show>
          </span>
        );
      }, dom);
      return { dom, destroy: dispose, ignoreMutation: () => true };
    };
  },
});
