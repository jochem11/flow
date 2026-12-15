// Product Backlog refinement with planning poker: pick a card, everyone on the board
// picks from the deck, hidden until someone turns the votes over; then the team
// agrees and the points are set on the card. The votes go with each person's
// presence on the board (collab), so they are not saved. The rules: poker.ts.

import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { me } from "../../core/auth";
import { MarkdownView } from "../../ui/markdown/Markdown";
import { peers, sharePresence } from "../../collab";
import type { KanbanCard } from "../../core/types";
import { cardById, cardKey, cardsIn, isDone, plannedSprints, setOpenCardId, updateCard } from "./kanban";
import { currentRound, DECK, isRevealed, summarize, type PokerState } from "./poker";
import { formatPoints, stateOf } from "./tickets";
import { NotReadyChip } from "./ScrumParts";
import { toast } from "../../core/toast";

export function KanbanRefinement() {
  const [mine, setMine] = createSignal<PokerState | null>(null);
  // Ours, for the others; gone again when we leave the view
  createEffect(() => sharePresence({ poker: mine() }));
  onCleanup(() => sharePresence({ poker: null }));

  const states = () => [mine(), ...peers().map((p) => p.poker)];
  const round = createMemo(() => currentRound(states()));
  const card = () => (round() ? cardById(round()!.cardId) : undefined);
  const revealed = () => !!round() && isRevealed(states(), round()!.round);
  const inRound = (s: PokerState | null | undefined) => !!s && !!round() && s.round === round()!.round;
  const myVote = () => (inRound(mine()) ? (mine()!.vote ?? null) : null);

  /** Everyone in the round, us first: their name and what they picked */
  const people = createMemo(() => [
    { key: "me", name: `${me()?.user.name ?? "You"} (you)`, state: mine() },
    ...peers().map((p) => ({ key: String(p.clientId), name: p.name, state: p.poker })),
  ]);
  const votes = () => people().flatMap((p) => (inRound(p.state) && p.state!.vote ? [p.state!.vote] : []));
  const summary = () => summarize(votes());

  const start = (c: KanbanCard) => setMine({ cardId: c.id, round: Date.now(), vote: null });
  const vote = (v: string) => round() && setMine({ ...round()!, vote: myVote() === v ? null : v, revealed: inRound(mine()) ? mine()!.revealed : false });
  const reveal = () => round() && setMine({ ...round()!, vote: myVote(), revealed: true });
  const again = () => card() && start(card()!);
  const setPoints = (n: number) => {
    const c = card();
    if (!c) return;
    updateCard(c.id, { points: n });
    toast(`${cardKey(c)}: ${formatPoints(n)} ${n === 1 ? "point" : "points"}`);
  };

  // What to estimate: the backlog and the sprints to come, not what is done
  const candidates = () => [...cardsIn(null), ...plannedSprints().filter((s) => stateOf(s) === "planned").flatMap((s) => cardsIn(s.id))].filter((c) => !isDone(c.id));

  return (
    <div class="kanban-refinement">
      <section class="panel plan-list">
        <header>
          <h3>Product Backlog</h3>
          <span class="muted">pick a card to estimate together</span>
        </header>
        <div class="plan-rows">
          <For each={candidates()} fallback={<p class="muted">Nothing to estimate.</p>}>
            {(c) => (
              <div class="plan-row" classList={{ current: card()?.id === c.id }}>
                <span class="ticket-key">{cardKey(c)}</span>
                <button class="plan-title" onClick={() => setOpenCardId(c.id)}>
                  {c.title}
                </button>
                <NotReadyChip card={c} />
                <span class="badge points-badge" classList={{ none: c.points == null }}>
                  {c.points != null ? `${formatPoints(c.points)} pt` : "– pt"}
                </span>
                <button class="text-btn small" onClick={() => start(c)}>
                  Estimate
                </button>
              </div>
            )}
          </For>
        </div>
      </section>

      <section class="panel poker">
        <Show when={card()} fallback={<p class="muted poker-empty">Pick a card on the left: everyone on this board can then vote.</p>}>
          {(c) => (
            <>
              <header class="poker-card">
                <span class="ticket-key">{cardKey(c())}</span>
                <h3>{c().title}</h3>
                <Show when={c().points != null}>
                  <span class="badge points-badge">now {formatPoints(c().points!)} pt</span>
                </Show>
              </header>
              <Show when={c().description.trim()}>
                <div class="poker-desc">
                  <MarkdownView text={c().description} />
                </div>
              </Show>

              <div class="poker-people">
                <For each={people()}>
                  {(p) => (
                    <div class="poker-person" classList={{ voted: inRound(p.state) && !!p.state!.vote }}>
                      <span class="poker-vote">{inRound(p.state) && p.state!.vote ? (revealed() ? p.state!.vote : "✓") : "…"}</span>
                      <span>{p.name}</span>
                    </div>
                  )}
                </For>
              </div>

              <div class="poker-deck" role="group" aria-label="Your vote">
                <For each={DECK}>
                  {(v) => (
                    <button class="poker-card-btn" classList={{ on: myVote() === v }} disabled={revealed()} onClick={() => vote(v)}>
                      {v}
                    </button>
                  )}
                </For>
              </div>

              <Show
                when={revealed()}
                fallback={
                  <div class="poker-actions">
                    <span class="muted">
                      {votes().length} of {people().length} voted
                    </span>
                    <button class="text-btn primary" disabled={!votes().length} onClick={reveal}>
                      Reveal
                    </button>
                  </div>
                }
              >
                <div class="poker-result">
                  <Show when={summary().suggestion != null} fallback={<p>No numbers to go by: talk it through and vote again.</p>}>
                    <p>
                      {summary().agreed ? "Everyone agrees" : `From ${formatPoints(summary().min!)} to ${formatPoints(summary().max!)}: the lowest and the highest say why`}
                      <span class="muted"> · average {formatPoints(summary().average!)}</span>
                    </p>
                  </Show>
                  <div class="poker-actions">
                    <button class="text-btn" onClick={again}>
                      Vote again
                    </button>
                    <Show when={canEdit() && summary().suggestion != null}>
                      <button class="text-btn primary" onClick={() => setPoints(summary().suggestion!)}>
                        Set {formatPoints(summary().suggestion!)} points
                      </button>
                    </Show>
                  </div>
                  <Show when={canEdit()}>
                    <div class="poker-set">
                      <span class="muted">Or set</span>
                      <For each={[...new Set(summary().numbers)]}>
                        {(n) => (
                          <button class="text-btn small" onClick={() => setPoints(n)}>
                            {formatPoints(n)}
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
              </Show>
            </>
          )}
        </Show>
      </section>
    </div>
  );
}
