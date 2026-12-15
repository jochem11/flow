// Epics and releases in the kanban board's views: the fields of a card (its epic,
// whether it is one, its release), a chip naming a card's epic, and the epic filter.
// The rules are in roadmap.ts; the Roadmap view is KanbanRoadmap.tsx.

import { For, Show } from "solid-js";
import { canEdit } from "../../core/access";
import type { KanbanCard } from "../../core/types";
import { cardById, epics, releaseById, releases, setCardEpic, setCardRelease, setEpic } from "./kanban";
import { filter, updateFilter } from "./kanbanView";
import { byDate } from "./roadmap";

/** In a card's dialog: an epic or part of one, and its release */
export function EpicFields(p: { card: KanbanCard }) {
  const others = () => epics().filter((e) => e.id !== p.card.id);
  return (
    <>
      <div class="kd-field">
        <div class="kd-label">Epic</div>
        <label class="kd-check">
          <input type="checkbox" checked={!!p.card.isEpic} disabled={!canEdit()} onChange={(e) => setEpic(p.card.id, e.currentTarget.checked)} />
          <span>This card is an epic</span>
        </label>
        <Show when={!p.card.isEpic}>
          <select class="kd-select" value={p.card.epicId ?? ""} disabled={!canEdit()} onChange={(e) => setCardEpic(p.card.id, e.currentTarget.value || null)}>
            <option value="">Not part of an epic</option>
            <For each={others()}>{(e) => <option value={e.id}>{e.title}</option>}</For>
          </select>
        </Show>
      </div>
      <div class="kd-field">
        <div class="kd-label">Release</div>
        <select class="kd-select" value={p.card.releaseId ?? ""} disabled={!canEdit()} onChange={(e) => setCardRelease(p.card.id, e.currentTarget.value || null)}>
          <option value="">
            {!p.card.releaseId && p.card.epicId && releaseById(cardById(p.card.epicId)?.releaseId) ? `With its epic: ${releaseById(cardById(p.card.epicId)?.releaseId)!.name}` : "None"}
          </option>
          <For each={byDate(releases())}>{(r) => <option value={r.id}>{r.date ? `${r.name} (${r.date})` : r.name}</option>}</For>
        </select>
      </div>
    </>
  );
}

/** On a card: the epic it is part of, or that it is an epic */
export function EpicChip(p: { card: KanbanCard }) {
  const epic = () => (p.card.epicId ? cardById(p.card.epicId) : undefined);
  return (
    <>
      <Show when={p.card.isEpic}>
        <span class="badge epic-badge is-epic" title="An epic: a large piece of work other cards are part of">
          Epic
        </span>
      </Show>
      <Show when={epic()}>
        {(e) => (
          <button
            class="badge epic-badge"
            title={`Part of the epic “${e().title}”: show only that epic`}
            onClick={(ev) => {
              ev.stopPropagation();
              updateFilter({ epicId: e().id });
            }}
          >
            {e().title}
          </button>
        )}
      </Show>
    </>
  );
}

/** In the board's filter bar: one epic and its cards */
export function EpicFilter() {
  return (
    <Show when={epics().length}>
      <select class="kanban-filter-select" value={filter().epicId ?? ""} onChange={(e) => updateFilter({ epicId: e.currentTarget.value || null })}>
        <option value="">Any epic</option>
        <For each={epics()}>{(e) => <option value={e.id}>{e.title}</option>}</For>
      </select>
    </Show>
  );
}
