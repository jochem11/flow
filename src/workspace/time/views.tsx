// The parts of the time report, shared by the project's time overview
// (TimeReport.tsx) and the time blocks of report boards (src/boards/report/):
// totals, the chart, Summary, Weekly and Detailed, and the filters' choices.

import { createMemo, createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { get } from "../../core/server";
import { theme } from "../../core/theme";
import type { Member, TimeEntryRow, TimeReport as Report } from "../../core/types";
import { formatHours, setOpenCardId } from "../../boards/kanban/kanban";
import { DARK, LIGHT, renderChart, type Hit } from "../../boards/chart/render";
import { Avatar } from "../../account/AccountMenu";
import { IconChevronRight } from "../../ui/icons";
import { openDocument } from "../workspace";
import {
  activityName,
  addDays,
  CARDS,
  cardName,
  categoryOf,
  categoryOfEntry,
  chartData,
  dayKey,
  GROUP_NAMES,
  HOUR,
  NOT_ON_A_CARD,
  personKey,
  personName,
  startOfDay,
  summarize,
  totalMs,
  week,
  type Filters,
  type Group,
  type GroupBy,
  type Period,
  type Piece,
} from "./sums";

export const GROUPS: GroupBy[] = ["person", "category", "board", "card", "label", "sprint", "day"];

/** Hours as the boards write them: "2h 15m" */
export const hrs = (ms: number) => formatHours(ms / HOUR);
export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
export const dayName = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
};
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const isDark = () => theme() === "dark" || (theme() === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

/** Opens a session's card on its board (time not on a card: nothing) */
export async function openCardOf(projectId: string, x: Piece) {
  if (!x.card || !x.board) return;
  await openDocument(projectId, x.board.id);
  setOpenCardId(x.card.id);
}

// ---------- what the filters can be set to: everything in the report ----------

export type Options = [string, string][];

export function filterOptions(r: Report | undefined, cardKey?: string) {
  const people = new Map<string, string>();
  for (const e of r?.entries ?? []) people.set(personKey(e), personName(e));
  const labels = new Set<string>();
  const sprints = new Set<string>();
  for (const c of r?.cards ?? []) {
    c.labels.forEach((l) => labels.add(l));
    sprints.add(c.sprint ?? "");
  }
  // Time not on a card: its categories, and the ones without a board or a sprint
  const categories = new Map<string, string>();
  let free = false;
  let noBoard = false;
  for (const e of r?.entries ?? []) {
    categories.set(...categoryOfEntry(e));
    if (!e.cardId) free = true;
    if (!e.boardId) noBoard = true;
  }
  const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
  const card = cardKey ? r?.cards.find((x) => `${x.boardId}/${x.id}` === cardKey) : undefined;
  return {
    people: [...people].sort(byName) as Options,
    categories: [...categories].sort((a, b) => (a[0] === CARDS ? -1 : b[0] === CARDS ? 1 : byName(a, b))) as Options,
    boards: [...(r?.boards ?? []).map((b) => [b.id, b.name] as [string, string]).sort(byName), ...(noBoard ? [["", "No board"] as [string, string]] : [])] as Options,
    labels: [["", "No label"] as [string, string], ...[...labels].sort().map((l) => [l, l] as [string, string])] as Options,
    sprints: [...[...sprints].map((s) => [s, s || "Backlog"] as [string, string]).sort(byName), ...(free ? [[NOT_ON_A_CARD, "Not on a card"] as [string, string]] : [])] as Options,
    card: card ? cardName(card) : null,
  };
}

// ---------- totals ----------

/** The cards in the time, once each */
export function cardsIn(list: Piece[]) {
  const seen = new Map<string, NonNullable<Piece["card"]>>();
  for (const x of list) if (x.card && x.board) seen.set(x.board.id + "/" + x.card.id, x.card);
  return [...seen.values()];
}

/** Hours typed in under "Completed" (no session, no date) on the cards the filters leave */
export function undatedHours(r: Report | undefined, f: Filters) {
  if (f.person !== undefined || (f.category !== undefined && f.category !== CARDS)) return 0;
  return (r?.cards ?? [])
    .filter((c) => (f.board === undefined || c.boardId === f.board) && (f.card === undefined || `${c.boardId}/${c.id}` === f.card))
    .filter((c) => f.label === undefined || (f.label === "" ? !c.labels.length : c.labels.includes(f.label)))
    .filter((c) => f.sprint === undefined || (c.sprint ?? "") === f.sprint)
    .reduce((s, c) => s + c.undatedHours, 0);
}

/** Spent, cards, their estimate, and hours without a date */
export function Totals(p: { list: Piece[]; report: Report | undefined; filters: Filters; period: Period | null }) {
  const cards = createMemo(() => cardsIn(p.list));
  const estimate = () => cards().reduce((s, c) => s + (c.expectedHours ?? 0), 0);
  const undated = () => undatedHours(p.report, p.filters);
  return (
    <div class="sum-tiles time-tiles">
      <div class="sum-tile panel">
        <span class="sum-tile-label">Spent</span>
        <strong>{hrs(totalMs(p.list))}</strong>
        <span class="sum-tile-note">{p.period ? `${dayName(dayKey(p.period.from))} – ${dayName(dayKey(p.period.to - 1))}` : "All time"}</span>
      </div>
      <div class="sum-tile panel">
        <span class="sum-tile-label">Cards</span>
        <strong>{cards().length}</strong>
        <span class="sum-tile-note">with time in this period</span>
      </div>
      <div class="sum-tile panel">
        <span class="sum-tile-label">Estimated</span>
        <strong>{estimate() ? formatHours(estimate()) : "–"}</strong>
        <span class="sum-tile-note">for those cards, in all</span>
      </div>
      <Show when={undated() > 0}>
        <div class="sum-tile panel" title="Hours typed in under Completed on a card, without a timer or a logged session: they have no date, so no period has them">
          <span class="sum-tile-label">Not dated</span>
          <strong>{formatHours(undated())}</strong>
          <span class="sum-tile-note">typed in on cards, any time</span>
        </div>
      </Show>
    </div>
  );
}

export function Empty(p: { loading: boolean }) {
  return (
    <div class="time-empty panel">
      <Show when={!p.loading} fallback={<p>Loading…</p>}>
        <strong>No time in this period</strong>
        <p>
          Time is logged on the cards of kanban boards (start the timer on a card, or add time under its Time log), and with Log time for work
          that is not a card, such as research or a meeting.
        </p>
      </Show>
    </div>
  );
}

export function FilterSelect(p: { label: string; value: string | undefined; options: [string, string][]; onChange: (v: string | undefined) => void }) {
  return (
    <select
      class="filter-select"
      classList={{ on: p.value !== undefined }}
      aria-label={p.label}
      onChange={(e) => p.onChange(e.currentTarget.value === "\u0000" ? undefined : e.currentTarget.value)}
    >
      <option value={"\u0000"} selected={p.value === undefined}>
        Any {p.label.toLowerCase()}
      </option>
      <For each={p.options}>
        {([v, name]) => (
          <option value={v} selected={v === p.value}>
            {name}
          </option>
        )}
      </For>
    </select>
  );
}

// ---------- the chart: time per day, a bar per day with a part per person or board ----------

export function TimeChart(p: { list: Piece[]; period: Period; series: "person" | "board" }) {
  let area!: HTMLDivElement;
  const [width, setWidth] = createSignal(640);
  onMount(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(area);
    onCleanup(() => ro.disconnect());
  });
  const [osDark, setOsDark] = createSignal(window.matchMedia("(prefers-color-scheme: dark)").matches);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onMq = () => setOsDark(mq.matches);
  mq.addEventListener("change", onMq);
  onCleanup(() => mq.removeEventListener("change", onMq));

  const drawing = createMemo(() => {
    osDark();
    // Long periods: a bar per week, so the bars stay readable
    const days = Math.round((p.period.to - p.period.from) / 86_400_000);
    const bucket = days > 62 ? "week" : "day";
    const d = chartData(p.list, p.period, p.series, bucket);
    const label = (b: { key: string; from: number }) =>
      bucket === "week" ? `Week of ${dayName(b.key)}` : days > 14 ? String(new Date(b.from).getDate()) : dayName(b.key);
    return renderChart(
      {
        chart: "stacked",
        title: "",
        yLabel: "Hours",
        series: d.series.map((s) => ({ id: s.key, name: s.name })),
        rows: d.buckets.map((b, i) => ({ id: b.key, label: label(b), values: d.series.map((s) => (s.ms[i] ? Math.round((s.ms[i] / HOUR) * 100) / 100 : null)) })),
      },
      width(),
      240,
      isDark() ? DARK : LIGHT,
    );
  });

  const [hover, setHover] = createSignal<{ hit: Hit; x: number; y: number } | null>(null);
  const onMove = (e: PointerEvent) => {
    const r = area.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const hit = drawing().hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    setHover(hit ? { hit, x, y } : null);
  };

  return (
    <section class="sum-panel time-chart">
      <div class="time-chart-area" ref={area} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {/* render.ts escapes the labels */}
        <div class="chart-svg" innerHTML={drawing().svg} />
        <Show when={hover()}>
          {(h) => (
            <div class="chart-tooltip panel" style={{ left: `${Math.min(h().x + 14, width() - 200)}px`, top: `${Math.max(8, h().y - 12)}px` }}>
              <div class="tip-title">{h().hit.title}</div>
              <For each={h().hit.rows}>
                {(r) => (
                  <div class="tip-row">
                    <span class="tip-key" style={{ background: r.color }} />
                    <strong>{formatHours(Number(r.value.replace(/[^\d.]/g, "")) || 0)}</strong>
                    <span>{r.name}</span>
                  </div>
                )}
              </For>
            </div>
          )}
        </Show>
      </div>
    </section>
  );
}

