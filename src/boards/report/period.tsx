// A report's period (or a block's own): today, this week, ... , all time, or two dates.

import { For, Show } from "solid-js";
import type { PeriodPreset, ReportPeriod } from "../../core/types";
import { addDays, dayKey, presetPeriod } from "../../workspace/time/sums";

export const PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "thisWeek", label: "This week" },
  { id: "lastWeek", label: "Last week" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
];

/** A report period as from–to (ms) around `now`; none: all time */
export function periodRange(p: ReportPeriod, now = Date.now()): { from: number; to: number } | null {
  if (p.kind === "preset") return presetPeriod(p.preset, now);
  if (p.kind === "range") return { from: p.from, to: p.to };
  return null;
}

const fromField = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};

/** The period controls: the moving periods, all time, or two dates */
export function PeriodPicker(p: { value: ReportPeriod; onChange: (v: ReportPeriod) => void; disabled?: boolean; allLabel?: string }) {
  const range = () => periodRange(p.value);
  const setRange = (from: number, to: number) => to > from && p.onChange({ kind: "range", from, to });
  return (
    <div class="time-bar report-period">
      <div class="segmented" role="group" aria-label="Period">
        <For each={PRESETS}>
          {(x) => (
            <button disabled={p.disabled} classList={{ on: p.value.kind === "preset" && p.value.preset === x.id }} onClick={() => p.onChange({ kind: "preset", preset: x.id })}>
              {x.label}
            </button>
          )}
        </For>
        <button disabled={p.disabled} classList={{ on: p.value.kind === "all" }} onClick={() => p.onChange({ kind: "all" })}>
          {p.allLabel ?? "All time"}
        </button>
      </div>
      <Show when={range()}>
        {(r) => (
          <label class="time-dates">
            <input
              type="date"
              aria-label="From"
              disabled={p.disabled}
              value={dayKey(r().from)}
              onChange={(e) => e.currentTarget.value && setRange(fromField(e.currentTarget.value), Math.max(r().to, addDays(fromField(e.currentTarget.value), 1)))}
            />
            <span>to</span>
            <input
              type="date"
              aria-label="To"
              disabled={p.disabled}
              value={dayKey(r().to - 1)}
              onChange={(e) => e.currentTarget.value && setRange(Math.min(r().from, fromField(e.currentTarget.value)), addDays(fromField(e.currentTarget.value), 1))}
            />
          </label>
        )}
      </Show>
    </div>
  );
}

