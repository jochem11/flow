// The burn chart block of a report: a burn-down or burn-up of a kanban board in
// the project, of a sprint (the active one, unless one is picked) or of the whole
// board over the report's period. The numbers come from the server (burnData.ts),
// the days from burn.ts, the drawing from BurnChart.tsx.

import { createMemo, For, Match, Show, Switch } from "solid-js";
import type { BurnKind, BurnUnit } from "../../core/types";
import { docsOf, projectById } from "../../workspace/workspace";
import { addDays, startOfDay } from "../../workspace/time/sums";
import { OwnPeriod, type BlockOf, type BlockProps } from "./blocks";
import { activeSprint, amount, burnDays, dayStart, eventsOf, pickUnit, sprintSpan } from "./burn";
import { BurnChart } from "./BurnChart";
import { useBurnData } from "./burnData";
import { periodRange } from "./period";
import { report, updateBlock } from "./store";
import { useNow } from "./timeData";

/** The sprint setting that means the whole board, over the period */
export const WHOLE_BOARD = "range";

export const burnTitle = (b: BlockOf<"burn">) => b.title?.trim() || (b.chart === "up" ? "Burn-up" : "Burn-down");

/** The kanban boards of a project, in their order */
export const kanbanBoards = (projectId: string) =>
  docsOf(projectId)
    .filter((d) => d.kind === "kanban" && !d.page)
    .sort((a, b) => a.order - b.order);

/** The board, its data and what the block shows of it */
function useBurn(p: BlockProps<"burn">) {
  const onServer = () => !!projectById(p.projectId)?.role;
  const boardId = () => {
    const boards = kanbanBoards(p.projectId);
    return (boards.find((b) => b.id === p.block.board) ?? boards[0])?.id ?? null;
  };
  const data = useBurnData(() => (onServer() ? boardId() : null));
  const now = useNow();
  const shown = createMemo(() => {
    const d = data();
    if (!d) return null;
    const kind: BurnKind = p.block.chart ?? "down";
    if (p.block.sprint === WHOLE_BOARD) {
      const events = eventsOf(d, null);
      const today = startOfDay(now());
      const period = periodRange(p.block.period ?? report.period, now()) ?? {
        from: events.length ? startOfDay(events[0].at) : today,
        to: addDays(today, 1),
      };
      const unit: BurnUnit = p.block.unit ?? pickUnit(events);
      return { name: "Whole board", unit, kind, dated: true, sprint: false, burn: burnDays(events, period, unit, kind, now(), { ideal: true }) };
    }
    const sprint = p.block.sprint ? d.sprints.find((s) => s.id === p.block.sprint) : activeSprint(d);
    if (!sprint) return { missing: p.block.sprint ? "The sprint is no longer on the board: pick one in Settings." : "No active sprint: pick a sprint in Settings, or the whole board." };
    const events = eventsOf(d, sprint.id);
    const { period, dated } = sprintSpan(sprint, events, now());
    const until = sprint.state === "done" && sprint.completedOn ? addDays(dayStart(sprint.completedOn), 1) - 1 : undefined;
    const unit: BurnUnit = p.block.unit ?? pickUnit(events);
    return { name: sprint.name, unit, kind, dated, sprint: true, burn: burnDays(events, period, unit, kind, now(), { ideal: dated, until }) };
  });
  return { onServer, boardId, data, now, shown };
}

