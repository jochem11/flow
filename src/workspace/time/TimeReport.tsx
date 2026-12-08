// The time report of a project (/p/<id>/time): the time spent on the cards of its
// kanban boards in a period, and on work that is not a card (research, meetings:
// LogTime.tsx), from the server (server/src/routes/time.rs). Three views, after
// the reports time trackers have: Summary (per person, category, board, card,
// label, sprint or day, with subgroups), Weekly (a week as a grid) and Detailed
// (each session). Filters, a chart per day, and the view as CSV. The sums are
// in sums.ts.

import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { get, inTauri } from "../../core/server";
import { me } from "../../core/auth";
import { theme } from "../../core/theme";
import type { Member, TimeReport as Report } from "../../core/types";
import { formatHours, setOpenCardId } from "../../boards/kanban/kanban";
import { DARK, LIGHT, renderChart, type Hit } from "../../boards/chart/render";
import { Avatar } from "../../account/AccountMenu";
import { IconChevronRight } from "../../ui/icons";
import { openDocument, openProject, projectById } from "../workspace";
import { roleCanEdit, roleCanManage } from "../../core/roles";
import { timeRev } from "./freeTime";
import { LogTimeDialog } from "./LogTime";
import type { TimeEntryRow } from "../../core/types";
import {
  activityName,
  addDays,
  CARDS,
  categoryOf,
  categoryOfEntry,
  NOT_ON_A_CARD,
  cardName,
  chartData,
  dayKey,
  detailedCsv,
  GROUP_NAMES,
  HOUR,
  periodName,
  personKey,
  personName,
  pieces,
  presetPeriod,
  startOfDay,
  startOfWeek,
  summarize,
  summaryCsv,
  totalMs,
  week,
  type Filters,
  type Group,
  type GroupBy,
  type Period,
  type Piece,
  type Preset,
} from "./sums";

type Tab = "summary" | "weekly" | "detailed";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "thisWeek", label: "This week" },
  { id: "lastWeek", label: "Last week" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
];
const GROUPS: GroupBy[] = ["person", "category", "board", "card", "label", "sprint", "day"];

