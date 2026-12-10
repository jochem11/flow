// The wiki's actions: switching it on, adding pages, moving them in the tree,
// and their status, labels and owner. The tree itself is read from the
// project's documents (pages.ts); after each change they are loaded again.

import { api, errMsg } from "../core/api";
import { toast } from "../core/toast";
import type { DocContent, DocumentMeta, PageMeta, Project } from "../core/types";
import { put } from "../core/server";
import { docsOf, openDocument, projectById, projectReplaced, refreshDocs } from "../workspace/workspace";
import { childrenOf, makesLoop, pagesOf, type PageDoc } from "./pages";

/** Is the project's wiki switched on? */
export const wikiOn = (projectId: string | undefined) => !!projectId && !!projectById(projectId)?.wiki?.enabled;

/** The project's pages */
export const pages = (projectId: string): PageDoc[] => pagesOf(docsOf(projectId));

/** The page data of a document of the open project (none: not a page) */
export const pageOf = (projectId: string, id: string): PageDoc | undefined => pages(projectId).find((p) => p.id === id);

export async function setWiki(projectId: string, enabled: boolean) {
  try {
    projectReplaced(await api.setWiki(projectId, enabled));
    await refreshDocs(projectId);
  } catch (e) {
    toast(errMsg(e), "error");
  }
}

/** Publishes the wiki as a read-only site (a new link), or stops it (server only, for owners) */
export async function publishWiki(projectId: string, published: boolean) {
  try {
    projectReplaced(await put<Project>(`/projects/${projectId}/wiki/publish`, { published }));
  } catch (e) {
    toast(errMsg(e), "error");
  }
}

/** The public site's address */
export const publicLink = (token: string) => `${location.origin}/w/${token}`;

/** A new page under `parentId` (null: at the top), empty or from a template; opened. */
export async function createPage(projectId: string, parentId: string | null, start?: { name: string; content: DocContent }): Promise<string | null> {
  const page: PageMeta = { status: "draft", ...(parentId ? { parentId } : {}) };
  try {
    const doc = await api.createDocument(projectId, null, start?.name ?? "Untitled page", "text", start?.content, page);
    await refreshDocs(projectId);
    await openDocument(projectId, doc.id);
    return doc.id;
  } catch (e) {
    toast(errMsg(e), "error");
    return null;
  }
}

async function change(doc: DocumentMeta, page: PageMeta | null, order?: number) {
  try {
    await api.setPage(doc.projectId, doc.id, page, order);
  } catch (e) {
    toast(errMsg(e), "error");
  }
  await refreshDocs(doc.projectId);
}

/** Moves a page under `parentId` (null: the top) at `order`; refused when it would go under itself. */
export async function movePage(doc: PageDoc, parentId: string | null, order?: number) {
  if (makesLoop(pages(doc.projectId), doc.id, parentId)) {
    toast("A page cannot go under itself or under one of its own pages", "error");
    return;
  }
  const { parentId: _, ...rest } = doc.page;
  await change(doc, { ...rest, ...(parentId ? { parentId } : {}) }, order);
}

/** Changes a page's status, labels or owner */
export const updatePage = (doc: PageDoc, changes: Partial<PageMeta>) => change(doc, { ...doc.page, ...changes });

/** A document of the project into the wiki (at the top, last), or a page out of it (its pages move up) */
export async function makePage(doc: DocumentMeta, on: boolean) {
  if (!on) return change(doc, null);
  const top = childrenOf(pages(doc.projectId), null);
  await change(doc, { status: "draft" }, (top[top.length - 1]?.order ?? 0) + 1);
}
