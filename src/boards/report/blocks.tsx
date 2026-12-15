// The kinds of blocks a report can have, in one place: what each is called, a new
// one, how it is shown, and (when it has them) its settings. The editor
// (ReportEditor.tsx) knows no kind of block itself: a new kind is an entry here,
// and a variant of ReportBlock in crates/flow-core/src/models/report.rs.

import { createMemo, createSignal, For, Match, Show, Switch, type JSX } from "solid-js";
import type { ReportBlock, ReportPeriod, TimeFilters, TimeGroup, TimeView } from "../../core/types";
import { formatHours } from "../kanban/kanban";
import { MarkdownView, onMarkdownKeyDown } from "../../ui/markdown/Markdown";
import { IconChart, IconClock, IconKanban, IconSummary, IconText } from "../../ui/icons";
import { GROUP_NAMES, HOUR, pieces, startOfWeek, summarize, totalMs, type Filters } from "../../workspace/time/sums";
import { Detailed, FilterSelect, filterOptions, GROUPS, hrs, openCardOf, pct, Summary, TimeChart, Totals, Weekly } from "../../workspace/time/views";
import { PeriodPicker, periodRange, PRESETS } from "./period";
import { report, uid, updateBlock } from "./store";
import { effectivePeriod, useNow, useTimeData } from "./timeData";
import { budgetState } from "./budget";
import { BurnBlockSettings, BurnBlockView, burnTitle } from "./burnBlock";
import { CardsBlockSettings, CardsBlockView, cardsTitle } from "./cardsBlock";
import { FlowBlockSettings, FlowBlockView, flowTitle, VelocityBlockSettings, VelocityBlockView, velocityTitle } from "./insightBlocks";

export type BlockType = ReportBlock["type"];
export type BlockOf<T extends BlockType> = Extract<ReportBlock, { type: T }>;

/** What a block's view and settings get */
export interface BlockProps<T extends BlockType> {
  block: BlockOf<T>;
  /** The report's project */
  projectId: string;
  /** May change the report */
  edit: boolean;
}

export interface BlockKind<T extends BlockType> {
  label: string;
  /** One line in the "Add block" menu */
  description: string;
  icon: () => JSX.Element;
  /** A new block of this kind */
  make: () => BlockOf<T>;
  /** Its title in the block's head; none: it has no head (text) */
  title?: (b: BlockOf<T>) => string;
  View: (p: BlockProps<T>) => JSX.Element;
  /** Its settings, in a panel under its head */
  Settings?: (p: BlockProps<T>) => JSX.Element;
}

// ---------- text ----------

function TextView(p: BlockProps<"text">) {
  const [editing, setEditing] = createSignal(false);
  const text = () => p.block.markdown ?? "";
  const empty = () => !text().trim();
  return (
    <Show
      when={p.edit && (editing() || empty())}
      fallback={
        <div class="report-text" classList={{ editable: p.edit }} title={p.edit ? "Click to edit" : undefined} onClick={(e) => p.edit && !(e.target as HTMLElement).closest("a") && setEditing(true)}>
          <MarkdownView text={text()} />
        </div>
      }
    >
      <textarea
        class="report-text-input"
        value={text()}
        placeholder="Write a heading (# ...), what the report is for, notes… (markdown)"
        ref={(el) => editing() && queueMicrotask(() => el.focus())}
        onKeyDown={onMarkdownKeyDown}
        onFocus={() => setEditing(true)}
        onBlur={(e) => {
          if (e.currentTarget.value !== text()) updateBlock(p.block.id, { markdown: e.currentTarget.value });
          setEditing(false);
        }}
      />
    </Show>
  );
}

// ---------- time: what both time and budget blocks read ----------

/** The time a block counts: its period (or the report's), read and cut to it, filtered */
function useBlockTime(p: { projectId: string; period: () => ReportPeriod; filters: () => TimeFilters }) {
  const now = useNow();
  const range = createMemo(() => periodRange(p.period(), now()));
  const data = useTimeData(() => p.projectId, range);
  const period = () => effectivePeriod(range(), data(), now());
  const filters = () => p.filters() as Filters;
  const list = createMemo(() => (data() ? pieces(data()!, period(), filters(), now()) : []));
  return { range, data, period, filters, list };
}

