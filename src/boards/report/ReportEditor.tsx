// A report board: its period at the top, then its blocks under each other. Each
// block has a head with its title and (for who may change it) settings, up, down,
// copy and remove; "Add block" between and under them. What the kinds of blocks
// are and show is in blocks.tsx.

import { createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { canEdit } from "../../core/access";
import type { ReportBlock } from "../../core/types";
import { Menu } from "../../ui/Menu";
import { IconArrowDown, IconArrowUp, IconCopy, IconPlus, IconTrash } from "../../ui/icons";
import { openDoc } from "../../workspace/workspace";
import { BLOCKS, blockKind, type BlockType } from "./blocks";
import { addBlock, duplicateBlock, moveBlock, removeBlock, report, setReportPeriod } from "./store";
import { PeriodPicker } from "./period";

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

/** The blocks whose settings are open (kept here, not in a block: a block may be drawn again) */
const [openSettings, setOpenSettings] = createSignal<ReadonlySet<string>>(new Set());

function Block(p: { block: ReportBlock; index: number; count: number; projectId: string; edit: boolean }) {
  const kind = () => blockKind(p.block.type);
  const settings = () => openSettings().has(p.block.id);
  const setSettings = (on: boolean) =>
    setOpenSettings((s) => {
      const next = new Set(s);
      if (on) next.add(p.block.id);
      else next.delete(p.block.id);
      return next;
    });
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
