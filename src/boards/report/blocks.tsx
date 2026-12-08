// The kinds of blocks a report can have, in one place: what each is called, a new
// one, how it is shown, and (when it has them) its settings. The editor
// (ReportEditor.tsx) knows no kind of block itself: a new kind is an entry here,
// and a variant of ReportBlock in crates/flow-core/src/models/report.rs.

import { createSignal, Show, type JSX } from "solid-js";
import type { ReportBlock } from "../../core/types";
import { MarkdownView, onMarkdownKeyDown } from "../../ui/markdown/Markdown";
import { IconText } from "../../ui/icons";
import { uid, updateBlock } from "./store";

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

// ---------- the registry ----------

export const BLOCKS: { [T in BlockType]?: BlockKind<T> } = {
  text: {
    label: "Text",
    description: "A heading, what the report is for, notes",
    icon: IconText,
    make: () => ({ type: "text", id: uid(), markdown: "" }),
    View: TextView,
  },
};

/** The kind of a block (none: a kind this version does not know) */
export const blockKind = <T extends BlockType>(type: T) => BLOCKS[type] as BlockKind<T> | undefined;
