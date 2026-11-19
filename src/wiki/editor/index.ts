// What a wiki page's editor can hold beyond a document: links to boards and
// pages (`[[`), embedded boards, and (in the next steps) tickets and mentions.

import type { AnyExtension } from "@tiptap/core";
import { rawRequest } from "../../core/server";
import { api } from "../../core/api";
import { BoardEmbed, type EmbedContext } from "./BoardEmbed";
import { DocLink, type WikiContext } from "./docLink";

export type { EmbedContext, WikiContext };

export interface PageContext extends EmbedContext {
  /** The open page (not offered to link or embed in itself) */
  current: () => string | undefined;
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

export function wikiExtensions(ctx: PageContext): AnyExtension[] {
  return [DocLink.configure({ ctx, current: ctx.current }), BoardEmbed.configure({ ctx })];
}