// ---------- Summary ----------

export function Summary(p: { list: Piece[]; by: GroupBy; sub?: GroupBy; total: number; onDrill?: (g: Group, by: GroupBy) => void }) {
  const groups = createMemo(() => summarize(p.list, p.by, p.sub));
  const [open, setOpen] = createSignal<Set<string>>(new Set());
  const toggle = (k: string) => setOpen((s) => (s.has(k) ? new Set([...s].filter((x) => x !== k)) : new Set([...s, k])));
  const name = (g: Group, by: GroupBy) => (by === "day" ? dayName(g.key) : g.name);
  return (
    <section class="sum-panel">
      <div class="sum-table-wrap">
        <table class="sum-table time-table">
          <thead>
            <tr>
              <th>{GROUP_NAMES[p.by]}</th>
              <th class="num">Time</th>
              <th class="num">Share</th>
              <th class="num">Cards</th>
              <Show when={p.by === "card"}>
                <th>Estimate</th>
              </Show>
            </tr>
          </thead>
          <tbody>
            <For each={groups()}>
              {(g) => (
                <>
                  <tr class="time-group-row">
                    <td>
                      <div class="time-cell">
                      <Show when={g.children?.length}>
                        <button class="twisty" classList={{ open: open().has(g.key) }} aria-label={open().has(g.key) ? "Collapse" : "Expand"} aria-expanded={open().has(g.key)} onClick={() => toggle(g.key)}>
                          <IconChevronRight />
                        </button>
                      </Show>
                      <Show when={p.by === "person"}>
                        <Avatar name={g.name} size={20} />
                      </Show>
                      <Show when={p.onDrill} fallback={<strong class="time-group-name">{name(g, p.by)}</strong>}>
                        <button class="link-btn time-drill" title="Its sessions, one by one" onClick={() => p.onDrill!(g, p.by)}>
                          {name(g, p.by)}
                        </button>
                      </Show>
                      </div>
                    </td>
                    <td class="num">
                      <strong>{hrs(g.ms)}</strong>
                    </td>
                    <td class="num time-share">
                      <span class="time-share-bar" style={{ width: `${pct(g.ms, p.total)}%` }} />
                      {pct(g.ms, p.total)}%
                    </td>
                    <td class="num">{g.cards}</td>
                    <Show when={p.by === "card"}>
                      <td>
                        <Show when={g.card?.expectedHours} fallback={<span class="muted">–</span>}>
                          {(est) => (
                            <div class="sum-meter" classList={{ over: (g.card?.spentHours ?? 0) > est() }}>
                              <div class="sum-meter-track" role="img" aria-label={`${formatHours(g.card!.spentHours)} of ${formatHours(est())} estimated`}>
                                <div style={{ width: `${Math.min(100, pct(g.card!.spentHours, est()))}%` }} />
                              </div>
                              <span>
                                {formatHours(g.card!.spentHours)} of {formatHours(est())} in all
                              </span>
                            </div>
                          )}
                        </Show>
                      </td>
                    </Show>
                  </tr>
                  <Show when={open().has(g.key)}>
                    <For each={g.children}>
                      {(c) => (
                        <tr class="time-sub-row">
                          <td>{name(c, p.sub!)}</td>
                          <td class="num">{hrs(c.ms)}</td>
                          <td class="num">{pct(c.ms, g.ms)}%</td>
                          <td class="num">{c.cards}</td>
                          <Show when={p.by === "card"}>
                            <td />
                          </Show>
                        </tr>
                      )}
                    </For>
                  </Show>
                </>
              )}
            </For>
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td class="num">
                <strong>{hrs(p.total)}</strong>
              </td>
              <td />
              <td />
              <Show when={p.by === "card"}>
                <td />
              </Show>
            </tr>
          </tfoot>
        </table>
      </div>
      <Show when={p.by === "label"}>
        <p class="sum-note">A card with more than one label counts for each, so the labels add up to more than the total.</p>
      </Show>
    </section>
  );
}

