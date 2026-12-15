// The Daily Scrum (Scrum Guide 2020): fifteen minutes on the progress towards the
// Sprint Goal. Per Developer: what got done and what moved since the last working
// day, what they work on now, and what is stuck (waiting for another card, or not
// moving). With the Sprint Goal, the days left and the burn-down on top.

import { createMemo, For, Show } from "solid-js";
import { Avatar } from "../../account/AccountMenu";
import { personById } from "../../core/people";
import type { KanbanCard } from "../../core/types";
import { openDoc, projectById } from "../../workspace/workspace";
import { activeSprints, cardKey, cardsIn, kanban, setOpenCardId } from "./kanban";
import { daily, lastWorkday } from "./events";
import { useCardEvents } from "./cardEvents";
import { useNow } from "../report/timeData";
import { sprintDates, sprintLeft } from "./KanbanBacklog";
import { SprintBurn } from "./SprintBurn";
import { ProductGoal, ScrumBadge } from "./ScrumParts";

const WEEK = 7 * 86_400_000;

export function KanbanDaily() {
  const sprint = () => activeSprints()[0];
  const now = useNow();
  const since = createMemo(() => lastWorkday(now()));
  const onServer = () => !!projectById(openDoc()?.projectId ?? "")?.role;
  // A week back: enough to see what has not moved for days
  const events = useCardEvents(() => (onServer() ? openDoc()?.id : null), () => since() - WEEK);
  const people = createMemo(() => {
    const s = sprint();
    if (!s) return [];
    return daily(cardsIn(s.id), kanban.columns, events() ?? [], since(), now());
  });
  const sinceText = () => new Date(since()).toLocaleDateString("en-GB", { weekday: "long" });

  return (
    <div class="kanban-daily">
      <Show when={sprint()} fallback={<p class="import-note">No sprint runs: start one in the backlog, and the Daily Scrum shows its progress here.</p>}>
        {(s) => (
          <>
            <section class="panel daily-head">
              <header>
                <h3>{s().name}</h3>
                <span class="muted">{sprintDates(s())}</span>
                <Show when={sprintLeft(s())}>{(l) => <strong classList={{ over: l().over }}>{l().text}</strong>}</Show>
              </header>
              <p class="daily-goal">
                <span class="product-goal-label">Sprint Goal</span> {s().goal || <span class="muted">none</span>}
              </p>
              <SprintBurn sprint={s()} />
            </section>
            <ProductGoal />
            <Show when={onServer()} fallback={<p class="import-note">What moved since yesterday is kept by the server: this board is on this device only.</p>}>
              <p class="muted daily-since">Since {sinceText()}</p>
              <div class="daily-people">
                <For each={people()} fallback={<p class="muted">Nothing in progress in this sprint yet.</p>}>
                  {(p) => (
                    <section class="panel daily-person">
                      <header>
                        <Show when={p.userId} fallback={<strong>Nobody yet</strong>}>
                          <Avatar name={personById(p.userId)?.name ?? "?"} url={personById(p.userId)?.avatarUrl} size={26} />
                          <strong>{personById(p.userId)?.name ?? "Former member"}</strong>
                          <ScrumBadge userId={p.userId} />
                        </Show>
                      </header>
                      <Part title="Done" cards={p.done} />
                      <Part title="Moved on" cards={p.moved} />
                      <Part title="Working on" cards={p.doing} />
                      <Show when={p.stuck.length}>
                        <div class="daily-part stuck">
                          <h4>Stuck</h4>
                          <For each={p.stuck}>{(s) => <CardLine card={s.card} note={s.why} />}</For>
                        </div>
                      </Show>
                    </section>
                  )}
                </For>
              </div>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}

function Part(p: { title: string; cards: KanbanCard[] }) {
  return (
    <Show when={p.cards.length}>
      <div class="daily-part">
        <h4>{p.title}</h4>
        <For each={p.cards}>{(c) => <CardLine card={c} />}</For>
      </div>
    </Show>
  );
}

function CardLine(p: { card: KanbanCard; note?: string }) {
  return (
    <button class="daily-card" onClick={() => setOpenCardId(p.card.id)}>
      <span class="ticket-key">{cardKey(p.card)}</span>
      <span class="daily-card-title">{p.card.title}</span>
      <Show when={p.note}>
        <small>{p.note}</small>
      </Show>
    </button>
  );
}
