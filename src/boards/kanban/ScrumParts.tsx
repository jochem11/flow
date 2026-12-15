// Scrum's commitments on a kanban board (Scrum Guide 2020): the Product Goal of the
// Product Backlog, and the Definition of Done of the Increment, with the dialog that
// asks for it when a card goes into done. The rules are in scrum.ts.

import { createSignal, For, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { Dialog } from "../../ui/Dialog";
import { productOwner, scrumRoleOf } from "../../core/people";
import { scrumRole } from "../../core/scrumRoles";
import type { KanbanCard } from "../../core/types";
import { cardById, cardKey, dodGate, isDone, kanban, passDodGate, setDefinitionOfDone, setDefinitionOfReady, setDodGate, setProductGoal, toggleDoneCheck, toggleReadyCheck } from "./kanban";
import { dodLines, openDod, openDor } from "./scrum";

const [settingsOpen, setSettingsOpen] = createSignal(false);
export const openScrumSettings = () => setSettingsOpen(true);

/** In the board's bar: the Product Goal and the Definition of Done */
export function ScrumButton() {
  return (
    <>
      <button class="ticket-key-btn" title="The Product Goal, the Definition of Done and the Definition of Ready" onClick={openScrumSettings}>
        Goal &amp; DoD
      </button>
      <Show when={settingsOpen()}>
        <ScrumSettings onClose={() => setSettingsOpen(false)} />
      </Show>
    </>
  );
}

function ScrumSettings(p: { onClose: () => void }) {
  const [goal, setGoal] = createSignal(kanban.productGoal ?? "");
  const [dod, setDod] = createSignal((kanban.definitionOfDone ?? []).join("\n"));
  const [dor, setDor] = createSignal((kanban.definitionOfReady ?? []).join("\n"));
  const edit = canEdit();
  const save = (e: Event) => {
    e.preventDefault();
    setProductGoal(goal());
    setDefinitionOfDone(dodLines(dod()));
    setDefinitionOfReady(dodLines(dor()));
    p.onClose();
  };
  return (
    <Dialog title="Product Goal, Definition of Done and of Ready" onClose={p.onClose}>
      <form class="sprint-form scrum-settings" onSubmit={save}>
        <label>
          <span>Product Goal</span>
          <textarea
            class="kd-input"
            rows={3}
            value={goal()}
            disabled={!edit}
            placeholder="What the product is heading for: the long-term objective the backlog serves"
            onInput={(e) => setGoal(e.currentTarget.value)}
          />
        </label>
        <label>
          <span>Definition of Done</span>
          <textarea
            class="kd-input"
            rows={6}
            value={dod()}
            disabled={!edit}
            placeholder={"One per line, for example:\nCode reviewed\nTests pass\nDeployed to staging\nThe product owner has seen it"}
            onInput={(e) => setDod(e.currentTarget.value)}
          />
          <small>A card meets every line before it is done. Moving it into a done column asks for them.</small>
        </label>
        <label>
          <span>Definition of Ready</span>
          <textarea
            class="kd-input"
            rows={4}
            value={dor()}
            disabled={!edit}
            placeholder={"One per line, for example:\nIt says who it is for and why\nIt has acceptance criteria\nIt is estimated"}
            onInput={(e) => setDor(e.currentTarget.value)}
          />
          <small>Refined enough to plan: a card that does not meet it says "Not ready" in the backlog and at Sprint Planning.</small>
        </label>
        <div class="sprint-form-actions">
          <button type="button" class="text-btn" onClick={p.onClose}>
            {edit ? "Cancel" : "Close"}
          </button>
          <Show when={edit}>
            <button type="submit" class="text-btn primary">
              Save
            </button>
          </Show>
        </div>
      </form>
    </Dialog>
  );
}

/** Above the backlog and the summary: what the product is heading for */
export function ProductGoal() {
  return (
    <Show when={kanban.productGoal || canEdit()}>
      <div class="product-goal" classList={{ empty: !kanban.productGoal }}>
        <span class="product-goal-label">Product Goal</span>
        <Show when={kanban.productGoal} fallback={<span class="muted">None yet: what is the product heading for?</span>}>
          <span>{kanban.productGoal}</span>
        </Show>
        <Show when={productOwner()}>{(po) => <span class="muted product-goal-owner">Product Owner: {po().name}</span>}</Show>
        <Show when={canEdit()}>
          <button class="kd-link" onClick={openScrumSettings}>
            {kanban.productGoal ? "Edit" : "Set it"}
          </button>
        </Show>
      </div>
    </Show>
  );
}

/** The lines of the Definition of Done to check off on a card (its dialog, and the gate) */
export function DodChecklist(p: { cardId: string }) {
  const card = () => cardById(p.cardId);
  return (
    <div class="dod-list">
      <For each={kanban.definitionOfDone ?? []}>
        {(line) => (
          <label class="dod-line">
            <input type="checkbox" disabled={!canEdit()} checked={(card()?.doneChecks ?? []).includes(line)} onChange={() => toggleDoneCheck(p.cardId, line)} />
            <span>{line}</span>
          </label>
        )}
      </For>
    </div>
  );
}

/** A card on its way into done while it does not meet the Definition of Done yet */
export function DodDialog() {
  return (
    <Show when={dodGate()} keyed>
      {(g) => {
        const card = () => cardById(g.cardId);
        const open = () => (card() ? openDod(card()!, kanban.definitionOfDone) : []);
        return (
          <Dialog title="Definition of Done" onClose={() => setDodGate(null)}>
            <div class="dod-gate">
              <p>
                <strong>{card() && cardKey(card()!)}</strong> {card()?.title}
                <br />
                <span class="muted">{open().length ? `${open().length} of ${(kanban.definitionOfDone ?? []).length} still to meet before it is done.` : "It meets all of it."}</span>
              </p>
              <DodChecklist cardId={g.cardId} />
              <div class="sprint-form-actions">
                <button type="button" class="text-btn" onClick={() => setDodGate(null)}>
                  Cancel
                </button>
                <Show when={open().length}>
                  <button type="button" class="text-btn danger" title="Done without meeting all of it: the card shows that" onClick={() => passDodGate(true)}>
                    Move anyway
                  </button>
                </Show>
                <button type="button" class="text-btn primary" disabled={open().length > 0} onClick={() => passDodGate(false)}>
                  Move to done
                </button>
              </div>
            </div>
          </Dialog>
        );
      }}
    </Show>
  );
}

/** A person's accountability in the Scrum Team, as a small badge (none without one) */
export function ScrumBadge(p: { userId: string }) {
  return (
    <Show when={scrumRole(scrumRoleOf(p.userId))}>
      {(r) => (
        <span class="scrum-badge" classList={{ [r().id]: true }} title={`${r().label}: ${r().title}`}>
          {r().short}
        </span>
      )}
    </Show>
  );
}

/** The lines of the Definition of Ready to check off on a card */
export function ReadyChecklist(p: { cardId: string }) {
  const card = () => cardById(p.cardId);
  return (
    <div class="dod-list">
      <For each={kanban.definitionOfReady ?? []}>
        {(line) => (
          <label class="dod-line">
            <input type="checkbox" disabled={!canEdit()} checked={(card()?.readyChecks ?? []).includes(line)} onChange={() => toggleReadyCheck(p.cardId, line)} />
            <span>{line}</span>
          </label>
        )}
      </For>
    </div>
  );
}

/** Whether a card is not refined enough to plan (it is not done, and the board has a Definition of Ready it does not meet) */
export const notReady = (card: KanbanCard) => !isDone(card.id) && openDor(card, kanban.definitionOfReady).length > 0;

/** "Not ready" on a card that does not meet the Definition of Ready */
export function NotReadyChip(p: { card: KanbanCard }) {
  return (
    <Show when={notReady(p.card)}>
      <span class="badge not-ready" title={`Not ready to plan: ${openDor(p.card, kanban.definitionOfReady).join(", ")}`}>
        Not ready
      </span>
    </Show>
  );
}
