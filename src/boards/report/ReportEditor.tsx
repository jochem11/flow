// A report board: its period at the top, then its blocks under each other. Each
// block has a head with its title and (for who may change it) settings, up, down,
// copy and remove; "Add block" between and under them. What the kinds of blocks
// are and show is in blocks.tsx.

import { createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { canEdit } from "../../core/access";
import type { PeriodPreset, ReportBlock, ReportPeriod } from "../../core/types";
import { Menu } from "../../ui/Menu";
import { IconArrowDown, IconArrowUp, IconCopy, IconPlus, IconTrash } from "../../ui/icons";
import { openDoc } from "../../workspace/workspace";
import { BLOCKS, blockKind, type BlockType } from "./blocks";
import { addBlock, duplicateBlock, moveBlock, removeBlock, report, setReportPeriod } from "./store";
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

function AddBlockMenu(p: { after?: string; label?: string }) {
  return (
    <Menu
      button={(toggle, open) => (
        <button class="report-add" classList={{ pressed: open() }} onClick={toggle}>
          <IconPlus /> {p.label ?? "Add block"}
        </button>
      )}
    >
      {(close) => (
        <For each={Object.keys(BLOCKS) as BlockType[]}>
          {(type) => {
            const kind = blockKind(type)!;
            return (
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  addBlock(kind.make() as ReportBlock, p.after);
                }}
              >
                <span class="with-icon">
                  <Dynamic component={kind.icon} /> {kind.label}
                </span>
                <small>{kind.description}</small>
              </button>
            );
          }}
        </For>
      )}
    </Menu>
  );
}

function Block(p: { block: ReportBlock; index: number; count: number; projectId: string; edit: boolean }) {
  const kind = () => blockKind(p.block.type);
  const [settings, setSettings] = createSignal(false);
  const title = () => kind()?.title?.(p.block as never);
  return (
    <section class="report-block" classList={{ [`report-block-${p.block.type}`]: true }}>
      <Show when={title() !== undefined || p.edit}>
        <div class="report-block-head">
          <Show when={title() !== undefined}>
            <h2>{title()}</h2>
          </Show>
          <span class="spacer" />
          <Show when={p.edit}>
            <div class="report-block-tools">
              <Show when={kind()?.Settings}>
                <button class="text-btn" classList={{ pressed: settings() }} onClick={() => setSettings(!settings())}>
                  {settings() ? "Done" : "Settings"}
                </button>
              </Show>
              <button class="icon-btn small" title="Move up" disabled={p.index === 0} onClick={() => moveBlock(p.block.id, -1)}>
                <IconArrowUp />
              </button>
              <button class="icon-btn small" title="Move down" disabled={p.index === p.count - 1} onClick={() => moveBlock(p.block.id, 1)}>
                <IconArrowDown />
              </button>
              <button class="icon-btn small" title="Duplicate" onClick={() => duplicateBlock(p.block.id)}>
                <IconCopy />
              </button>
              <button class="icon-btn small" title="Remove" onClick={() => removeBlock(p.block.id)}>
                <IconTrash />
              </button>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={kind()} fallback={<p class="import-note">This kind of block ({p.block.type}) is not shown in this version of Flow.</p>}>
        {(k) => (
          <>
            <Show when={settings() && k().Settings}>
              <div class="report-settings panel">
                <Dynamic component={k().Settings!} block={p.block as never} projectId={p.projectId} edit={p.edit} />
              </div>
            </Show>
            <Dynamic component={k().View} block={p.block as never} projectId={p.projectId} edit={p.edit} />
          </>
        )}
      </Show>
    </section>
  );
}

export function ReportEditor() {
  const edit = () => canEdit();
  const projectId = () => openDoc()?.projectId ?? "";
  return (
    <div class="report-view">
      <PeriodPicker value={report.period} onChange={setReportPeriod} disabled={!edit()} />
      <For each={report.blocks}>
        {(b, i) => (
          <>
            <Block block={b} index={i()} count={report.blocks.length} projectId={projectId()} edit={edit()} />
          </>
        )}
      </For>
      <Show
        when={report.blocks.length || !edit()}
        fallback={
          <div class="report-empty panel">
            <strong>An empty report</strong>
            <p>Add blocks: the time spent in the project, a budget of hours, text.</p>
            <AddBlockMenu label="Add the first block" />
          </div>
        }
      >
        <Show when={edit()}>
          <AddBlockMenu />
        </Show>
      </Show>
    </div>
  );
}
