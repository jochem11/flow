// What a wiki page's editor can hold beyond a document: links to boards and
// pages (`[[`), embedded boards, kanban tickets (`SB-12`), and people (`@`).

import type { AnyExtension } from "@tiptap/core";
import { rawRequest } from "../../core/server";
import { api } from "../../core/api";
import { BoardEmbed, type EmbedContext } from "./BoardEmbed";
import { DocLink, type WikiContext } from "./docLink";
import { Ticket } from "./ticket";
import { PageMention } from "./mention";
import { loadKeys } from "./ticketStore";

export type { EmbedContext, WikiContext };

export interface PageContext extends EmbedContext {
  /** The open page (not offered to link or embed in itself) */
  current: () => string | undefined;
  /** Its project (for its kanban boards' tickets) */
  projectId: () => string | undefined;
}

/** How a page in the app loads what it embeds: as anyone viewing the board would */
export const appLoaders = {
  load: (id: string) => api.loadDocument("", id),
  drawing: async (id: string) => {
    const res = await rawRequest("GET", `/documents/${id}/drawing`);
    if (!res.ok) throw new Error(await res.text());
    return res.text();
  },
};

export function wikiExtensions(ctx: PageContext & { mentions?: boolean }): AnyExtension[] {
  // The ticket keys known before typing starts (boards may have been added since the last page)
  const pid = ctx.projectId();
  if (pid) void loadKeys(pid);
  return [
    DocLink.configure({ ctx, current: ctx.current }),
    BoardEmbed.configure({ ctx }),
    Ticket.configure({ projectId: ctx.projectId }),
    // Only on the server: people to mention, and an inbox to tell them in
    ...(ctx.mentions ? [PageMention] : []),
  ];
}
