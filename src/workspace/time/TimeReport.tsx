// The time report of a project (/p/<id>/time): the time spent on the cards of its
// kanban boards in a period, and on work that is not a card (research, meetings:
// LogTime.tsx), from the server (server/src/routes/time.rs). Three views, after
// the reports time trackers have: Summary (per person, category, board, card,
// label, sprint or day, with subgroups), Weekly (a week as a grid) and Detailed
// (each session). Filters, a chart per day, and the view as CSV. The sums are
// in sums.ts.

import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show } from "solid-js";
import { get, inTauri } from "../../core/server";
import { me } from "../../core/auth";
import type { ReportBlock, ReportPeriod, TimeEntryRow, TimeReport as Report } from "../../core/types";
import { createDocument, openProject, projectById } from "../workspace";
import { roleCanEdit, roleCanManage } from "../../core/roles";
import { timeRev } from "./freeTime";
import { LogTimeDialog } from "./LogTime";
import { Detailed, Empty, FilterSelect, filterOptions, GROUPS, openCardOf, Summary, TimeChart, Totals, Weekly } from "./views";
import {
  addDays,
  dayKey,
  detailedCsv,
  GROUP_NAMES,
  NOT_ON_A_CARD,
  periodName,
  pieces,
  presetPeriod,
  startOfWeek,
  summarize,
  summaryCsv,
  totalMs,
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

/** `YYYY-MM-DD` for a date field, and back to midnight (local) */
const fromField = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};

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
  // What the filters can be set to: everything in the report
  const options = createMemo(() => filterOptions(data(), filters().card));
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
  const openCard = (x: Piece) => openCardOf(p.projectId, x);

  /** A report board with what is shown here: the period, the filters, totals, the chart and this view */
  const saveAsReport = () => {
    const f = filters();
    const period: ReportPeriod = preset() === "custom" ? { kind: "range", ...custom() } : { kind: "preset", preset: preset() as Preset };
    const view = tab();
    const block = (extra: Partial<Extract<ReportBlock, { type: "time" }>>): ReportBlock => ({
      type: "time",
      id: crypto.randomUUID(),
      title: "",
      view: "summary",
      groupBy: by(),
      subBy: sub() || null,
      filters: { ...f },
      ...extra,
    });
    const blocks: ReportBlock[] = [
      block({ view: "totals" }),
      block({ view: "chart", groupBy: by() === "board" ? "board" : "person" }),
      view === "summary" ? block({}) : view === "weekly" ? block({ view: "weekly", groupBy: "person" }) : block({ view: "detailed" }),
    ];
    void createDocument(p.projectId, null, "report", { name: `Time report`, content: { kind: "report", data: { period, blocks } } });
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
          <button class="text-btn" title="A report board with this period, these filters and this view: kept, and blocks to add" onClick={saveAsReport}>
            Save as report
          </button>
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
        <FilterSelect label="Label" value={filters().label} options={options().labels} onChange={(v) => setFilter("label", v)} />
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
        <Totals list={list()} report={data()} filters={filters()} period={period()} />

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
