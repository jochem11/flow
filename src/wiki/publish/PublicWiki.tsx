// A project's published wiki, read without an account (/w/<token>): its
// published pages in a tree, a page read-only, with the boards it embeds and
// links between its pages. Everything comes through the link (the server's
// /wiki/<token> routes), never more than that.

import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { get, rawRequest } from "../../core/server";
import type { Document, DocumentMeta, PublicWiki as Wiki, TextDoc } from "../../core/types";
import { RichTextEditor } from "../../boards/text/RichTextEditor";
import { IconHome, IconPage, IconWiki } from "../../ui/icons";
import { wikiExtensions } from "../editor";
import { ancestorsOf, childrenOf, homeOf, pagesOf, type PageDoc } from "../pages";
import "../../styles/index.css";

export function PublicWiki(p: { token: string; page?: string }) {
  const base = `/wiki/${encodeURIComponent(p.token)}`;
  const [loaded] = createResource(() => get<Wiki>(base));
  // Not published (any more): nothing, and the page says so
  const wiki = () => (loaded.error ? undefined : loaded());
  const [current, setCurrent] = createSignal<string | undefined>(p.page);
  // The pages and the boards they show, as the tree and the editor's nodes know them
  const docs = (): DocumentMeta[] => {
    const w = wiki();
    if (!w) return [];
    return [
      ...w.pages.map((x) => ({ id: x.id, projectId: "", folderId: null, order: x.order, name: x.name, kind: "text" as const, updatedAt: 0, page: { parentId: x.parentId ?? undefined, status: "published" as const, home: x.home } })),
      ...(w.boards ?? []).map((b) => ({ id: b.id, projectId: "", folderId: null, order: 0, name: b.name, kind: b.kind, updatedAt: 0 })),
    ];
  };
  const pages = (): PageDoc[] => pagesOf(docs());
  const shown = () => current() ?? homeOf(pages())?.id ?? childrenOf(pages(), null)[0]?.id;
  const isPage = (id: string) => pages().some((x) => x.id === id);
  const go = (id: string) => {
    if (!isPage(id)) return;
    setCurrent(id);
    history.pushState(null, "", `/w/${p.token}/${id}`);
    document.querySelector(".public-main")?.scrollTo({ top: 0 });
  };
  onMount(() => {
    const back = () => setCurrent(location.pathname.split("/")[3] || undefined);
    window.addEventListener("popstate", back);
    onCleanup(() => window.removeEventListener("popstate", back));
  });
  const [pageRes] = createResource(shown, (id) => get<Document>(`${base}/documents/${id}`));
  const page = () => (pageRes.error ? undefined : pageRes());
  const name = () => pages().find((x) => x.id === shown())?.name;
  // The tab shows the page
  onMount(() => {
    const t = setInterval(() => {
      const w = wiki();
      if (w) document.title = name() ? `${name()} · ${w.projectName}` : w.projectName;
    }, 500);
    onCleanup(() => clearInterval(t));
  });

  return (
    <Show
      when={!loaded.error}
      fallback={
        <div class="public-gone">
          <IconWiki />
          <h1>This wiki is not published</h1>
          <p>The link may have been replaced, or the wiki is no longer public.</p>
        </div>
      }
    >
      <div class="public-wiki">
        <aside class="public-side">
          <div class="public-title">
            <IconWiki /> <strong>{wiki()?.projectName ?? "Wiki"}</strong>
          </div>
          <nav aria-label="Pages">
            <Tree pages={pages()} parent={null} depth={0} current={shown()} onOpen={go} />
          </nav>
          <p class="public-note">A published wiki: read-only.</p>
        </aside>
        <main class="public-main">
          <Show when={shown() ? page() : undefined} keyed fallback={<p class="public-note public-loading">{pageRes.error ? "This page is not published." : "Loading…"}</p>}>
            {(doc) => (
                <RichTextEditor
                  variant="page"
                  word
                  readOnly
                  value={(doc.content.data as TextDoc).markdown ?? ""}
                  html={(doc.content.data as TextDoc).html ?? null}
                  onChange={() => {}}
                  before={
                    <div class="wiki-page-head">
                      <div class="wiki-page-head-row">
                        <nav class="wiki-crumbs">
                          <For each={ancestorsOf(pages(), doc.id)}>
                            {(a) => (
                              <>
                                <button class="wiki-crumb" onClick={() => go(a.id)}>
                                  {a.name}
                                </button>
                                <span class="wiki-crumb-sep">/</span>
                              </>
                            )}
                          </For>
                          <span class="wiki-crumb wiki-crumb-root">{doc.name}</span>
                        </nav>
                      </div>
                    </div>
                  }
                  extensions={wikiExtensions({
                    docs,
                    open: go,
                    canOpen: isPage,
                    current: () => doc.id,
                    projectId: () => undefined,
                    load: (id) => get<Document>(`${base}/documents/${id}`),
                    drawing: async (id) => {
                      const res = await rawRequest("GET", `${base}/documents/${id}/drawing`);
                      return res.text();
                    },
                  })}
                  after={
                    <Show when={childrenOf(pages(), doc.id).length}>
                      <section class="wiki-page-foot">
                        <div class="wiki-foot-head">
                          <h3>Pages under this one</h3>
                        </div>
                        <div class="wiki-children">
                          <For each={childrenOf(pages(), doc.id)}>
                            {(c) => (
                              <button class="wiki-child" onClick={() => go(c.id)}>
                                <IconPage /> <span>{c.name}</span>
                              </button>
                            )}
                          </For>
                        </div>
                      </section>
                    </Show>
                  }
                />
            )}
          </Show>
        </main>
      </div>
    </Show>
  );
}

function Tree(p: { pages: PageDoc[]; parent: string | null; depth: number; current?: string; onOpen: (id: string) => void }) {
  return (
    <For each={childrenOf(p.pages, p.parent)}>
      {(page) => (
        <>
          <button class="public-row" classList={{ active: page.id === p.current }} style={{ "padding-left": `${10 + p.depth * 14}px` }} onClick={() => p.onOpen(page.id)}>
            {page.page.home ? <IconHome /> : <IconPage />}
            <span>{page.name}</span>
          </button>
          <Tree pages={p.pages} parent={page.id} depth={p.depth + 1} current={p.current} onOpen={p.onOpen} />
        </>
      )}
    </For>
  );
}
