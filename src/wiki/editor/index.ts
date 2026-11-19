// What a wiki page's editor can hold beyond a document: links to boards and
// pages (`[[`), and (in the next steps) embedded boards, tickets and mentions.

import type { AnyExtension } from "@tiptap/core";
import { DocLink, type WikiContext } from "./docLink";

export type { WikiContext };

export function wikiExtensions(ctx: WikiContext & { current: () => string | undefined }): AnyExtension[] {
  return [DocLink.configure({ ctx, current: ctx.current })];
}
