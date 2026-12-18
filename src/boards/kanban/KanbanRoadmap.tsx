// The Roadmap of a kanban board: its releases along time, and per release how far
// it is (points and cards done) and which epics go out with it, each with its own
// progress. Cards without a release are last. The rules are in roadmap.ts.

import { createSignal, For, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { ConfirmButton } from "../../ui/ConfirmButton";
import { IconTrash } from "../../ui/icons";
import type { KanbanCard, Release } from "../../core/types";
import { addRelease, allCards, cardKey, deleteRelease, epics, isDone, releaseById, releases, setOpenCardId, updateRelease } from "./kanban";
import { byDate, cardsIn, cardsOf, type Progress } from "./roadmap";
import { formatPoints } from "./tickets";
import { today } from "./planning";

const DAY = 86_400_000;
const daysTo = (date: string) => Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(`${today()}T12:00:00`).getTime()) / DAY);
const tally = (cards: KanbanCard[]): Progress =>
  cards.reduce((p, c) => ({ cards: p.cards + 1, done: p.done + (isDone(c.id) ? 1 : 0), points: p.points + (c.points ?? 0), pointsDone: p.pointsDone + (isDone(c.id) ? (c.points ?? 0) : 0) }), { cards: 0, done: 0, points: 0, pointsDone: 0 });

export function KanbanRoadmap() {
  const list = () => byDate(releases());
  const dated = () => list().filter((r) => r.date);
  const [name, setName] = createSignal("");
  const [date, setDate] = createSignal("");
  const add = (e: Event) => {
    e.preventDefault();
    if (addRelease(name(), date() || null)) {
      setName("");
      setDate("");
    }
  };
  return (
    <div class="kanban-roadmap">
      <Show when={dated().length}>
        <Timeline releases={dated()} />
      </Show>
      <Show when={canEdit()}>
        <form class="roadmap-add panel" onSubmit={add}>
          <strong>New release</strong>
          <input class="kd-input" value={name()} placeholder="Version 1.0" onInput={(e) => setName(e.currentTarget.value)} />
          <input class="kd-input" type="date" value={date()} onInput={(e) => setDate(e.currentTarget.value)} />
          <button class="text-btn primary" type="submit" disabled={!name().trim()}>
            Add
          </button>
        </form>
      </Show>
      <Show when={list().length} fallback={<p class="import-note">No releases yet. Add one, then give cards and epics a release in their dialog.</p>}>
        <For each={list()}>{(r) => <ReleaseSection release={r} />}</For>
      </Show>
      <ReleaseSection release={null} />
    </div>
  );
}

/** The releases on a line from today: where they are in time */
function Timeline(p: { releases: Release[] }) {
  const span = () => Math.max(14, ...p.releases.map((r) => daysTo(r.date!) + 7));
  const at = (r: Release) => `${Math.min(100, Math.max(0, (daysTo(r.date!) / span()) * 100))}%`;
  return (
    <div class="roadmap-line panel">
      <div class="roadmap-axis">
        <span class="roadmap-today" style={{ left: "0%" }}>
          Today
        </span>
        <For each={p.releases}>
          {(r) => (
            <span class="roadmap-mark" classList={{ past: daysTo(r.date!) < 0 }} style={{ left: at(r) }} title={`${r.name}: ${r.date}`}>
              <i />
              <b>{r.name}</b>
              <small>{r.date}</small>
            </span>
          )}
        </For>
      </div>
    </div>
  );
}

/**
 * In the backlog: the epics, each with its release and how far its cards are. They
 * are not planned themselves (their cards are), so they are not in the lists below.
 */
export function BacklogEpics() {
  const list = () => epics();
  return (
    <Show when={list().length}>
      <section class="panel backlog-epics">
        <header class="backlog-epics-head">
          <h3>Epics</h3>
          <span class="muted">their cards are planned in the sprints below</span>
        </header>
        <For each={list()}>
          {(e) => (
            <div class="roadmap-epic">
              <button class="plan-title" onClick={() => setOpenCardId(e.id)}>
                <span class="badge epic-badge is-epic">Epic</span> {e.title}
                <Show when={releaseById(e.releaseId)}>{(r) => <small class="muted"> · {r().name}</small>}</Show>
              </button>
              <Bar progress={tally(cardsOf(e.id, allCards()))} />
            </div>
          )}
        </For>
      </section>
    </Show>
  );
}

