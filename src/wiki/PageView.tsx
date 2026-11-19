// Around a wiki page: its breadcrumbs and a menu of its headings above it, and
// the pages under it below it. (The page itself is a text document, edited in
// RichTextEditor as any other.)

import type { Editor } from "@tiptap/core";
import { createSignal, For, Show } from "solid-js";
import { roleCanEdit } from "../core/roles";
import { IconHome, IconPage, IconWiki } from "../ui/icons";
import { Menu } from "../ui/Menu";
import { openDocument, projectById } from "../workspace/workspace";
import { NewPageMenu } from "./PageTree";
import { PageBacklinks } from "./Backlinks";
import { PageMetaBar } from "./PageMeta";
import { ancestorsOf, childrenOf, type PageDoc } from "./pages";
import { pages } from "./wikiStore";

/** The editor of the open page (for its headings) */
const [pageEditor, setPageEditor] = createSignal<Editor | null>(null);
export { setPageEditor };

/** The page's headings: level, text, and where it is */
function headingsOf(editor: Editor): { level: number; text: string; pos: number }[] {
  const out: { level: number; text: string; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading" && node.textContent.trim()) out.push({ level: node.attrs.level as number, text: node.textContent.trim(), pos });
    return node.type.name !== "heading";
  });
  return out;
}

/** Goes to a heading: scrolled into view, the cursor at its start */
function goTo(editor: Editor, pos: number) {
  editor.chain().setTextSelection(pos + 1).run();
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) dom.scrollIntoView({ block: "start", behavior: "smooth" });
}

export function PageHead(p: { page: PageDoc }) {
  const all = () => pages(p.page.projectId);
  const trail = () => ancestorsOf(all(), p.page.id);
  const project = () => projectById(p.page.projectId);
  return (
    <div class="wiki-page-head">
      <div class="wiki-page-head-row">
      <nav class="wiki-crumbs" aria-label="Where this page is">
        <span class="wiki-crumb wiki-crumb-root">
          <IconWiki /> {project()?.name ?? "Wiki"}
        </span>
        <For each={trail()}>
          {(a) => (
            <>
              <span class="wiki-crumb-sep">/</span>
              <button class="wiki-crumb" onClick={() => openDocument(a.projectId, a.id)}>
                {a.name}
              </button>
            </>
          )}
        </For>
      </nav>
      <span class="spacer" />
      <Contents />
      </div>
      <PageMetaBar page={p.page} />
    </div>
  );
}

/** "Contents": the page's headings, to jump to */
function Contents() {
  const [items, setItems] = createSignal<ReturnType<typeof headingsOf>>([]);
  return (
    <Menu
      align="right"
      button={(toggle, open) => (
        <button
          class="text-btn small"
          classList={{ pressed: open() }}
          title="The headings on this page"
          onClick={() => {
            const e = pageEditor();
            setItems(e ? headingsOf(e) : []);
            toggle();
          }}
        >
          Contents
        </button>
      )}
    >
      {(close) => (
        <div class="wiki-contents">
          <For each={items()} fallback={<p class="wiki-contents-empty">No headings yet. Headings (Heading 1 to 3) show here.</p>}>
            {(h) => (
              <button
                class="menu-item"
                style={{ "padding-left": `${10 + (h.level - 1) * 14}px` }}
                onClick={() => {
                  close();
                  const e = pageEditor();
                  if (e) goTo(e, h.pos);
                }}
              >
                {h.text}
              </button>
            )}
          </For>
        </div>
      )}
    </Menu>
  );
}

/** The pages under this one, below it */
export function PageFoot(p: { page: PageDoc }) {
  const children = () => childrenOf(pages(p.page.projectId), p.page.id);
  const edits = () => roleCanEdit(p.page.role) && roleCanEdit(projectById(p.page.projectId)?.role);
  return (
    <>
    <PageBacklinks projectId={p.page.projectId} id={p.page.id} />
    <Show when={children().length || edits()}>
      <section class="wiki-page-foot">
        <div class="wiki-foot-head">
          <h3>Pages under this one</h3>
          <Show when={edits()}>
            <NewPageMenu projectId={p.page.projectId} parentId={p.page.id} label="Add page" />
          </Show>
        </div>
        <Show when={children().length} fallback={<p class="wiki-foot-empty">None yet.</p>}>
          <div class="wiki-children">
            <For each={children()}>
              {(c) => (
                <button class="wiki-child" onClick={() => openDocument(c.projectId, c.id)}>
                  {c.page.home ? <IconHome /> : <IconPage />}
                  <span>{c.name}</span>
                  <Show when={childrenOf(pages(c.projectId), c.id).length}>
                    <small>{childrenOf(pages(c.projectId), c.id).length} under it</small>
                  </Show>
                </button>
              )}
            </For>
          </div>
        </Show>
      </section>
    </Show>
    </>
  );
}

