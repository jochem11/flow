// The wiki's pages in the sidebar: a "Pages" row in a project (when its wiki is
// on) with the page tree under it. Drag a page onto another to put it under
// that one, or above or below it to put it next to it.

import { createSignal, For, Show } from "solid-js";
import { roleCanEdit } from "../core/roles";
import type { PageStatus, Project } from "../core/types";
import { IconFilter, IconHome, IconPage, IconPlus, IconWiki } from "../ui/icons";
import { deleteDocument, openDocument, projectById, renameDocument, view } from "../workspace/workspace";
import { DeleteButton, docHit, dropTarget, filtering, isOpen, Row, setDropTarget, setRenaming, StarButton, toggle, type DropPos } from "../workspace/Sidebar";
import { childrenOf, descendantsOf, orderNear, type PageDoc } from "./pages";
import { createPage, movePage, pages } from "./wikiStore";
import { PAGE_TEMPLATES, startOf } from "./pageTemplates";
import { labelsIn, STATUSES, statusLabel } from "./PageMeta";
import { Menu } from "../ui/Menu";

const pagesKey = (projectId: string) => `pages:${projectId}`;

// ---------- the filter: a label, a status ----------

type TreeFilter = { label?: string; status?: PageStatus };
const [treeFilter, setTreeFilter] = createSignal<Record<string, TreeFilter>>({});
const filterOf = (projectId: string): TreeFilter => treeFilter()[projectId] ?? {};
const setFilterOf = (projectId: string, f: TreeFilter) => setTreeFilter((all) => ({ ...all, [projectId]: f }));
const filtered = (f: TreeFilter) => !!(f.label || f.status);
const fits = (f: TreeFilter, page: PageDoc) =>
  (!f.label || (page.page.labels ?? []).includes(f.label)) && (!f.status || (page.page.status ?? "draft") === f.status);

/** Shown in the tree: matching the sidebar's filter and the label/status filter, or with a page under it that does */
function shows(all: PageDoc[], page: PageDoc): boolean {
  const f = filterOf(page.projectId);
  const hit = (x: PageDoc) => (!filtering() || docHit(x)) && fits(f, x);
  return hit(page) || descendantsOf(all, page.id).some(hit);
}

// ---------- drag and drop ----------

let dragging: PageDoc | null = null;

/** Top quarter: before it; bottom quarter: after it; in between: under it */
const zone = (e: DragEvent): DropPos => {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const y = (e.clientY - r.top) / r.height;
  return y < 0.25 ? "before" : y > 0.75 ? "after" : "into";
};

function dropOn(target: PageDoc | null, projectId: string) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!dragging || dragging.projectId !== projectId) return;
      e.preventDefault();
      e.stopPropagation();
      const pos = target ? zone(e) : "into";
      const key = target?.id ?? pagesKey(projectId);
      const cur = dropTarget();
      if (cur?.key !== key || cur.pos !== pos) setDropTarget({ key, pos });
    },
    onDragLeave: () => dropTarget()?.key === (target?.id ?? pagesKey(projectId)) && setDropTarget(null),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const page = dragging;
      const pos = target ? zone(e) : "into";
      dragging = null;
      setDropTarget(null);
      if (!page || page.id === target?.id) return;
      const all = pages(projectId);
      if (!target) return void movePage(page, null, orderNear(childrenOf(all, null).filter((p) => p.id !== page.id).sort(byOrder), null, "after"));
      if (pos === "into") {
        toggle(target.id, true);
        return void movePage(page, target.id, orderNear(childrenOf(all, target.id).filter((p) => p.id !== page.id).sort(byOrder), null, "after"));
      }
      const parent = target.page.parentId ?? null;
      const siblings = childrenOf(all, parent).filter((p) => p.id !== page.id).sort(byOrder);
      void movePage(page, parent, orderNear(siblings, target.id, pos));
    },
  };
}

const byOrder = (a: PageDoc, b: PageDoc) => a.order - b.order;

// ---------- components ----------

/** The "Pages" row of a project, with its page tree */
export function PagesNode(p: { project: Project; depth: number }) {
  const key = () => pagesKey(p.project.id);
  const edits = () => roleCanEdit(p.project.role);
  const all = () => pages(p.project.id);
  /** While filtering: a page shows when it or a page under it matches */
  const shown = () => (filtering() ? all().filter((x) => docHit(x) || descendantsOf(all(), x.id).some(docHit)).length : all().length);
  const f = () => filterOf(p.project.id);
  return (
    <Show when={!filtering() || shown()}>
      <div class="tree-group wiki-tree">
        <Row
          key={key()}
          depth={p.depth}
          open={isOpen(key())}
          onToggle={() => toggle(key())}
          onClick={() => toggle(key())}
          icon={<IconWiki />}
          name="Pages"
          sub={filtered(f()) ? [f().status && statusLabel(f().status), f().label].filter(Boolean).join(", ") : undefined}
          title="The project's wiki"
          drop={edits() ? dropOn(null, p.project.id) : undefined}
          actions={
            <>
              <FilterMenu projectId={p.project.id} />
              <Show when={edits()}>
                <NewPageMenu projectId={p.project.id} parentId={null} onOpen={() => toggle(key(), true)} />
              </Show>
            </>
          }
        />
        <Show when={isOpen(key())}>
          <PageLevel projectId={p.project.id} parentId={null} depth={p.depth + 1} />
        </Show>
      </div>
    </Show>
  );
}

