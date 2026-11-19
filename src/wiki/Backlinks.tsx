// "Linked from": the pages that link to this page or board (`[[`), and the
// kanban boards with a card linked to it. Below a page, and in a board's menu.

import { createResource, For, Show } from "solid-js";
import { get } from "../core/server";
import type { Backlink } from "../core/types";
import { Dialog } from "../ui/Dialog";
import { IconPage } from "../ui/icons";
import { BoardIcon, KIND_LABEL } from "../workspace/kinds";
import { docsOf, openDocument } from "../workspace/workspace";

/** The backlinks of a board, loaded again when the project's boards change (a page saved elsewhere) */
function useBacklinks(projectId: () => string, id: () => string) {
  const [links] = createResource(
    () => ({ id: id(), docs: docsOf(projectId()) }),
    ({ id }) => get<Backlink[]>(`/documents/${id}/backlinks`).catch(() => [] as Backlink[]),
  );
  return links;
}

function List(p: { projectId: string; links: Backlink[]; onOpen?: () => void }) {
  return (
    <div class="wiki-backlinks">
      <For each={p.links}>
        {(l) => (
          <button
            class="wiki-backlink"
            onClick={() => {
              p.onOpen?.();
              void openDocument(p.projectId, l.documentId);
            }}
          >
            {l.page ? <IconPage /> : <BoardIcon kind={l.kind} />}
            <span>{l.name}</span>
            <small>{l.page ? "page" : `${KIND_LABEL[l.kind].toLowerCase()}, a card links here`}</small>
          </button>
        )}
      </For>
    </div>
  );
}

/** Below a page: what links to it (nothing shown when nothing does) */
export function PageBacklinks(p: { projectId: string; id: string }) {
  const links = useBacklinks(() => p.projectId, () => p.id);
  return (
    <Show when={links()?.length}>
      <section class="wiki-linked-from">
        <h3>Linked from</h3>
        <List projectId={p.projectId} links={links()!} />
      </section>
    </Show>
  );
}

/** From a board's menu: what links to it */
export function BacklinksDialog(p: { projectId: string; id: string; name: string; onClose: () => void }) {
  const links = useBacklinks(() => p.projectId, () => p.id);
  return (
    <Dialog title={`Linked from: ${p.name}`} onClose={p.onClose}>
      <Show when={!links.loading} fallback={<p class="wiki-foot-empty">Looking…</p>}>
        <Show
          when={links()?.length}
          fallback={<p class="wiki-foot-empty">No page links here yet. In a wiki page, type [[ and this board's name to link it.</p>}
        >
          <List projectId={p.projectId} links={links()!} onOpen={p.onClose} />
        </Show>
      </Show>
    </Dialog>
  );
}