/** Where the time could not be read: the reason */
function TimeState(p: { data: { loading: boolean; error?: unknown }; empty: boolean; children: JSX.Element }) {
  return (
    <Switch fallback={p.children}>
      <Match when={p.data.error}>
        <p class="import-note">The time spent could not be read here (it is kept by the server, for members of the project).</p>
      </Match>
      <Match when={p.data.loading && p.empty}>
        <p class="import-note">Loading…</p>
      </Match>
      <Match when={p.empty}>
        <p class="import-note">No time in this period, with these filters.</p>
      </Match>
    </Switch>
  );
}

/** The filters of a time or budget block, with the choices the project's time has */
function FilterFields(p: { projectId: string; filters: TimeFilters; onChange: (f: TimeFilters) => void }) {
  const data = useTimeData(() => p.projectId, () => null);
  const options = createMemo(() => filterOptions(data(), p.filters.card ?? undefined));
  const set = (k: keyof TimeFilters, v: string | undefined) => p.onChange({ ...p.filters, [k]: v });
  return (
    <div class="report-filters">
      <FilterSelect label="Person" value={p.filters.person ?? undefined} options={options().people} onChange={(v) => set("person", v)} />
      <FilterSelect label="Category" value={p.filters.category ?? undefined} options={options().categories} onChange={(v) => set("category", v)} />
      <FilterSelect label="Board" value={p.filters.board ?? undefined} options={options().boards} onChange={(v) => set("board", v)} />
      <FilterSelect label="Label" value={p.filters.label ?? undefined} options={options().labels} onChange={(v) => set("label", v)} />
      <FilterSelect label="Sprint" value={p.filters.sprint ?? undefined} options={options().sprints} onChange={(v) => set("sprint", v)} />
      <Show when={options().card}>
        {(name) => (
          <button class="filter-chip on" title="All cards again" onClick={() => set("card", undefined)}>
            {name()} ×
          </button>
        )}
      </Show>
    </div>
  );
}

/** The block's own period, or the report's (or for a budget: all time) */
export function OwnPeriod(p: { value: ReportPeriod | null | undefined; fallback: string; onChange: (v: ReportPeriod | undefined) => void }) {
  return (
    <div class="report-own-period">
      <label class="time-check">
        <input type="checkbox" checked={!!p.value} onChange={(e) => p.onChange(e.currentTarget.checked ? { kind: "preset", preset: "thisMonth" } : undefined)} />
        A period of its own (else {p.fallback})
      </label>
      <Show when={p.value}>{(v) => <PeriodPicker value={v()} onChange={(x) => p.onChange(x)} />}</Show>
    </div>
  );
}

// ---------- time ----------

const VIEWS: { id: TimeView; label: string }[] = [
  { id: "totals", label: "Totals" },
  { id: "chart", label: "Chart per day" },
  { id: "summary", label: "Summary" },
  { id: "weekly", label: "Weekly" },
  { id: "detailed", label: "Each session" },
];

const timeTitle = (b: BlockOf<"time">) => {
  if (b.title?.trim()) return b.title.trim();
  const by = GROUP_NAMES[b.groupBy ?? "person"].toLowerCase();
  switch (b.view ?? "summary") {
    case "totals":
      return "Time spent";
    case "chart":
      return "Time per day";
    case "summary":
      return `Time per ${by}`;
    case "weekly":
      return `Week per ${b.groupBy === "card" ? "card" : "person"}`;
    case "detailed":
      return "Each session";
  }
};

function TimeBlockView(p: BlockProps<"time">) {
  const t = useBlockTime({ projectId: p.projectId, period: () => p.block.period ?? report.period, filters: () => p.block.filters ?? {} });
  const by = () => (p.block.groupBy ?? "person") as TimeGroup;
  return (
    <TimeState data={t.data} empty={!t.list().length && (p.block.view ?? "summary") !== "totals"}>
      <Switch>
        <Match when={(p.block.view ?? "summary") === "totals"}>
          <Totals list={t.list()} report={t.data()} filters={t.filters()} period={t.range()} />
        </Match>
        <Match when={p.block.view === "chart"}>
          <TimeChart list={t.list()} period={t.period()} series={by() === "board" ? "board" : "person"} />
        </Match>
        <Match when={(p.block.view ?? "summary") === "summary"}>
          <Summary list={t.list()} by={by()} sub={p.block.subBy ?? undefined} total={totalMs(t.list())} />
        </Match>
        <Match when={p.block.view === "weekly"}>
          <Weekly list={t.list()} projectId={p.projectId} monday={startOfWeek(t.period().from)} />
        </Match>
        <Match when={p.block.view === "detailed"}>
          <Detailed list={t.list()} onOpen={(x) => void openCardOf(p.projectId, x)} />
        </Match>
      </Switch>
    </TimeState>
  );
}