function Bar(p: { progress: Progress }) {
  const byPoints = () => p.progress.points > 0;
  const pct = () => {
    const whole = byPoints() ? p.progress.points : p.progress.cards;
    const part = byPoints() ? p.progress.pointsDone : p.progress.done;
    return whole ? Math.round((part / whole) * 100) : 0;
  };
  return (
    <div class="roadmap-progress">
      <div class="plan-meter-bar">
        <div style={{ width: `${pct()}%` }} />
      </div>
      <span class="muted">
        <Show when={byPoints()}>
          {formatPoints(p.progress.pointsDone)} of {formatPoints(p.progress.points)} points ·{" "}
        </Show>
        {p.progress.done} of {p.progress.cards} cards done
      </span>
    </div>
  );
}

function ReleaseSection(p: { release: Release | null }) {
  const id = () => p.release?.id ?? null;
  const cards = () => cardsIn(id(), allCards());
  const epicIds = () => [...new Set(cards().flatMap((c) => (c.epicId ? [c.epicId] : [])))];
  const epicsHere = () => allCards().filter((c) => c.isEpic && (epicIds().includes(c.id) || (c.releaseId ?? null) === id()));
  const loose = () => cards().filter((c) => !c.epicId);
  const left = () => (p.release?.date ? daysTo(p.release.date) : null);
  return (
    <Show when={p.release || cards().length}>
      <section class="panel roadmap-release" classList={{ none: !p.release }}>
        <header>
          <Show when={p.release} fallback={<h3>No release</h3>}>
            {(r) => (
              <>
                <Show when={canEdit()} fallback={<h3>{r().name}</h3>}>
                  <input class="roadmap-name" value={r().name} aria-label="Release name" onChange={(e) => updateRelease(r().id, { name: e.currentTarget.value })} />
                </Show>
                <input class="kd-input roadmap-date" type="date" value={r().date ?? ""} disabled={!canEdit()} onChange={(e) => updateRelease(r().id, { date: e.currentTarget.value || null })} />
                <Show when={left() != null}>
                  <span class="roadmap-left" classList={{ over: left()! < 0 && tally(cards()).done < cards().length }}>
                    {left()! === 0 ? "today" : left()! > 0 ? `in ${left()} ${left() === 1 ? "day" : "days"}` : `${-left()!} days ago`}
                  </span>
                </Show>
                <span class="spacer" />
                <Show when={canEdit()}>
                  <ConfirmButton class="icon-btn small" confirmLabel="Delete?" title="Delete the release (its cards stay)" onConfirm={() => deleteRelease(r().id)}>
                    <IconTrash />
                  </ConfirmButton>
                </Show>
              </>
            )}
          </Show>
        </header>
        <Bar progress={tally(cards())} />
        <For each={epicsHere()}>
          {(e) => {
            const part = () => cardsOf(e.id, cards());
            return (
              <div class="roadmap-epic">
                <button class="plan-title" onClick={() => setOpenCardId(e.id)}>
                  <span class="badge epic-badge is-epic">Epic</span> {e.title}
                </button>
                <Bar progress={tally(part())} />
              </div>
            );
          }}
        </For>
        <Show when={loose().length}>
          <div class="roadmap-cards">
            <For each={loose()}>
              {(c) => (
                <button class="daily-card" onClick={() => setOpenCardId(c.id)}>
                  <span class="ticket-key">{cardKey(c)}</span>
                  <span class="daily-card-title" classList={{ done: isDone(c.id) }}>
                    {c.title}
                  </span>
                  <Show when={c.points != null}>
                    <small class="muted">{formatPoints(c.points!)} pt</small>
                  </Show>
                </button>
              )}
            </For>
          </div>
        </Show>
      </section>
    </Show>
  );
}
