// The page tree of a project's wiki, from its documents (pure functions; the
// actions are in wikiStore.ts). A page is a text document with `page` set; its
// place is `page.parentId` (none: at the top) and `order` among its siblings.

import type { DocumentMeta } from "../core/types";

export type PageDoc = DocumentMeta & { page: NonNullable<DocumentMeta["page"]> };

export const isPage = (d: DocumentMeta): d is PageDoc => !!d.page;

/** The wiki's pages of a project's documents */
export const pagesOf = (docs: DocumentMeta[]): PageDoc[] => docs.filter(isPage);

/** The pages directly under `parentId` (null: the top), in order; at the top the home page first */
export function childrenOf(pages: PageDoc[], parentId: string | null): PageDoc[] {
  // A page whose parent is gone (deleted, or not visible to this person) shows at the top
  const ids = new Set(pages.map((p) => p.id));
  const parentOf = (p: PageDoc) => (p.page.parentId && ids.has(p.page.parentId) ? p.page.parentId : null);
  return pages
    .filter((p) => parentOf(p) === parentId)
    .sort((a, b) => Number(b.page.home ?? false) - Number(a.page.home ?? false) || a.order - b.order || a.name.localeCompare(b.name));
}

/** The pages above a page, from the top down (not the page itself) */
export function ancestorsOf(pages: PageDoc[], id: string): PageDoc[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const out: PageDoc[] = [];
  let at = byId.get(id)?.page.parentId;
  while (at && byId.has(at) && out.length < 100) {
    const p = byId.get(at)!;
    if (out.includes(p)) break;
    out.unshift(p);
    at = p.page.parentId;
  }
  return out;
}

/** Would `parentId` under `id` make a loop (it is the page itself, or one of its own pages)? */
export function makesLoop(pages: PageDoc[], id: string, parentId: string | null): boolean {
  if (!parentId) return false;
  return parentId === id || ancestorsOf(pages, parentId).some((p) => p.id === id);
}

/** All pages under a page, at any depth */
export function descendantsOf(pages: PageDoc[], id: string): PageDoc[] {
  const out: PageDoc[] = [];
  const walk = (parent: string) => {
    for (const c of childrenOf(pages, parent)) {
      if (out.includes(c)) continue;
      out.push(c);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

/**
 * The order for a page dropped among `siblings` (in order, without the page),
 * just before (`pos` "before") or after the sibling `nearId`; without one, last.
 */
export function orderNear(siblings: PageDoc[], nearId: string | null, pos: "before" | "after"): number {
  if (!siblings.length) return 1;
  const i = nearId ? siblings.findIndex((s) => s.id === nearId) : -1;
  if (i < 0) return siblings[siblings.length - 1].order + 1;
  const at = siblings[i].order;
  if (pos === "after") return i + 1 < siblings.length ? (at + siblings[i + 1].order) / 2 : at + 1;
  return i > 0 ? (siblings[i - 1].order + at) / 2 : at - 1;
}

/** The home page of the wiki */
export const homeOf = (pages: PageDoc[]) => pages.find((p) => p.page.home);