export function BurnBlockView(p: BlockProps<"burn">) {
  const { onServer, boardId, data, now, shown } = useBurn(p);
  const line = () => {
    const s = shown();
    if (!s || !("burn" in s) || !s.burn) return "";
    const b = s.burn;
    const parts = [s.name, s.kind === "down" ? `${amount(b.total - b.done, s.unit)} left of ${amount(b.total, s.unit)}` : `${amount(b.done, s.unit)} of ${amount(b.total, s.unit)} done`];
    // Days left: only of a sprint with an end date
    if (s.sprint && s.dated && b.daysLeft != null) parts.push(b.daysLeft === 1 ? "1 day left" : `${b.daysLeft} days left`);
    if (b.added > 0) parts.push(`${amount(b.added, s.unit)} added`);
    if (b.added < 0) parts.push(`${amount(-b.added, s.unit)} taken out`);
    return parts.join(" · ");
  };
  return (
    <Switch>
      <Match when={!onServer()}>
        <p class="import-note">A burn chart needs the board's history, which the server keeps: this project is on this device only.</p>
      </Match>
      <Match when={!boardId()}>
        <p class="import-note">There is no kanban board in this project yet.</p>
      </Match>
      <Match when={data.error}>
        <p class="import-note">The board's progress could not be read.</p>
      </Match>
      <Match when={!shown()}>
        <p class="import-note">Loading…</p>
      </Match>
      <Match when={shown() && "missing" in shown()! && shown()}>
        {(s) => <p class="import-note">{(s() as { missing: string }).missing}</p>}
      </Match>
      <Match when={shown() && "burn" in shown()! && (shown() as Exclude<ReturnType<typeof shown>, null | { missing: string }>)}>
        {(s) => (
          <section class="sum-panel report-burn">
            <Show when={s().burn.days.some((d) => d.value != null)} fallback={<p class="import-note">Nothing is known of these days yet: the board's progress is kept from when it is saved.</p>}>
              <BurnChart burn={s().burn} kind={s().kind} unit={s().unit} now={now()} />
            </Show>
            <p class="report-burn-line">{line()}</p>
            <Show when={!s().dated}>
              <p class="report-burn-hint">Give the sprint a start and an end date for an ideal line.</p>
            </Show>
          </section>
        )}
      </Match>
    </Switch>
  );
}

const UNITS: { id: BurnUnit | ""; label: string }[] = [
  { id: "", label: "Automatic" },
  { id: "points", label: "Story points" },
  { id: "hours", label: "Estimated hours" },
  { id: "cards", label: "Cards" },
];

export function BurnBlockSettings(p: BlockProps<"burn">) {
  const set = (changes: Partial<BlockOf<"burn">>) => updateBlock(p.block.id, changes);
  const { boardId, data } = useBurn(p);
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder={burnTitle({ ...p.block, title: "" })} onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <label>
        Chart
        <select class="panel-field" onChange={(e) => set({ chart: e.currentTarget.value as BurnKind })}>
          <option value="down" selected={(p.block.chart ?? "down") === "down"}>
            Burn-down: the work left
          </option>
          <option value="up" selected={p.block.chart === "up"}>
            Burn-up: the work done, and all of it
          </option>
        </select>
      </label>
      <label>
        Board
        <select class="panel-field" onChange={(e) => set({ board: e.currentTarget.value, sprint: null })}>
          <For each={kanbanBoards(p.projectId)}>
            {(b) => (
              <option value={b.id} selected={b.id === boardId()}>
                {b.name}
              </option>
            )}
          </For>
        </select>
      </label>
      <label>
        Of
        <select class="panel-field" onChange={(e) => set({ sprint: e.currentTarget.value || null })}>
          <option value="" selected={!p.block.sprint}>
            The active sprint
          </option>
          <For each={data()?.sprints ?? []}>
            {(s) => (
              <option value={s.id} selected={s.id === p.block.sprint}>
                {s.name}
                {s.state === "active" ? " (active)" : s.state === "done" ? " (completed)" : ""}
              </option>
            )}
          </For>
          <option value={WHOLE_BOARD} selected={p.block.sprint === WHOLE_BOARD}>
            The whole board, over a period
          </option>
        </select>
      </label>
      <label>
        Counts
        <select class="panel-field" onChange={(e) => set({ unit: (e.currentTarget.value || null) as BurnUnit | null })}>
          <For each={UNITS}>{(u) => <option value={u.id} selected={u.id === (p.block.unit ?? "")}>{u.label}</option>}</For>
        </select>
      </label>
      <Show when={p.block.sprint === WHOLE_BOARD}>
        <OwnPeriod value={p.block.period} fallback="the report's" onChange={(period) => set({ period: period ?? null })} />
      </Show>
    </>
  );
}