// ---------- Weekly ----------

export function Weekly(p: { list: Piece[]; projectId: string; monday: number; onWeek?: (monday: number) => void }) {
  const [rows, setRows] = createSignal<"person" | "card">("person");
  const [everyone, setEveryone] = createSignal(false);
  const [members] = createResource(
    () => (everyone() ? p.projectId : null),
    (id) => get<Member[]>(`/projects/${id}/members`).catch(() => [] as Member[]),
  );
  const grid = createMemo(() => {
    const w = week(p.list, p.monday, rows());
    // People without time this week, when asked for
    if (rows() === "person" && everyone()) {
      for (const m of members() ?? []) {
        if (!w.rows.some((r) => r.key === m.user.id)) w.rows.push({ key: m.user.id, name: m.user.name, days: [0, 0, 0, 0, 0, 0, 0], total: 0 });
      }
    }
    return w;
  });
  const today = dayKey(startOfDay(Date.now()));
  return (
    <section class="sum-panel">
      <div class="time-bar time-week-bar">
        <Show when={p.onWeek}>
          <button class="icon-btn" title="The week before" onClick={() => p.onWeek!(addDays(p.monday, -7))}>
            ‹
          </button>
        </Show>
        <strong>
          {dayName(dayKey(p.monday))} – {dayName(dayKey(addDays(p.monday, 6)))}
        </strong>
        <Show when={p.onWeek}>
          <button class="icon-btn" title="The week after" onClick={() => p.onWeek!(addDays(p.monday, 7))}>
            ›
          </button>
        </Show>
        <span class="spacer" />
        <div class="segmented" role="group" aria-label="Rows">
          <button classList={{ on: rows() === "person" }} onClick={() => setRows("person")}>
            People
          </button>
          <button classList={{ on: rows() === "card" }} onClick={() => setRows("card")}>
            Cards
          </button>
        </div>
        <Show when={rows() === "person"}>
          <label class="time-check">
            <input type="checkbox" checked={everyone()} onChange={(e) => setEveryone(e.currentTarget.checked)} />
            Show people without time
          </label>
        </Show>
      </div>
      <div class="sum-table-wrap">
        <table class="sum-table time-table time-week">
          <thead>
            <tr>
              <th>{rows() === "person" ? "Person" : "Card"}</th>
              <For each={grid().days}>{(d) => <th class="num" classList={{ today: dayKey(d) === today }}>{dayName(dayKey(d))}</th>}</For>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            <For each={grid().rows}>
              {(r) => (
                <tr>
                  <td title={r.name}>
                    <div class="time-cell time-week-name">
                      <Show when={rows() === "person"}>
                        <Avatar name={r.name} size={20} />
                      </Show>
                      <span>{r.name}</span>
                    </div>
                  </td>
                  <For each={r.days}>{(ms) => <td class="num" classList={{ muted: !ms }}>{ms ? hrs(ms) : "–"}</td>}</For>
                  <td class="num">
                    <strong>{r.total ? hrs(r.total) : "–"}</strong>
                  </td>
                </tr>
              )}
            </For>
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <For each={grid().totals}>{(ms) => <td class="num">{ms ? hrs(ms) : "–"}</td>}</For>
              <td class="num">
                <strong>{hrs(grid().total)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// ---------- Detailed ----------

export function Detailed(p: { list: Piece[]; onOpen: (x: Piece) => void; canChange?: (e: TimeEntryRow) => boolean; onChange?: (e: TimeEntryRow) => void }) {
  // Newest first, as a log
  const rows = createMemo(() => [...p.list].reverse());
  return (
    <section class="sum-panel">
      <div class="sum-table-wrap">
        <table class="sum-table time-table time-detailed">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th class="num">Duration</th>
              <th>Person</th>
              <th>Card or activity</th>
              <th>Board</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {(x) => (
                <tr>
                  <td>{dayName(dayKey(x.start))}</td>
                  <td class="time-clock">
                    {clock(x.start)} – <Show when={!x.running} fallback={<span class="time-running">running</span>}>{clock(x.end)}</Show>
                  </td>
                  <td class="num">
                    <strong>{hrs(x.ms)}</strong>
                  </td>
                  <td>
                    <div class="time-cell">
                      <Avatar name={personName(x.entry)} size={20} />
                      {personName(x.entry)}
                    </div>
                  </td>
                  <td class="time-card-cell">
                    <Show
                      when={x.card}
                      fallback={
                        <Show when={p.canChange?.(x.entry) && p.onChange} fallback={<FreeName x={x} />}>
                          <button class="link-btn" title="Change or delete this time" onClick={() => p.onChange!(x.entry)}>
                            <FreeName x={x} />
                          </button>
                        </Show>
                      }
                    >
                      {(card) => (
                        <button class="link-btn" title="Open the card" onClick={() => p.onOpen(x)}>
                          <Show when={card().ticket}>
                            <span class="ticket-key">{card().ticket}</span>
                          </Show>
                          {card().title}
                        </button>
                      )}
                    </Show>
                  </td>
                  <td>{x.board?.name ?? ""}</td>
                  <td class="time-note" title={x.entry.note || undefined}>
                    {x.entry.note}
                  </td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Time not on a card in a list: its category as a chip, and what was done */
export function FreeName(p: { x: Piece }) {
  const category = () => categoryOf(p.x)[1];
  return (
    <span class="time-free">
      <span class="time-category">{category()}</span>
      <Show when={p.x.entry.activity?.trim()}>{activityName(p.x.entry)}</Show>
    </span>
  );
}
