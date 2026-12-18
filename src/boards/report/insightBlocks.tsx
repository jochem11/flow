// Report blocks with insight into a kanban board's work: its velocity over the
// completed sprints, and its flow over a period: the cards per column each day
// (cumulative flow), or how long cards took (cycle and lead times). The numbers:
// kanban/events.ts and flow.ts; the board and its card events: kanbanData.ts.

import { createMemo, For, Match, Show, Switch } from "solid-js";
import type { ChartDoc, FlowShow, KanbanDoc } from "../../core/types";
import { forecast, velocities } from "../kanban/events";
import { useCardEvents } from "../kanban/cardEvents";
import { formatPoints, ticketId } from "../kanban/tickets";
import { addDays, startOfDay } from "../../workspace/time/sums";
import { OwnPeriod, type BlockOf, type BlockProps } from "./blocks";
import { kanbanBoards } from "./burnBlock";
import { cardTimes, cumulativeFlow, percentile, workEvents } from "./flow";
import { doneIds, useKanbanBoard } from "./kanbanData";
import { periodRange } from "./period";
import { ReportChart } from "./ReportChart";
import { report, updateBlock } from "./store";
import { useNow } from "./timeData";

/** Why a block about a board shows nothing (none: it can show it) */
function BoardState(p: { onServer: boolean; boardId: string | null; error: unknown; board: KanbanDoc | null; children: any }) {
  return (
    <Switch fallback={p.children}>
      <Match when={!p.onServer}>
        <p class="import-note">This is read from the server: this project is on this device only.</p>
      </Match>
      <Match when={!p.boardId}>
        <p class="import-note">There is no kanban board in this project yet.</p>
      </Match>
      <Match when={p.error}>
        <p class="import-note">The board could not be read.</p>
      </Match>
      <Match when={!p.board}>
        <p class="import-note">Loading…</p>
      </Match>
    </Switch>
  );
}

function BoardField(p: { projectId: string; value: string | null; onChange: (id: string) => void }) {
  return (
    <label>
      Board
      <select class="panel-field" onChange={(e) => p.onChange(e.currentTarget.value)}>
        <For each={kanbanBoards(p.projectId)}>{(b) => <option value={b.id} selected={b.id === p.value}>{b.name}</option>}</For>
      </select>
    </label>
  );
}

// ---------- velocity ----------

export const velocityTitle = (b: BlockOf<"velocity">) => b.title?.trim() || "Velocity";

export function VelocityBlockView(p: BlockProps<"velocity">) {
  const k = useKanbanBoard(() => p.projectId, () => p.block.board);
  const list = createMemo(() => {
    const b = k.board();
    if (!b) return [];
    const done = doneIds(b);
    const all = velocities(b.sprints ?? [], b.columns.flatMap((c) => c.cards).filter((c) => !c.isEpic), (c) => done.has(c.id));
    return all.slice(-(p.block.count ?? 6));
  });
  const fc = () => forecast(list());
  const doc = (): ChartDoc => ({
    chart: "column",
    title: "",
    yLabel: "Points",
    series: [{ id: "done", name: "Points done" }],
    rows: list().map((v) => ({ id: v.sprint.id, label: v.sprint.name, values: [v.points] })),
  });
  return (
    <BoardState onServer={k.onServer()} boardId={k.boardId()} error={k.doc.error} board={k.board()}>
      <Show when={list().length} fallback={<p class="import-note">No sprint was completed yet: velocity shows from the first one on.</p>}>
        <section class="sum-panel report-insight">
          <ReportChart doc={doc()} height={220} />
          <p class="report-burn-line">
            {list().length} completed {list().length === 1 ? "sprint" : "sprints"}
            <Show when={fc() != null}> · the next sprint can take on about {formatPoints(fc()!)} points ({list().length === 1 ? "what the last one did" : `the average of the last ${Math.min(3, list().length)}`})</Show>
          </p>
        </section>
      </Show>
    </BoardState>
  );
}

export function VelocityBlockSettings(p: BlockProps<"velocity">) {
  const set = (changes: Partial<BlockOf<"velocity">>) => updateBlock(p.block.id, changes);
  const k = useKanbanBoard(() => p.projectId, () => p.block.board);
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder="Velocity" onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <BoardField projectId={p.projectId} value={k.boardId()} onChange={(board) => set({ board })} />
      <label>
        Sprints
        <input class="panel-field report-hours" type="number" min="1" max="30" value={p.block.count ?? 6} onChange={(e) => set({ count: Math.max(1, Number(e.currentTarget.value) || 6) })} />
      </label>
    </>
  );
}

// ---------- flow ----------

const SHOWS: { id: FlowShow; label: string }[] = [
  { id: "cumulative", label: "Cumulative flow" },
  { id: "cycleTime", label: "Cycle and lead times" },
];

export const flowTitle = (b: BlockOf<"flow">) => b.title?.trim() || (SHOWS.find((s) => s.id === (b.show ?? "cumulative"))?.label ?? "Flow");

