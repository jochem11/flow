import { describe, expect, it } from "vitest";
import type { DocumentMeta } from "../core/types";
import { ancestorsOf, childrenOf, descendantsOf, makesLoop, orderNear, pagesOf, type PageDoc } from "./pages";

const doc = (id: string, order: number, page?: Partial<NonNullable<DocumentMeta["page"]>>) =>
  ({ id, projectId: "p", folderId: null, order, name: id, kind: "text", updatedAt: 0, ...(page ? { page: { status: "draft", ...page } } : {}) }) as DocumentMeta;

// home, a (> a1 > a2), b; and a board
const docs = [doc("a", 2), doc("home", 5, { home: true }), doc("b", 3), doc("a1", 1, { parentId: "a" }), doc("a2", 1, { parentId: "a1" }), doc("board", 1)];
docs[0].page = { status: "draft" };
docs[2].page = { status: "published" };
const pages = pagesOf(docs);

describe("the page tree", () => {
  it("lists only pages, the home page first, then in order", () => {
    expect(pages.map((p) => p.id).sort()).toEqual(["a", "a1", "a2", "b", "home"]);
    expect(childrenOf(pages, null).map((p) => p.id)).toEqual(["home", "a", "b"]);
    expect(childrenOf(pages, "a").map((p) => p.id)).toEqual(["a1"]);
  });
  it("puts a page whose parent is gone at the top", () => {
    const orphan = pagesOf([...docs, doc("lost", 9, { parentId: "deleted" })]);
    expect(childrenOf(orphan, null).map((p) => p.id)).toContain("lost");
  });
  it("finds a page's ancestors and descendants", () => {
    expect(ancestorsOf(pages, "a2").map((p) => p.id)).toEqual(["a", "a1"]);
    expect(ancestorsOf(pages, "a")).toEqual([]);
    expect(descendantsOf(pages, "a").map((p) => p.id)).toEqual(["a1", "a2"]);
  });
  it("refuses a page under itself or its own pages", () => {
    expect(makesLoop(pages, "a", "a")).toBe(true);
    expect(makesLoop(pages, "a", "a2")).toBe(true);
    expect(makesLoop(pages, "a2", "b")).toBe(false);
    expect(makesLoop(pages, "a", null)).toBe(false);
  });
  it("finds an order before or after a sibling", () => {
    const top = childrenOf(pages, null).filter((p) => p.id !== "b") as PageDoc[]; // home 5, a 2 (home is sorted first)
    const sorted = [...top].sort((x, y) => x.order - y.order); // a 2, home 5
    expect(orderNear(sorted, "a", "after")).toBe(3.5);
    expect(orderNear(sorted, "a", "before")).toBe(1);
    expect(orderNear(sorted, "home", "after")).toBe(6);
    expect(orderNear(sorted, null, "after")).toBe(6);
    expect(orderNear([], null, "after")).toBe(1);
  });
});