/** Hours as the boards write them: "2h 15m" */
const hrs = (ms: number) => formatHours(ms / HOUR);
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const dayName = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
};
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** `YYYY-MM-DD` for a date field, and back to midnight (local) */
const fromField = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};
const isDark = () => theme() === "dark" || (theme() === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

// ---------- what the report shows, in the address (a link opens the same report) ----------

interface State {
  preset: Preset | "custom";
  custom: Period;
  tab: Tab;
  by: GroupBy;
  sub: GroupBy | "";
  filters: Filters;
}

const FILTER_KEYS = ["person", "category", "board", "card", "label", "sprint"] as const;

function readState(): State {
  const q = new URLSearchParams(inTauri ? "" : location.search);
  const now = Date.now();
  const preset = (q.get("period") ?? "thisWeek") as State["preset"];
  const from = Number(q.get("from"));
  const to = Number(q.get("to"));
  const filters: Filters = {};
  for (const k of FILTER_KEYS) if (q.has(k)) filters[k] = q.get(k)!;
  return {
    preset: preset === "custom" && from && to > from ? "custom" : PRESETS.some((p) => p.id === preset) ? preset : "thisWeek",
    custom: from && to > from ? { from, to } : presetPeriod("thisWeek", now),
    tab: (["summary", "weekly", "detailed"].includes(q.get("tab") ?? "") ? q.get("tab") : "summary") as Tab,
    by: (GROUPS.includes(q.get("by") as GroupBy) ? q.get("by") : "person") as GroupBy,
    sub: (GROUPS.includes(q.get("sub") as GroupBy) ? q.get("sub") : q.has("sub") ? "" : "board") as GroupBy | "",
    filters,
  };
}

function writeState(s: State) {
  if (inTauri || !location.pathname.endsWith("/time")) return;
  const q = new URLSearchParams();
  q.set("period", s.preset);
  if (s.preset === "custom") {
    q.set("from", String(s.custom.from));
    q.set("to", String(s.custom.to));
  }
  q.set("tab", s.tab);
  q.set("by", s.by);
  q.set("sub", s.sub);
  for (const k of FILTER_KEYS) if (s.filters[k] !== undefined) q.set(k, s.filters[k]!);
  history.replaceState(null, "", `${location.pathname}?${q}`);
}

// ---------- the report ----------

export function TimeReport(p: { projectId: string }) {
  const project = () => projectById(p.projectId);
  const start = readState();
  const [preset, setPreset] = createSignal(start.preset);
  const [custom, setCustom] = createSignal(start.custom);
  const [tab, setTab] = createSignal<Tab>(start.tab);
  const [by, setBy] = createSignal<GroupBy>(start.by);
  const [sub, setSub] = createSignal<GroupBy | "">(start.sub);
  const [filters, setFilters] = createSignal<Filters>(start.filters);
  createEffect(() => writeState({ preset: preset(), custom: custom(), tab: tab(), by: by(), sub: sub(), filters: filters() }));

  // Running timers count until now: the report moves along every half minute
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 30_000);
  onCleanup(() => clearInterval(tick));

  const period = createMemo((): Period => (preset() === "custom" ? custom() : presetPeriod(preset() as Preset, now())));
  // Loaded again when time is logged, changed or a timer stops (timeRev)
  // The source is text, so it only changes when the period (or the time) does,
  // not each time "now" moves on
  const [data, { refetch }] = createResource(
    () => `/projects/${p.projectId}/time?from=${period().from}&to=${period().to}#${timeRev()}`,
    (path) => get<Report>(path.split("#")[0]),
  );
  const canLog = () => roleCanEdit(project()?.role);
  /** Logging time (no entry), or changing a session not on a card */
  const [logging, setLogging] = createSignal<{ entry?: TimeEntryRow } | null>(null);
  const canChange = (e: TimeEntryRow) => canLog() && (e.userId === me()?.user.id || roleCanManage(project()?.role));
  // Back in the window: what others logged meanwhile
  const onFocus = () => void refetch();
  window.addEventListener("focus", onFocus);
  onCleanup(() => window.removeEventListener("focus", onFocus));

  // Fresh data: "now" too, so a timer that just started is in it
  createEffect(on(data, () => setNow(Date.now()), { defer: true }));
  const list = createMemo((): Piece[] => (data() ? pieces(data()!, period(), filters(), now()) : []));
  const total = () => totalMs(list());
  const cards = createMemo(() => {
    const seen = new Map<string, NonNullable<Piece["card"]>>();
    for (const x of list()) if (x.card && x.board) seen.set(x.board.id + "/" + x.card.id, x.card);
    return [...seen.values()];
  });
  const estimate = () => cards().reduce((s, c) => s + (c.expectedHours ?? 0), 0);
  /** Hours typed in under "Completed" (no session, no date) on the cards the filters leave */
  const undated = createMemo(() => {
    const f = filters();
    if (f.person !== undefined || (f.category !== undefined && f.category !== CARDS)) return 0;
    return (data()?.cards ?? [])
      .filter((c) => (f.board === undefined || c.boardId === f.board) && (f.card === undefined || `${c.boardId}/${c.id}` === f.card))
      .filter((c) => f.label === undefined || (f.label === "" ? !c.labels.length : c.labels.includes(f.label)))
      .filter((c) => f.sprint === undefined || (c.sprint ?? "") === f.sprint)
      .reduce((s, c) => s + c.undatedHours, 0);
  });

  // What the filters can be set to: everything in the report
  const options = createMemo(() => {
    const r = data();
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
    return {
      people: [...people].sort(byName),
      categories: [...categories].sort((a, b) => (a[0] === CARDS ? -1 : b[0] === CARDS ? 1 : byName(a, b))),
      boards: [...(r?.boards ?? []).map((b) => [b.id, b.name] as [string, string]).sort(byName), ...(noBoard ? [["", "No board"] as [string, string]] : [])],
      labels: [...labels].sort().map((l) => [l, l] as [string, string]),
      sprints: [...[...sprints].map((s) => [s, s || "Backlog"] as [string, string]).sort(byName), ...(free ? [[NOT_ON_A_CARD, "Not on a card"] as [string, string]] : [])],
      card: (() => {
        const k = filters().card;
        const c = k && r?.cards.find((x) => `${x.boardId}/${x.id}` === k);
        return c ? cardName(c) : null;
      })(),
    };
  });
  const setFilter = (k: keyof Filters, v: string | undefined) => setFilters((f) => ({ ...f, [k]: v }));
  const mine = () => {
    const id = me()?.user.id;
    return !!id && filters().person === id;
  };

  const choosePreset = (id: Preset) => setPreset(id);
  const chooseCustom = (from: number, to: number) => {
    if (to <= from) return;
    setCustom({ from, to });
    setPreset("custom");
  };
  /** Opens the Detailed view for a group of the Summary */
  const drill = (g: Group, groupBy: GroupBy) => {
    if (groupBy === "day") {
      const from = fromField(g.key);
      chooseCustom(from, addDays(from, 1));
    } else if (groupBy === "card") {
      // Time not on a card has no card to filter on: its category does
      if (g.key.startsWith(NOT_ON_A_CARD + "/")) setFilter("category", g.key.slice(NOT_ON_A_CARD.length + 1).split("/")[0]);
      else setFilter("card", g.key);
    } else setFilter(groupBy, g.key);
    setTab("detailed");
  };
  const openCard = async (x: Piece) => {
    if (!x.card || !x.board) return;
    await openDocument(p.projectId, x.board.id);
    setOpenCardId(x.card.id);
  };

  // ---------- the CSV of what is shown ----------
  const download = () => {
    const csv = tab() === "summary" ? summaryCsv(summarize(list(), by(), sub() || undefined), by(), sub() || undefined) : detailedCsv(list());
    const name = `${project()?.name ?? "Project"} time ${periodName(period())}.csv`.replace(/[\\/:*?"<>|]/g, "-");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div class="time-view">
      <div class="time-head">
        <button class="crumb" onClick={() => void openProject(p.projectId)}>
          {project()?.name ?? "Project"}
        </button>
        <span class="crumb-sep">/</span>
        <h1>Time</h1>
        <span class="spacer" />
        <button class="text-btn" title="The sessions (or the Summary's groups) as a file for Excel or a spreadsheet" onClick={download} disabled={!list().length}>
          Download CSV
        </button>
        <Show when={canLog()}>
          <button class="text-btn primary" title="Time for work that is not a card: research, a meeting, a review" onClick={() => setLogging({})}>
            Log time
          </button>
        </Show>
      </div>
      <Show when={logging()}>
        {(l) => <LogTimeDialog projectId={p.projectId} categories={data()?.categories ?? []} entry={l().entry} onClose={() => setLogging(null)} />}
      </Show>

      {/* ---------- the period ---------- */}
      <div class="time-bar">
        <div class="segmented" role="group" aria-label="Period">
          <For each={PRESETS}>
            {(x) => (
              <button classList={{ on: preset() === x.id }} onClick={() => choosePreset(x.id)}>
                {x.label}
              </button>
            )}
          </For>
        </div>
        <label class="time-dates">
          <input
            type="date"
            aria-label="From"
            value={dayKey(period().from)}
            onChange={(e) => e.currentTarget.value && chooseCustom(fromField(e.currentTarget.value), Math.max(period().to, addDays(fromField(e.currentTarget.value), 1)))}
          />
          <span>to</span>
          <input
            type="date"
            aria-label="To"
            value={dayKey(period().to - 1)}
            onChange={(e) => e.currentTarget.value && chooseCustom(Math.min(period().from, fromField(e.currentTarget.value)), addDays(fromField(e.currentTarget.value), 1))}
          />
        </label>
      </div>

      {/* ---------- filters ---------- */}
      <div class="time-bar">
        <FilterSelect label="Person" value={filters().person} options={options().people} onChange={(v) => setFilter("person", v)} />
        <FilterSelect label="Category" value={filters().category} options={options().categories} onChange={(v) => setFilter("category", v)} />
        <FilterSelect label="Board" value={filters().board} options={options().boards} onChange={(v) => setFilter("board", v)} />
        <FilterSelect label="Label" value={filters().label} options={[["", "No label"], ...options().labels]} onChange={(v) => setFilter("label", v)} />
        <FilterSelect label="Sprint" value={filters().sprint} options={options().sprints} onChange={(v) => setFilter("sprint", v)} />
        <Show when={me()}>
          <button class="filter-chip" classList={{ on: mine() }} onClick={() => setFilter("person", mine() ? undefined : me()!.user.id)}>
            Only mine
          </button>
        </Show>
        <Show when={options().card}>
          {(name) => (
            <button class="filter-chip on" title="Show all cards again" onClick={() => setFilter("card", undefined)}>
              {name()} ×
            </button>
          )}
        </Show>
        <Show when={FILTER_KEYS.some((k) => filters()[k] !== undefined)}>
          <button class="link-btn" onClick={() => setFilters({})}>
            Clear filters
          </button>
        </Show>
      </div>

      <Show when={!data.error} fallback={<p class="import-note">The time could not be loaded. {String(data.error?.message ?? "")}</p>}>
        {/* ---------- totals ---------- */}
        <div class="sum-tiles time-tiles">
          <div class="sum-tile panel">
            <span class="sum-tile-label">Spent</span>
            <strong>{hrs(total())}</strong>
            <span class="sum-tile-note">
              {dayName(dayKey(period().from))} – {dayName(dayKey(period().to - 1))}
            </span>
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

        <Show when={list().length} fallback={<Empty loading={data.loading} />}>
          <TimeChart list={list()} period={period()} series={by() === "board" ? "board" : "person"} />

          {/* ---------- the three views ---------- */}
          <div class="time-bar">
            <div class="segmented" role="tablist" aria-label="View">
              <button role="tab" aria-selected={tab() === "summary"} classList={{ on: tab() === "summary" }} onClick={() => setTab("summary")}>
                Summary
              </button>
              <button role="tab" aria-selected={tab() === "weekly"} classList={{ on: tab() === "weekly" }} onClick={() => setTab("weekly")}>
                Weekly
              </button>
              <button role="tab" aria-selected={tab() === "detailed"} classList={{ on: tab() === "detailed" }} onClick={() => setTab("detailed")}>
                Detailed
              </button>
            </div>
            <Show when={tab() === "summary"}>
              <label class="time-group">
                Group by
                <select aria-label="Group by" onChange={(e) => setBy(e.currentTarget.value as GroupBy)}>
                  <For each={GROUPS}>{(g) => <option value={g} selected={g === by()}>{GROUP_NAMES[g]}</option>}</For>
                </select>
                then
                <select aria-label="Then by" onChange={(e) => setSub(e.currentTarget.value as GroupBy | "")}>
                  <option value="" selected={!sub() || sub() === by()}>Nothing</option>
                  <For each={GROUPS.filter((g) => g !== by())}>{(g) => <option value={g} selected={g === sub()}>{GROUP_NAMES[g]}</option>}</For>
                </select>
              </label>
            </Show>
          </div>

          <Show when={tab() === "summary"}>
            <Summary list={list()} by={by()} sub={sub() || undefined} total={total()} onDrill={drill} />
          </Show>
          <Show when={tab() === "weekly"}>
            <Weekly
              list={list()}
              projectId={p.projectId}
              monday={startOfWeek(period().from)}
              onWeek={(monday) => chooseCustom(monday, addDays(monday, 7))}
            />
          </Show>
          <Show when={tab() === "detailed"}>
            <Detailed list={list()} onOpen={openCard} canChange={canChange} onChange={(entry) => setLogging({ entry })} />
          </Show>
        </Show>
      </Show>
    </div>
  );
}

function Empty(p: { loading: boolean }) {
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

function FilterSelect(p: { label: string; value: string | undefined; options: [string, string][]; onChange: (v: string | undefined) => void }) {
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

function TimeChart(p: { list: Piece[]; period: Period; series: "person" | "board" }) {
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

function Summary(p: { list: Piece[]; by: GroupBy; sub?: GroupBy; total: number; onDrill: (g: Group, by: GroupBy) => void }) {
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
                      <button class="link-btn time-drill" title="Its sessions, one by one" onClick={() => p.onDrill(g, p.by)}>
                        {name(g, p.by)}
                      </button>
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

function Weekly(p: { list: Piece[]; projectId: string; monday: number; onWeek: (monday: number) => void }) {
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
        <button class="icon-btn" title="The week before" onClick={() => p.onWeek(addDays(p.monday, -7))}>
          ‹
        </button>
        <strong>
          {dayName(dayKey(p.monday))} – {dayName(dayKey(addDays(p.monday, 6)))}
        </strong>
        <button class="icon-btn" title="The week after" onClick={() => p.onWeek(addDays(p.monday, 7))}>
          ›
        </button>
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

function Detailed(p: { list: Piece[]; onOpen: (x: Piece) => void; canChange: (e: TimeEntryRow) => boolean; onChange: (e: TimeEntryRow) => void }) {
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
                        <Show when={p.canChange(x.entry)} fallback={<FreeName x={x} />}>
                          <button class="link-btn" title="Change or delete this time" onClick={() => p.onChange(x.entry)}>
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
function FreeName(p: { x: Piece }) {
  const category = () => categoryOf(p.x)[1];
  return (
    <span class="time-free">
      <span class="time-category">{category()}</span>
      <Show when={p.x.entry.activity?.trim()}>{activityName(p.x.entry)}</Show>
    </span>
  );
}