function TimeBlockSettings(p: BlockProps<"time">) {
  const set = (changes: Partial<BlockOf<"time">>) => updateBlock(p.block.id, changes);
  const view = () => p.block.view ?? "summary";
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder={timeTitle({ ...p.block, title: "" })} onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <label>
        Shows
        <select class="panel-field" onChange={(e) => set({ view: e.currentTarget.value as TimeView })}>
          <For each={VIEWS}>{(v) => <option value={v.id} selected={v.id === view()}>{v.label}</option>}</For>
        </select>
      </label>
      <Show when={view() === "summary" || view() === "chart" || view() === "weekly"}>
        <label>
          {view() === "summary" ? "Group by" : view() === "chart" ? "A colour per" : "A row per"}
          <select class="panel-field" onChange={(e) => set({ groupBy: e.currentTarget.value as TimeGroup })}>
            <For each={view() === "summary" ? GROUPS : (["person", view() === "chart" ? "board" : "card"] as TimeGroup[])}>
              {(g) => <option value={g} selected={g === (p.block.groupBy ?? "person")}>{GROUP_NAMES[g]}</option>}
            </For>
          </select>
        </label>
      </Show>
      <Show when={view() === "summary"}>
        <label>
          Then by
          <select class="panel-field" onChange={(e) => set({ subBy: (e.currentTarget.value || null) as TimeGroup | null })}>
            <option value="" selected={!p.block.subBy}>
              Nothing
            </option>
            <For each={GROUPS.filter((g) => g !== (p.block.groupBy ?? "person"))}>{(g) => <option value={g} selected={g === p.block.subBy}>{GROUP_NAMES[g]}</option>}</For>
          </select>
        </label>
      </Show>
      <FilterFields projectId={p.projectId} filters={p.block.filters ?? {}} onChange={(filters) => set({ filters })} />
      <OwnPeriod value={p.block.period} fallback="the report's" onChange={(period) => set({ period: period ?? null })} />
    </>
  );
}

// ---------- budget ----------

/** Over what a budget counts, in words */
function periodLabel(p: ReportPeriod | null | undefined): string {
  if (!p || p.kind === "all") return "Counted over all time";
  if (p.kind === "preset") return `Counted over ${PRESETS.find((x) => x.id === p.preset)?.label.toLowerCase() ?? p.preset}`;
  return `Counted from ${new Date(p.from).toLocaleDateString()} to ${new Date(p.to - 1).toLocaleDateString()}`;
}

