// Sprint Planning (Scrum Guide 2020): why this sprint is worth doing (its Sprint
// Goal), what can be done (cards from the Product Backlog, against the forecast the
// last sprints give and the hours people have), and how (the cards' estimates).
// The actions of the last retrospective are on top, to plan them in too.

import { createMemo, createSignal, For, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { people } from "../../core/people";
import { Avatar } from "../../account/AccountMenu";
import type { KanbanCard } from "../../core/types";
import { allCards, cardById, cardKey, cardsIn, formatHours, isDone, kanban, plannedSprints, planCard, retroActionToCard, setCapacity, setOpenCardId, sprintById, sprints, updateSprint } from "./kanban";
import { capacityHours, capacityOf, forecast, velocities } from "./events";
import { formatPoints, stateOf } from "./tickets";
import { openRetro } from "./RetroDialog";
import { NotReadyChip, notReady, ScrumBadge } from "./ScrumParts";
import { openDor } from "./scrum";
import { toast } from "../../core/toast";
import { sprintDates } from "./KanbanBacklog";

/** Into the sprint; one not refined enough goes in with a warning (Definition of Ready) */
function plan(card: KanbanCard, sprintId: string) {
  planCard(card.id, sprintId);
  if (notReady(card)) toast(`${cardKey(card)} is not ready: ${openDor(card, kanban.definitionOfReady).join(", ")}`, "error");
}

const sum = (cards: KanbanCard[], f: (c: KanbanCard) => number | null | undefined) => cards.reduce((n, c) => n + (f(c) ?? 0), 0);

export function KanbanPlanning() {
  // The sprint to plan: the next planned one, else the one that runs
  const choices = () => plannedSprints();
  const [picked, setPicked] = createSignal<string | null>(null);
  const sprint = () => sprintById(picked()) ?? choices().find((s) => stateOf(s) === "planned") ?? choices()[0];
  const backlog = () => cardsIn(null).filter((c) => !isDone(c.id));
  const planned = () => (sprint() ? cardsIn(sprint()!.id) : []);
  const velocity = createMemo(() => velocities(sprints(), allCards(), (c) => isDone(c.id)));
  const fc = () => forecast(velocity());
  const points = () => sum(planned(), (c) => c.points);
  const hours = () => sum(planned(), (c) => c.expectedHours);
  const cap = () => (sprint() ? capacityHours(sprint()!) : 0);
  // The actions of the last completed sprint's retrospective
  const lastRetro = () => [...sprints()].reverse().find((s) => stateOf(s) === "done" && s.retro?.actions?.length);

  return (
    <div class="kanban-planning">
      <Show when={lastRetro()}>
        {(s) => (
          <section class="panel plan-retro">
            <header>
              <h3>Actions from the retrospective of {s().name}</h3>
              <button class="kd-link" onClick={() => openRetro(s().id)}>
                Open it
              </button>
            </header>
            <For each={s().retro!.actions}>
              {(a) => (
                <div class="plan-retro-item">
                  <span>{a.text}</span>
                  <Show
                    when={a.cardId ? cardById(a.cardId) : undefined}
                    fallback={
                      <Show when={canEdit()}>
                        <button class="text-btn small" onClick={() => retroActionToCard(s().id, a.id)}>
                          To backlog
                        </button>
                      </Show>
                    }
                  >
                    {(c) => (
                      <button class="ticket-key" onClick={() => setOpenCardId(c().id)}>
                        {cardKey(c())}
                      </button>
                    )}
                  </Show>
                </div>
              )}
            </For>
          </section>
        )}
      </Show>

      <Show when={sprint()} fallback={<p class="import-note">No sprint to plan: create one in the backlog.</p>}>
        {(s) => (
          <div class="plan-cols">
            <section class="panel plan-list">
              <header>
                <h3>Product Backlog</h3>
                <span class="muted">
                  {backlog().length} cards · {formatPoints(sum(backlog(), (c) => c.points))} pt
                </span>
              </header>
              <div class="plan-rows">
                <For each={backlog()} fallback={<p class="muted">The backlog is empty.</p>}>
                  {(c) => <PlanRow card={c} action={canEdit() ? { label: "Add →", title: `Into ${s().name}`, run: () => plan(c, s().id) } : undefined} />}
                </For>
              </div>
            </section>

            <section class="panel plan-list plan-sprint">
              <header>
                <Show when={choices().length > 1} fallback={<h3>{s().name}</h3>}>
                  <select class="kd-select plan-pick" value={s().id} onChange={(e) => setPicked(e.currentTarget.value)}>
                    <For each={choices()}>
                      {(x) => (
                        <option value={x.id} selected={x.id === s().id}>
                          {x.name}
                          {stateOf(x) === "active" ? " (active)" : ""}
                        </option>
                      )}
                    </For>
                  </select>
                </Show>
                <span class="muted">{sprintDates(s())}</span>
              </header>
              <label class="plan-goal">
                <span>Sprint Goal: why is this sprint worth doing?</span>
                <textarea class="kd-input" rows={2} value={s().goal ?? ""} disabled={!canEdit()} placeholder="For example: people can pay with a credit card" onChange={(e) => updateSprint(s().id, { goal: e.currentTarget.value })} />
              </label>

              <div class="plan-meters">
                <Meter part={points()} whole={fc()} label={fc() == null ? `${formatPoints(points())} points planned (no completed sprints yet to forecast from)` : `${formatPoints(points())} of ${formatPoints(fc()!)} points: ${velocity().length === 1 ? "what the last sprint did" : `the average of the last ${Math.min(3, velocity().length)} sprints`}`} />
                <Meter part={hours()} whole={cap() || null} label={cap() ? `${formatHours(hours())} estimated of ${formatHours(cap())} people have` : `${formatHours(hours())} estimated (fill in the hours people have, below)`} />
              </div>

              <div class="plan-rows">
                <For each={planned()} fallback={<p class="muted">Add cards from the backlog.</p>}>
                  {(c) => <PlanRow card={c} action={canEdit() && !isDone(c.id) ? { label: "← Remove", title: "Back to the backlog", run: () => planCard(c.id, null) } : undefined} />}
                </For>
              </div>

              <h4>Capacity: the hours each person has for it</h4>
              <div class="plan-capacity">
                <For each={people()} fallback={<p class="muted">The people of a board on the server show here.</p>}>
                  {(u) => (
                    <label class="plan-person">
                      <Avatar name={u.name} url={u.avatarUrl} size={22} />
                      <span class="plan-person-name">
                        {u.name} <ScrumBadge userId={u.id} />
                      </span>
                      <input
                        class="kd-input kd-number"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="–"
                        disabled={!canEdit()}
                        value={capacityOf(s(), u.id) ?? ""}
                        onChange={(e) => setCapacity(s().id, u.id, e.currentTarget.value === "" ? null : Number(e.currentTarget.value))}
                      />
                      <small class="muted">hours</small>
                    </label>
                  )}
                </For>
              </div>

              <Show when={velocity().length}>
                <h4>Velocity of the last sprints</h4>
                <div class="plan-velocity">
                  <For each={velocity().slice(-5)}>
                    {(v) => (
                      <span>
                        {v.sprint.name} <strong>{formatPoints(v.points)}</strong>
                      </span>
                    )}
                  </For>
                </div>
              </Show>
            </section>
          </div>
        )}
      </Show>
    </div>
  );
}

function PlanRow(p: { card: KanbanCard; action?: { label: string; title: string; run: () => void } }) {
  return (
    <div class="plan-row">
      <span class="ticket-key">{cardKey(p.card)}</span>
      <button class="plan-title" onClick={() => setOpenCardId(p.card.id)}>
        {p.card.title}
      </button>
      <NotReadyChip card={p.card} />
      <Show when={p.card.points != null}>
        <span class="badge points-badge">{formatPoints(p.card.points!)} pt</span>
      </Show>
      <Show when={p.card.expectedHours != null}>
        <span class="badge">{formatHours(p.card.expectedHours!)}</span>
      </Show>
      <Show when={p.action}>
        {(a) => (
          <button class="text-btn small" title={a().title} onClick={a().run}>
            {a().label}
          </button>
        )}
      </Show>
    </div>
  );
}

/** A bar of what is planned against what fits; red past it */
function Meter(p: { part: number; whole: number | null; label: string }) {
  const pct = () => (p.whole ? Math.min(100, (p.part / p.whole) * 100) : 0);
  const over = () => !!p.whole && p.part > p.whole;
  return (
    <div class="plan-meter" classList={{ over: over() }}>
      <div class="plan-meter-bar">
        <div style={{ width: `${pct()}%` }} />
      </div>
      <span>{p.label}</span>
    </div>
  );
}
