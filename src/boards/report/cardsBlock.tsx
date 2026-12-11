// The Cards block of a report: the cards of a sprint on a kanban board in the
// project, done (the Increment, for the Sprint Review), not done, or all, with their
// points and where they are. Which ones: cards.ts.

import { createMemo, createResource, For, Match, Show, Switch } from "solid-js";
import { get } from "../../core/server";
import type { CardsShow, Document, KanbanDoc } from "../../core/types";
import { projectById } from "../../workspace/workspace";
import { ticketId, formatPoints } from "../kanban/tickets";
import { useCardEvents } from "../kanban/cardEvents";
import { type BlockOf, type BlockProps } from "./blocks";
import { kanbanBoards } from "./burnBlock";
import { savedRev } from "./burnData";
import { focusRev } from "./timeData";
import { sprintCards, sprintFor } from "./cards";
import { updateBlock } from "./store";

const SHOWS: { id: CardsShow; label: string; title: string }[] = [
  { id: "done", label: "Done (the Increment)", title: "Done in" },
  { id: "notDone", label: "Not done", title: "Not done in" },
  { id: "all", label: "All of them", title: "Cards of" },
];

export const cardsTitle = (b: BlockOf<"cards">) => b.title?.trim() || (SHOWS.find((s) => s.id === (b.show ?? "done"))?.label.replace(" (the Increment)", "") ?? "Cards");

function useBoard(p: BlockProps<"cards">) {
  const onServer = () => !!projectById(p.projectId)?.role;
  const boardId = () => {
    const boards = kanbanBoards(p.projectId);
    return (boards.find((b) => b.id === p.block.board) ?? boards[0])?.id ?? null;
  };
  const [doc] = createResource(
    () => (onServer() && boardId() ? `${boardId()}|${savedRev()}|${focusRev()}` : null),
    async (key) => (await get<Document>(`/documents/${key.split("|")[0]}`)).content,
  );
  const board = (): KanbanDoc | null => {
    const c = doc();
    return c?.kind === "kanban" ? c.data : null;
  };
  return { onServer, boardId, doc, board };
}

export function CardsBlockView(p: BlockProps<"cards">) {
  const { onServer, boardId, doc, board } = useBoard(p);
  const events = useCardEvents(() => (onServer() ? boardId() : null), () => 0);
  const sprint = () => (board() ? sprintFor(board()!, p.block.sprint) : undefined);
  const list = createMemo(() => (board() && sprint() ? sprintCards(board()!, sprint()!, events() ?? [], p.block.show ?? "done") : []));
  const points = () => list().reduce((n, x) => n + (x.card.points ?? 0), 0);
  return (
    <Switch>
      <Match when={!onServer()}>
        <p class="import-note">The cards of a sprint are read from the server: this project is on this device only.</p>
      </Match>
      <Match when={!boardId()}>
        <p class="import-note">There is no kanban board in this project yet.</p>
      </Match>
      <Match when={doc.error}>
        <p class="import-note">The board could not be read.</p>
      </Match>
      <Match when={!board()}>
        <p class="import-note">Loading…</p>
      </Match>
      <Match when={!sprint()}>
        <p class="import-note">{p.block.sprint ? "The sprint is no longer on the board: pick one in Settings." : "No sprint runs or was completed yet."}</p>
      </Match>
      <Match when={sprint()}>
        {(s) => (
          <section class="sum-panel report-cards">
            <p class="report-burn-line">
              {s().name} · {list().length} {list().length === 1 ? "card" : "cards"}
              <Show when={points()}> · {formatPoints(points())} points</Show>
              <Show when={s().goal}>
                <span class="muted"> · Goal: {s().goal}</span>
              </Show>
            </p>
            <Show when={list().length} fallback={<p class="muted">None.</p>}>
              <table class="sum-table">
                <tbody>
                  <For each={list()}>
                    {(x) => (
                      <tr>
                        <td class="report-cards-key">
                          <span class="ticket-key">{ticketId(board()!.key, x.card)}</span>
                        </td>
                        <td>{x.card.title}</td>
                        <td class="muted">{x.done ? "Done" : x.card.sprintId === s().id ? x.column : (board()!.sprints ?? []).find((o) => o.id === x.card.sprintId)?.name ?? "Backlog"}</td>
                        <td class="num">{x.card.points != null ? `${formatPoints(x.card.points)} pt` : ""}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
          </section>
        )}
      </Match>
    </Switch>
  );
}

export function CardsBlockSettings(p: BlockProps<"cards">) {
  const set = (changes: Partial<BlockOf<"cards">>) => updateBlock(p.block.id, changes);
  const { boardId, board } = useBoard(p);
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder={cardsTitle({ ...p.block, title: "" })} onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <label>
        Shows
        <select class="panel-field" onChange={(e) => set({ show: e.currentTarget.value as CardsShow })}>
          <For each={SHOWS}>{(s) => <option value={s.id} selected={s.id === (p.block.show ?? "done")}>{s.label}</option>}</For>
        </select>
      </label>
      <label>
        Board
        <select class="panel-field" onChange={(e) => set({ board: e.currentTarget.value, sprint: null })}>
          <For each={kanbanBoards(p.projectId)}>{(b) => <option value={b.id} selected={b.id === boardId()}>{b.name}</option>}</For>
        </select>
      </label>
      <label>
        Of
        <select class="panel-field" onChange={(e) => set({ sprint: e.currentTarget.value || null })}>
          <option value="" selected={!p.block.sprint}>
            The active sprint (else the last completed)
          </option>
          <For each={board()?.sprints ?? []}>
            {(s) => (
              <option value={s.id} selected={s.id === p.block.sprint}>
                {s.name}
                {s.state === "active" ? " (active)" : s.state === "done" ? " (completed)" : ""}
              </option>
            )}
          </For>
        </select>
      </label>
    </>
  );
}