function BudgetBlockView(p: BlockProps<"budget">) {
  // A budget counts all time, unless it has a period of its own
  const t = useBlockTime({ projectId: p.projectId, period: () => p.block.period ?? { kind: "all" }, filters: () => p.block.filters ?? {} });
  const state = createMemo(() => budgetState(totalMs(t.list()) / HOUR, p.block.hours ?? 0));
  const spent = () => state().spent;
  const budget = () => state().budget;
  const over = () => state().over;
  const parts = createMemo(() => (p.block.splitBy ? summarize(t.list(), p.block.splitBy) : []));
  return (
    <TimeState data={t.data} empty={false}>
      <div class="report-budget panel" classList={{ over: over() }}>
        <div class="report-budget-numbers">
          <div>
            <strong>{formatHours(spent())}</strong>
            <span>spent</span>
          </div>
          <div>
            <strong>{budget() ? formatHours(budget()) : "–"}</strong>
            <span>budget</span>
          </div>
          <div>
            <strong>{budget() ? formatHours(state().rest) : "–"}</strong>
            <span>{over() ? "over budget" : "left"}</span>
          </div>
          <span class="report-budget-period">{periodLabel(p.block.period)}</span>
        </div>
        <Show when={budget() > 0} fallback={<p class="import-note">Set a budget of hours in its settings.</p>}>
          <div class="sum-meter" classList={{ over: over() }}>
            <div class="sum-meter-track" role="img" aria-label={`${formatHours(spent())} of ${formatHours(budget())}`}>
              <div style={{ width: `${Math.min(100, state().percent)}%` }} />
            </div>
            <span>
              {state().percent}% of the budget{over() ? ": over it" : ""}
            </span>
          </div>
        </Show>
        <Show when={parts().length}>
          <div class="report-budget-parts">
            <For each={parts()}>
              {(g) => (
                <div class="report-budget-part">
                  <span>{g.name}</span>
                  <span class="report-budget-bar">
                    <span style={{ width: `${pct(g.ms, totalMs(t.list()))}%` }} />
                  </span>
                  <strong>{hrs(g.ms)}</strong>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
    </TimeState>
  );
}

function BudgetBlockSettings(p: BlockProps<"budget">) {
  const set = (changes: Partial<BlockOf<"budget">>) => updateBlock(p.block.id, changes);
  return (
    <>
      <label>
        Title
        <input class="panel-field" value={p.block.title ?? ""} placeholder="Budget" onChange={(e) => set({ title: e.currentTarget.value })} />
      </label>
      <label>
        Hours
        <input
          class="panel-field report-hours"
          type="number"
          min="0"
          step="0.5"
          value={p.block.hours ?? 0}
          onChange={(e) => set({ hours: Math.max(0, Number(e.currentTarget.value.replace(",", ".")) || 0) })}
        />
      </label>
      <label>
        Split the spent hours by
        <select class="panel-field" onChange={(e) => set({ splitBy: (e.currentTarget.value || null) as TimeGroup | null })}>
          <option value="" selected={!p.block.splitBy}>
            Nothing
          </option>
          <For each={GROUPS}>{(g) => <option value={g} selected={g === p.block.splitBy}>{GROUP_NAMES[g]}</option>}</For>
        </select>
      </label>
      <FilterFields projectId={p.projectId} filters={p.block.filters ?? {}} onChange={(filters) => set({ filters })} />
      <OwnPeriod value={p.block.period} fallback="all time" onChange={(period) => set({ period: period ?? null })} />
    </>
  );
}

// ---------- the registry ----------

export const BLOCKS: { [T in BlockType]?: BlockKind<T> } = {
  text: {
    label: "Text",
    description: "A heading, what the report is for, notes",
    icon: IconText,
    make: () => ({ type: "text", id: uid(), markdown: "" }),
    View: TextView,
  },
  time: {
    label: "Time",
    description: "Time spent: totals, per day, per person or category, a week, each session",
    icon: IconClock,
    make: () => ({ type: "time", id: uid(), title: "", view: "summary", groupBy: "person", subBy: null, filters: {} }),
    title: timeTitle,
    View: TimeBlockView,
    Settings: TimeBlockSettings,
  },
  budget: {
    label: "Budget",
    description: "Hours spent against a budget of hours",
    icon: IconChart,
    make: () => ({ type: "budget", id: uid(), title: "Budget", hours: 40, filters: {}, splitBy: null }),
    title: (b) => b.title?.trim() || "Budget",
    View: BudgetBlockView,
    Settings: BudgetBlockSettings,
  },
  burn: {
    label: "Burn chart",
    description: "Burn-down or burn-up of a sprint, or of a kanban board over a period",
    icon: IconSummary,
    make: () => ({ type: "burn", id: uid(), title: "", chart: "down" }),
    title: burnTitle,
    View: BurnBlockView,
    Settings: BurnBlockSettings,
  },
  cards: {
    label: "Cards",
    description: "The cards of a sprint: what got done (the Increment), what did not",
    icon: IconKanban,
    make: () => ({ type: "cards", id: uid(), title: "", show: "done" }),
    title: cardsTitle,
    View: CardsBlockView,
    Settings: CardsBlockSettings,
  },
  velocity: {
    label: "Velocity",
    description: "The points done in each completed sprint, and what the next can take on",
    icon: IconChart,
    make: () => ({ type: "velocity", id: uid(), title: "" }),
    title: velocityTitle,
    View: VelocityBlockView,
    Settings: VelocityBlockSettings,
  },
  flow: {
    label: "Flow",
    description: "Cumulative flow of a kanban board, or how long cards take to get done",
    icon: IconSummary,
    make: () => ({ type: "flow", id: uid(), title: "", show: "cumulative" }),
    title: flowTitle,
    View: FlowBlockView,
    Settings: FlowBlockSettings,
  },
};

/** The kind of a block (none: a kind this version does not know) */
export const blockKind = <T extends BlockType>(type: T) => BLOCKS[type] as BlockKind<T> | undefined;
