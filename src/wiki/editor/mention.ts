// Mentioning someone in a wiki page: `@` and a name (the people with access to
// the page). Kept as <span data-mention="user id">; saving the page tells the
// newly mentioned person (in their inbox, and by mail). In Markdown: @Name.

import Mention from "@tiptap/extension-mention";
import { PluginKey } from "@tiptap/pm/state";
import { people } from "../../core/people";
import { matchScore } from "../../core/match";
import { suggestPopup, type SuggestItem } from "./SuggestList";

export const PageMention = Mention.extend({
  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute("data-mention"), renderHTML: (a) => ({ "data-mention": a.id }) },
      label: { default: "", parseHTML: (el) => (el.textContent ?? "").replace(/^@/, ""), renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-mention]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["span", { ...HTMLAttributes, class: "page-mention" }, `@${node.attrs.label ?? ""}`];
  },
  renderText({ node }) {
    return `@${node.attrs.label ?? ""}`;
  },
  renderMarkdown: (node: { attrs?: { label?: string } }) => `@${node.attrs?.label ?? ""}`,
}).configure({
  suggestion: {
    char: "@",
    pluginKey: new PluginKey("pageMention"),
    items: ({ query }: { query: string }): SuggestItem[] =>
      people()
        .map((u) => ({ u, score: matchScore(u.name, query) }))
        .filter((x) => x.score !== null)
        .sort((a, b) => b.score! - a.score!)
        .slice(0, 8)
        .map(({ u }) => ({ id: u.id, label: u.name, sub: u.email })),
    render: suggestPopup<SuggestItem>("Nobody with that name has access to this page"),
  },
});