const dateLabel = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function FlowBlockView(p: BlockProps<"flow">) {
  const k = useKanbanBoard(() => p.projectId, () => p.block.board);
  const events = useCardEvents(() => (k.onServer() ? k.boardId() : null), () => 0);
  /** Of the work: not of epics */
  const work = createMemo(() => (k.board() ? workEvents(events() ?? [], k.board()!.columns) : []));
  const now = useNow();
  const period = createMemo(() => {
    const r = periodRange(p.block.period ?? report.period, now());
    if (r) return r;
    const first = work().reduce((m, e) => Math.min(m, e.at), now());
    return { from: startOfDay(first), to: addDays(startOfDay(now()), 1) };
  });
  const flow = createMemo(() => (k.board() ? cumulativeFlow(k.board()!.columns, work(), period()) : null));
  const times = createMemo(() => (k.board() ? cardTimes(k.board()!.columns, work(), period()) : []));
  /** A bar per day; over long periods one per week (the last day of it) */
  const flowDoc = (): ChartDoc => {
    const f = flow()!;
    const step = f.days.length > 62 ? 7 : 1;
    const at = f.days.map((_, i) => i).filter((i) => (f.days.length - 1 - i) % step === 0);
    return {
      chart: "stacked",
      title: "",
      yLabel: "Cards",
      series: f.series.map((s) => ({ id: s.column, name: s.title })),
      rows: at.map((i) => ({ id: String(f.days[i]), label: dateLabel(f.days[i]), values: f.series.map((s) => s.counts[i]) })),
    };
  };
  const cycle = () => times().flatMap((t) => (t.cycleDays != null ? [t.cycleDays] : []));
  const lead = () => times().flatMap((t) => (t.leadDays != null ? [t.leadDays] : []));
  const cardOf = (id: string) => k.board()?.columns.flatMap((c) => c.cards).find((c) => c.id === id);
  const days = (n: number | null) => (n == null ? "–" : `${formatPoints(n)} ${n === 1 ? "day" : "days"}`);

  return (
    <BoardState onServer={k.onServer()} boardId={k.boardId()} error={k.doc.error ?? events.error} board={k.board()}>
      <Show when={events()} fallback={<p class="import-note">Loading…</p>}>
        <Show
          when={(p.block.show ?? "cumulative") === "cycleTime"}
          fallback={
            <section class="sum-panel report-insight">
              <ReportChart doc={flowDoc()} height={240} />
              <p class="report-burn-line">The cards in each column at the end of each {flowDoc().rows.length < (flow()?.days.length ?? 0) ? "week" : "day"}: a band that widens is work piling up there.</p>
            </section>
          }
        >
          <section class="sum-panel report-insight">
            <div class="time-tiles report-flow-tiles">
              <div class="panel">
                <span>Cycle time, half the cards</span>
                <strong>{days(percentile(cycle(), 0.5))}</strong>
                <small>from started to done</small>
              </div>
              <div class="panel">
                <span>Cycle time, 85% of the cards</span>
                <strong>{days(percentile(cycle(), 0.85))}</strong>
                <small>what to promise</small>
              </div>
              <div class="panel">
                <span>Lead time, half the cards</span>
                <strong>{days(percentile(lead(), 0.5))}</strong>
                <small>from added to done</small>
              </div>
              <div class="panel">
                <span>Done</span>
                <strong>{times().length}</strong>
                <small>in this period</small>
              </div>
            </div>
            <Show when={times().length} fallback={<p class="muted">No card got done in this period.</p>}>
              <div class="sum-table-wrap">
              <table class="sum-table">
                <thead>
                  <tr>
                    <th>Card</th>
                    <th />
                    <th>Done</th>
                    <th class="num">Cycle</th>
                    <th class="num">Lead</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={times()}>
                    {(t) => (
                      <tr>
                        <td class="report-cards-key">
                          <span class="ticket-key">{cardOf(t.cardId) ? ticketId(k.board()!.key, cardOf(t.cardId)!) : ""}</span>
                        </td>
                        <td>{cardOf(t.cardId)?.title ?? <span class="muted">A card no longer on the board</span>}</td>
                        <td>{dateLabel(t.doneAt)}</td>
                        <td class="num">{days(t.cycleDays)}</td>
                        <td class="num">{days(t.leadDays)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
              </div>
            </Show>
          </section>
        </Show>
      </Show>
    </BoardState>
  );
}

export function FlowBlockSettings(p: BlockProps<"flow">) {
  const set = (changes: Partial<BlockOf<"flow">>) => updateBlock(p.block.id, changes);
  const k = useKanbanBoard(() => p.projectId, () => p.block.board);
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder={flowTitle({ ...p.block, title: "" })} onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <label>
        Shows
        <select class="panel-field" onChange={(e) => set({ show: e.currentTarget.value as FlowShow })}>
          <For each={SHOWS}>{(s) => <option value={s.id} selected={s.id === (p.block.show ?? "cumulative")}>{s.label}</option>}</For>
        </select>
      </label>
      <BoardField projectId={p.projectId} value={k.boardId()} onChange={(board) => set({ board })} />
      <OwnPeriod value={p.block.period} fallback="the report's" onChange={(period) => set({ period: period ?? null })} />
    </>
  );
}
