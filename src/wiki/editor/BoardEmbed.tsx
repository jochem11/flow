// A board shown in a wiki page, as it is now: a flowchart or chart as its
// drawing, a kanban board as a list of its cards (the running sprint's, or all),
// an EER diagram as its tables, a document as its first lines. It is drawn
// again when the board is saved (by anyone). Clicking Open goes to the board.
// Kept as <div data-embed="id">; in the Markdown copy as a link.

import { mergeAttributes, Node } from "@tiptap/core";
import { createResource, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";
import { render } from "solid-js/web";
import { onBoardSaved } from "../../core/events";
import type { Document, DocumentKind, EerDoc, KanbanCard, KanbanDoc } from "../../core/types";
import { ticketId } from "../../boards/kanban/tickets";
import { BoardIcon, KIND_LABEL } from "../../workspace/kinds";
import type { WikiContext } from "./docLink";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    boardEmbed: {
      /** Puts a board in the page, where the cursor is */
      insertBoardEmbed: (doc: string, label: string) => ReturnType;
    };
  }
}

export interface EmbedContext extends WikiContext {
  /** A board's content */
  load: (id: string) => Promise<Document>;
  /** A flowchart's or chart's drawing (SVG) */
  drawing: (id: string) => Promise<string>;
}

export const BoardEmbed = Node.create<{ ctx: EmbedContext | null }>({
  name: "boardEmbed",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { ctx: null };
  },

  addAttributes() {
    return {
      doc: { default: null, parseHTML: (el) => el.getAttribute("data-embed"), renderHTML: (a) => ({ "data-embed": a.doc }) },
      label: { default: "", parseHTML: (el) => el.getAttribute("data-label") ?? "", renderHTML: (a) => ({ "data-label": a.label }) },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-embed]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { class: "board-embed" }), `Board: ${node.attrs.label || "a board"}`];
  },

  renderMarkdown: (node: { attrs?: { doc?: string; label?: string } }) => `[Board: ${node.attrs?.label || "a board"}](/d/${node.attrs?.doc ?? ""})\n\n`,

  addCommands() {
    return {
      insertBoardEmbed:
        (doc, label) =>
        ({ commands }) =>
          commands.insertContent([{ type: "boardEmbed", attrs: { doc, label } }, { type: "paragraph" }]),
    };
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("div");
      dom.className = "board-embed";
      dom.contentEditable = "false";
      const ctx = this.options.ctx;
      const dispose = ctx ? render(() => <EmbedView ctx={ctx} id={node.attrs.doc} label={node.attrs.label} />, dom) : () => {};
      return {
        dom,
        destroy: dispose,
        ignoreMutation: () => true,
        // Its own buttons work as buttons (the rest of it selects the block)
        stopEvent: (e: Event) => !!(e.target as HTMLElement).closest?.("button, a, select"),
      };
    };
  },
});

function EmbedView(p: { ctx: EmbedContext; id: string; label: string }) {
  const meta = () => p.ctx.docs().find((d) => d.id === p.id);
  const [version, setVersion] = createSignal(0);
  // Saved (by anyone): drawn again, once the saves settle
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = onBoardSaved((id) => {
    if (id !== p.id) return;
    clearTimeout(timer);
    timer = setTimeout(() => setVersion((v) => v + 1), 400);
  });
  onCleanup(() => {
    stop();
    clearTimeout(timer);
  });
  const [doc] = createResource(
    () => (meta() ? { id: p.id, v: version() } : null),
    ({ id }) => p.ctx.load(id),
  );
  const kind = (): DocumentKind | undefined => meta()?.kind;
  return (
    <div class="embed-card" classList={{ missing: !meta() }}>
      <div class="embed-head">
        <Show when={kind()}>{(k) => <BoardIcon kind={k()} diagram={meta()?.diagram} />}</Show>
        <strong>{meta()?.name ?? p.label ?? "A board"}</strong>
        <small>{meta() ? (meta()!.page ? "Page" : KIND_LABEL[meta()!.kind]) : "Gone, or not shared with you"}</small>
        <span class="spacer" />
        <Show when={meta() && (p.ctx.canOpen?.(p.id) ?? true)}>
          <button class="text-btn small" onClick={() => p.ctx.open(p.id)}>
            Open
          </button>
        </Show>
      </div>
      <Show when={meta()}>
        <div class="embed-body">
          <Switch>
            <Match when={doc.error}>
              <p class="embed-note">Could not load this board.</p>
            </Match>
            <Match when={!doc() && doc.loading}>
              <p class="embed-note">Loading…</p>
            </Match>
            <Match when={kind() === "flow" || kind() === "chart"}>
              <Drawing ctx={p.ctx} id={p.id} version={version()} name={meta()!.name} />
            </Match>
            <Match when={doc()?.content.kind === "kanban"}>
              <KanbanList board={doc()!.content.data as KanbanDoc} />
            </Match>
            <Match when={doc()?.content.kind === "eer"}>
              <EerTables eer={doc()!.content.data as EerDoc} />
            </Match>
            <Match when={doc()?.content.kind === "text"}>
              <p class="embed-text">{excerpt((doc()!.content.data as { markdown: string }).markdown)}</p>
            </Match>
          </Switch>
        </div>
      </Show>
    </div>
  );
}