function PageLevel(p: { projectId: string; parentId: string | null; depth: number }) {
  const all = () => pages(p.projectId);
  const items = () => childrenOf(all(), p.parentId).filter((x) => shows(all(), x));
  return (
    <>
      <For each={items()}>{(page) => <PageNode page={page} depth={p.depth} />}</For>
      <Show when={!items().length && p.parentId === null && !filtering()}>
        <p class="tree-empty" style={{ "padding-left": `${p.depth * 14 + 30}px` }}>
          {filtered(filterOf(p.projectId)) ? "No page matches" : "No pages yet"}
        </p>
      </Show>
    </>
  );
}

function PageNode(p: { page: PageDoc; depth: number }) {
  const id = () => p.page.id;
  const pid = () => p.page.projectId;
  const edits = () => roleCanEdit(p.page.role) && roleCanEdit(projectById(pid())?.role);
  const children = () => childrenOf(pages(pid()), id());
  const active = () => {
    const v = view();
    return v.type === "doc" && v.docId === id();
  };
  return (
    <div class="tree-group">
      <Row
        key={id()}
        depth={p.depth}
        active={active()}
        open={isOpen(id())}
        onToggle={children().length ? () => toggle(id()) : undefined}
        onClick={() => openDocument(pid(), id())}
        icon={p.page.page.home ? <IconHome /> : <IconPage />}
        name={p.page.name}
        title={p.page.page.home ? "The wiki's home page" : "Page"}
        onRename={roleCanEdit(p.page.role) ? (name) => renameDocument(pid(), id(), name) : undefined}
        drag={
          edits() && !p.page.page.home
            ? {
                draggable: true,
                onDragStart: (e: DragEvent) => {
                  dragging = p.page;
                  e.dataTransfer?.setData("text/plain", p.page.name);
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
                },
                onDragEnd: () => {
                  dragging = null;
                  setDropTarget(null);
                },
              }
            : undefined
        }
        drop={edits() ? dropOn(p.page, pid()) : undefined}
        actions={
          <>
            <StarButton id={id()} kind="document" />
            <Show when={edits()}>
              <NewPageMenu projectId={pid()} parentId={id()} onOpen={() => toggle(id(), true)} />
              <Show when={!p.page.page.home}>
                <DeleteButton
                  id={id()}
                  title={children().length ? "Move to the trash (its pages move up to the top)" : "Move to the trash"}
                  onConfirm={() => deleteDocument(pid(), id())}
                />
              </Show>
            </Show>
          </>
        }
      />
      <Show when={children().length && isOpen(id())}>
        <PageLevel projectId={pid()} parentId={id()} depth={p.depth + 1} />
      </Show>
    </div>
  );
}

/** "+": a new page (blank or from a template), at the top or under `parentId`; then renamed in the tree */
export function NewPageMenu(p: { projectId: string; parentId: string | null; label?: string; onOpen?: () => void }) {
  return (
    <Menu
      align="right"
      button={(toggleMenu, open) =>
        p.label ? (
          <button class="text-btn small" classList={{ pressed: open() }} onClick={toggleMenu}>
            <IconPlus /> {p.label}
          </button>
        ) : (
          <button class="icon-btn small" classList={{ pressed: open() }} title={p.parentId ? "New page under this one" : "New page"} onClick={toggleMenu}>
            <IconPlus />
          </button>
        )
      }
    >
      {(close) => (
        <>
          <div class="menu-title">{p.parentId ? "New page under this one" : "New page"}</div>
          <For each={PAGE_TEMPLATES}>
            {(t) => (
              <button
                class="menu-item"
                onClick={async () => {
                  close();
                  p.onOpen?.();
                  const id = await createPage(p.projectId, p.parentId, startOf(t));
                  if (id && !t.content) setRenaming(id);
                }}
              >
                <span>{t.name}</span>
                <small>{t.description}</small>
              </button>
            )}
          </For>
        </>
      )}
    </Menu>
  );
}

/** The filter of the page tree: a status, a label */
function FilterMenu(p: { projectId: string }) {
  const f = () => filterOf(p.projectId);
  return (
    <Menu
      align="right"
      button={(toggleMenu, open) => (
        <button class="icon-btn small" classList={{ pressed: open() || filtered(f()) }} title="Show only pages with a status or label" onClick={toggleMenu}>
          <IconFilter />
        </button>
      )}
    >
      {(close) => (
        <>
          <div class="menu-title">Status</div>
          <For each={STATUSES}>
            {(s) => (
              <button
                class="menu-item"
                classList={{ checked: f().status === s.value }}
                onClick={() => {
                  close();
                  setFilterOf(p.projectId, { ...f(), status: f().status === s.value ? undefined : s.value });
                }}
              >
                {s.label}
              </button>
            )}
          </For>
          <Show when={labelsIn(p.projectId).length}>
            <div class="menu-sep" />
            <div class="menu-title">Label</div>
            <For each={labelsIn(p.projectId)}>
              {(l) => (
                <button
                  class="menu-item"
                  classList={{ checked: f().label === l }}
                  onClick={() => {
                    close();
                    setFilterOf(p.projectId, { ...f(), label: f().label === l ? undefined : l });
                  }}
                >
                  {l}
                </button>
              )}
            </For>
          </Show>
          <Show when={filtered(f())}>
            <div class="menu-sep" />
            <button
              class="menu-item"
              onClick={() => {
                close();
                setFilterOf(p.projectId, {});
              }}
            >
              Show all pages
            </button>
          </Show>
        </>
      )}
    </Menu>
  );
}
