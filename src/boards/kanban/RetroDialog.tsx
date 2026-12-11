// The Sprint Retrospective (Scrum Guide 2020): what went well, what to improve, and
// the actions the team takes on, kept with the sprint. An action becomes a card in
// the backlog ("To backlog"), labelled Retro, so it is planned like other work.

import { createSignal, For, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { Dialog } from "../../ui/Dialog";
import { IconTrash } from "../../ui/icons";
import { addRetroItem, cardById, cardKey, removeRetroItem, retroActionToCard, setOpenCardId, sprintById, type RetroList } from "./kanban";

const [retroOf, setRetroOf] = createSignal<string | null>(null);
/** Opens the retrospective of a sprint */
export const openRetro = (sprintId: string) => setRetroOf(sprintId);

const LISTS: { list: RetroList; title: string; hint: string }[] = [
  { list: "wentWell", title: "Went well", hint: "What helped, what to keep doing" },
  { list: "toImprove", title: "To improve", hint: "What got in the way" },
  { list: "actions", title: "Actions", hint: "What the team will do about it" },
];

export function RetroDialog() {
  return (
    <Show when={sprintById(retroOf())}>
      {(s) => (
        <Dialog title={`Retrospective: ${s().name}`} onClose={() => setRetroOf(null)}>
          <div class="retro">
            <For each={LISTS}>{(l) => <RetroColumn sprintId={s().id} {...l} />}</For>
          </div>
        </Dialog>
      )}
    </Show>
  );
}

function RetroColumn(p: { sprintId: string; list: RetroList; title: string; hint: string }) {
  const [text, setText] = createSignal("");
  const items = () => sprintById(p.sprintId)?.retro?.[p.list] ?? [];
  const add = (e: Event) => {
    e.preventDefault();
    addRetroItem(p.sprintId, p.list, text());
    setText("");
  };
  return (
    <section class="retro-col" classList={{ [`retro-${p.list}`]: true }}>
      <h3>{p.title}</h3>
      <For each={items()} fallback={<p class="muted retro-empty">{p.hint}</p>}>
        {(item) => (
          <div class="retro-item">
            <span class="retro-text">{item.text}</span>
            <Show when={item.author}>
              <small class="muted">{item.author}</small>
            </Show>
            <div class="retro-item-tools">
              <Show when={p.list === "actions"}>
                <Show
                  when={item.cardId ? cardById(item.cardId) : undefined}
                  fallback={
                    <Show when={canEdit()}>
                      <button class="text-btn small" title="A card in the backlog, labelled Retro" onClick={() => retroActionToCard(p.sprintId, item.id)}>
                        To backlog
                      </button>
                    </Show>
                  }
                >
                  {(c) => (
                    <button class="ticket-key retro-card" title="Open the card" onClick={() => setOpenCardId(c().id)}>
                      {cardKey(c()) || "Card"}
                    </button>
                  )}
                </Show>
              </Show>
              <Show when={canEdit()}>
                <button class="icon-btn small" title="Remove" onClick={() => removeRetroItem(p.sprintId, p.list, item.id)}>
                  <IconTrash />
                </button>
              </Show>
            </div>
          </div>
        )}
      </For>
      <Show when={canEdit()}>
        <form onSubmit={add}>
          <input class="kd-input" value={text()} placeholder="Add…" onInput={(e) => setText(e.currentTarget.value)} />
        </form>
      </Show>
    </section>
  );
}