/** The drawing, as an image (an SVG cannot run anything that way) */
function Drawing(p: { ctx: EmbedContext; id: string; version: number; name: string }) {
  const [url] = createResource(
    () => ({ id: p.id, v: p.version }),
    async ({ id }) => URL.createObjectURL(new Blob([await p.ctx.drawing(id)], { type: "image/svg+xml" })),
  );
  let last: string | undefined;
  onCleanup(() => last && URL.revokeObjectURL(last));
  return (
    <Show when={url()} fallback={<p class="embed-note">{url.error ? "This board has no drawing yet." : "Drawing…"}</p>}>
      {(u) => {
        if (last && last !== u()) URL.revokeObjectURL(last);
        last = u();
        return <img class="embed-drawing" src={u()} alt={`The board ${p.name}`} />;
      }}
    </Show>
  );
}

const MAX_CARDS = 12;

/** The running sprint's cards (or, without one, all that are on the board), with their status */
function KanbanList(p: { board: KanbanDoc }) {
  const running = () => (p.board.sprints ?? []).find((s) => s.state === "active");
  const done = (c: { _done: boolean }) => c._done;
  const cards = () => {
    const closed = new Set((p.board.sprints ?? []).filter((s) => s.state === "done").map((s) => s.id));
    const all = p.board.columns.flatMap((col) => col.cards.map((c) => ({ ...c, _status: col.title, _done: !!col.done }))) as (KanbanCard & { _status: string; _done: boolean })[];
    const sprint = running();
    return all.filter((c) => (sprint ? c.sprintId === sprint.id : !(c.sprintId && closed.has(c.sprintId))));
  };
  return (
    <div class="embed-kanban">
      <Show when={running()}>{(s) => <div class="embed-sub">{s().name}{s().goal ? `: ${s().goal}` : ""}</div>}</Show>
      <For each={cards().slice(0, MAX_CARDS)} fallback={<p class="embed-note">No cards.</p>}>
        {(c) => (
          <div class="embed-card-row" classList={{ done: done(c) }}>
            <span class="ticket-key">{ticketId(p.board.key, c)}</span>
            <span class="embed-card-title">{c.title}</span>
            <span class="embed-status">{c._status}</span>
          </div>
        )}
      </For>
      <Show when={cards().length > MAX_CARDS}>
        <p class="embed-note">and {cards().length - MAX_CARDS} more</p>
      </Show>
    </div>
  );
}

/** The tables and their first columns */
function EerTables(p: { eer: EerDoc }) {
  return (
    <div class="embed-eer">
      <For each={p.eer.entities} fallback={<p class="embed-note">No tables.</p>}>
        {(t) => (
          <div class="embed-table">
            <strong>{t.name}</strong>
            <For each={t.attributes.slice(0, 6)}>
              {(a) => (
                <span classList={{ pk: !!a.primaryKey }}>
                  {a.name} <small>{a.dataType}</small>
                </span>
              )}
            </For>
            <Show when={t.attributes.length > 6}>
              <small>and {t.attributes.length - 6} more</small>
            </Show>
          </div>
        )}
      </For>
    </div>
  );
}

const excerpt = (md: string) => {
  const t = md.replace(/[#>*_`~[\]()!|-]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > 320 ? `${t.slice(0, 320)}…` : t || "Empty";
};
