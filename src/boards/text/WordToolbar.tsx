// The formatting bar of a text document, laid out like Word's: paragraph style,
// font and size; bold, italic, underline, strikethrough, sub- and superscript;
// text color and highlight; alignment; lists and indenting; tables, links and
// more. In a table, the table's own tools show next to it.
//
// The editor's extensions for all of this are in `wordExtensions` (used by
// RichTextEditor for documents).

import type { Editor } from "@tiptap/core";
import { Highlight } from "@tiptap/extension-highlight";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
// One file per icon: the package as a whole is the full set (loaded apart, for the icon panel)
import AlignCenter from "lucide/dist/esm/icons/text-align-center.mjs";
import AlignJustify from "lucide/dist/esm/icons/text-align-justify.mjs";
import AlignLeft from "lucide/dist/esm/icons/text-align-start.mjs";
import AlignRight from "lucide/dist/esm/icons/text-align-end.mjs";
import BetweenHorizontalEnd from "lucide/dist/esm/icons/between-horizontal-end.mjs";
import BetweenHorizontalStart from "lucide/dist/esm/icons/between-horizontal-start.mjs";
import BetweenVerticalEnd from "lucide/dist/esm/icons/between-vertical-end.mjs";
import BetweenVerticalStart from "lucide/dist/esm/icons/between-vertical-start.mjs";
import Bold from "lucide/dist/esm/icons/bold.mjs";
import Code from "lucide/dist/esm/icons/code.mjs";
import Highlighter from "lucide/dist/esm/icons/highlighter.mjs";
import IndentDecrease from "lucide/dist/esm/icons/list-indent-decrease.mjs";
import IndentIncrease from "lucide/dist/esm/icons/list-indent-increase.mjs";
import Italic from "lucide/dist/esm/icons/italic.mjs";
import Link from "lucide/dist/esm/icons/link.mjs";
import List from "lucide/dist/esm/icons/list.mjs";
import ListOrdered from "lucide/dist/esm/icons/list-ordered.mjs";
import ListTodo from "lucide/dist/esm/icons/list-todo.mjs";
import Minus from "lucide/dist/esm/icons/minus.mjs";
import PanelTop from "lucide/dist/esm/icons/panel-top.mjs";
import Quote from "lucide/dist/esm/icons/quote.mjs";
import RemoveFormatting from "lucide/dist/esm/icons/remove-formatting.mjs";
import SquareCode from "lucide/dist/esm/icons/square-code.mjs";
import Strikethrough from "lucide/dist/esm/icons/strikethrough.mjs";
import SubscriptIcon from "lucide/dist/esm/icons/subscript.mjs";
import SuperscriptIcon from "lucide/dist/esm/icons/superscript.mjs";
import TableIcon from "lucide/dist/esm/icons/table.mjs";
import TableCellsMerge from "lucide/dist/esm/icons/table-cells-merge.mjs";
import TableCellsSplit from "lucide/dist/esm/icons/table-cells-split.mjs";
import Trash2 from "lucide/dist/esm/icons/trash.mjs";
import Underline from "lucide/dist/esm/icons/underline.mjs";
import EmbedIcon from "lucide/dist/esm/icons/layout-dashboard.mjs";
import { createSignal, For, type JSX, Show } from "solid-js";
import { IconDrawing, type IconParts } from "../../ui/IconPanel";
import { ColorWheel } from "../../ui/ColorPicker";
import { Menu } from "../../ui/Menu";

/** What a document can hold beyond Markdown */
export const wordExtensions = () => [
  TextStyle,
  Color,
  FontFamily,
  FontSize,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Subscript,
  Superscript,
  Table.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
  // (An empty line at the end, to type below a table there: StarterKit's TrailingNode)
];

// ---------- what can be picked ----------

const STYLES = [
  { value: "p", label: "Normal text" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "quote", label: "Quote" },
  { value: "code", label: "Code" },
] as const;

/** Fonts every computer has (or a close one), with what to fall back on */
const FONTS = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Trebuchet MS", value: '"Trebuchet MS", sans-serif' },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: '"Times New Roman", Times, serif' },
  { label: "Garamond", value: "Garamond, Georgia, serif" },
  { label: "Courier New", value: '"Courier New", Courier, monospace' },
];

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];

/** As Word's standard colors, and a row of grays */
const TEXT_COLORS = ["#c00000", "#ff0000", "#ffc000", "#e6b800", "#92d050", "#00b050", "#00b0f0", "#0070c0", "#002060", "#7030a0"];
const GRAYS = ["#000000", "#404040", "#7f7f7f", "#a6a6a6", "#d9d9d9"];
const HIGHLIGHTS = ["#fff59d", "#ffd8a8", "#ffc9c9", "#ffc9e3", "#e5dbff", "#c5e5ff", "#c3f0e8", "#d3f9d8", "#e9ecef"];

/** The first name of a font list: `"Times New Roman", Times, serif` → Times New Roman */
const fontName = (css: string) => css.split(",")[0].replace(/["']/g, "").trim();

// ---------- the bar ----------

export function WordToolbar(p: {
  editor: Editor;
  /** Changes with every change in the editor, so the bar shows what is there */
  tick: () => number;
  linkActive: boolean;
  onLink: () => void;
}) {
  const e = () => (p.tick(), p.editor);
  const run = (fn: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    // A text just selected, then a list picked at once: the editor may not have
    // read that selection yet (it does so a moment later), and would format at
    // the cursor instead. Read now (ProseMirror's own observer; not in its types).
    (p.editor.view as unknown as { domObserver?: { flush?: () => void } }).domObserver?.flush?.();
    return fn(p.editor.chain().focus()).run();
  };
  const style = () => {
    const ed = e();
    for (const l of [1, 2, 3] as const) if (ed.isActive("heading", { level: l })) return `h${l}`;
    if (ed.isActive("codeBlock")) return "code";
    if (ed.isActive("blockquote")) return "quote";
    return "p";
  };
  const setStyle = (v: string) => {
    const inQuote = p.editor.isActive("blockquote");
    if (v === "quote") return run((c) => (inQuote ? c.setParagraph() : c.setParagraph().toggleBlockquote()));
    if (v === "code") return run((c) => (inQuote ? c.toggleBlockquote() : c).setCodeBlock());
    const base = (c: ReturnType<Editor["chain"]>) => (inQuote ? c.toggleBlockquote() : c);
    if (v === "p") return run((c) => base(c).setParagraph());
    return run((c) => base(c).setHeading({ level: Number(v[1]) as 1 | 2 | 3 }));
  };
  const textStyle = () => e().getAttributes("textStyle") as { fontFamily?: string; fontSize?: string; color?: string };
  const highlight = () => (e().getAttributes("highlight") as { color?: string }).color;
  const list = () => (e().isActive("taskList") ? "taskItem" : "listItem");
  const inTable = () => e().isActive("table");
  const align = (a: string) => e().isActive({ textAlign: a });

  return (
    <div class="format-bar rich-text-toolbar word-bar" role="toolbar" aria-label="Formatting">
      <select class="word-select word-style" title="Paragraph style" aria-label="Paragraph style" value={style()} onChange={(ev) => setStyle(ev.currentTarget.value)}>
        <For each={STYLES}>{(s) => <option value={s.value}>{s.label}</option>}</For>
      </select>
      <select
        class="word-select word-font"
        title="Font"
        aria-label="Font"
        value={textStyle().fontFamily ?? ""}
        onChange={(ev) => {
          const v = ev.currentTarget.value;
          run((c) => (v ? c.setFontFamily(v) : c.unsetFontFamily()));
        }}
      >
        <option value="">Default font</option>
        <For each={FONTS}>{(f) => <option value={f.value} style={{ "font-family": f.value }}>{f.label}</option>}</For>
        {/* One that came with pasted text, not in the list */}
        <Show when={textStyle().fontFamily && !FONTS.some((f) => f.value === textStyle().fontFamily)}>
          <option value={textStyle().fontFamily}>{fontName(textStyle().fontFamily!)}</option>
        </Show>
      </select>
      <select
        class="word-select word-size"
        title="Font size"
        aria-label="Font size"
        value={textStyle().fontSize ?? ""}
        onChange={(ev) => {
          const v = ev.currentTarget.value;
          run((c) => (v ? c.setFontSize(v) : c.unsetFontSize()));
        }}
      >
        <option value="">Size</option>
        <For each={SIZES}>{(s) => <option value={`${s}pt`}>{s}</option>}</For>
        <Show when={textStyle().fontSize && !SIZES.some((s) => `${s}pt` === textStyle().fontSize)}>
          <option value={textStyle().fontSize}>{textStyle().fontSize}</option>
        </Show>
      </select>

      <span class="divider" />
      <Btn icon={Bold} title="Bold (Cmd+B)" active={e().isActive("bold")} onClick={() => run((c) => c.toggleBold())} />
      <Btn icon={Italic} title="Italic (Cmd+I)" active={e().isActive("italic")} onClick={() => run((c) => c.toggleItalic())} />
      <Btn icon={Underline} title="Underline (Cmd+U)" active={e().isActive("underline")} onClick={() => run((c) => c.toggleUnderline())} />
      <Btn icon={Strikethrough} title="Strikethrough (Cmd+Shift+S)" active={e().isActive("strike")} onClick={() => run((c) => c.toggleStrike())} />
      <Btn icon={SubscriptIcon} title="Subscript (Cmd+,)" active={e().isActive("subscript")} onClick={() => run((c) => c.unsetSuperscript().toggleSubscript())} />
      <Btn icon={SuperscriptIcon} title="Superscript (Cmd+.)" active={e().isActive("superscript")} onClick={() => run((c) => c.unsetSubscript().toggleSuperscript())} />

      <span class="divider" />
      <ColorMenu
        title="Text color"
        current={textStyle().color}
        swatch={<span class="word-a">A</span>}
        none="Automatic"
        colors={[TEXT_COLORS, GRAYS]}
        onPick={(hex) => run((c) => (hex ? c.setColor(hex) : c.unsetColor()))}
      />
      <ColorMenu
        title="Highlight"
        current={highlight()}
        swatch={<IconDrawing parts={Highlighter as unknown as IconParts} />}
        none="No highlight"
        colors={[HIGHLIGHTS]}
        onPick={(hex) => run((c) => (hex ? c.setHighlight({ color: hex }) : c.unsetHighlight()))}
      />
      <Btn icon={RemoveFormatting} title="Clear formatting" onClick={() => run((c) => c.unsetAllMarks().unsetTextAlign())} />

      <span class="divider" />
      <Btn icon={AlignLeft} title="Align left (Cmd+Shift+L)" active={align("left")} onClick={() => run((c) => c.setTextAlign("left"))} />
      <Btn icon={AlignCenter} title="Center (Cmd+Shift+E)" active={align("center")} onClick={() => run((c) => c.setTextAlign("center"))} />
      <Btn icon={AlignRight} title="Align right (Cmd+Shift+R)" active={align("right")} onClick={() => run((c) => c.setTextAlign("right"))} />
      <Btn icon={AlignJustify} title="Justify (Cmd+Shift+J)" active={align("justify")} onClick={() => run((c) => c.setTextAlign("justify"))} />

      <span class="divider" />
      <Btn icon={List} title="Bullets" active={e().isActive("bulletList")} onClick={() => run((c) => c.toggleBulletList())} />
      <Btn icon={ListOrdered} title="Numbering" active={e().isActive("orderedList")} onClick={() => run((c) => c.toggleOrderedList())} />
      <Btn icon={ListTodo} title="Checklist" active={e().isActive("taskList")} onClick={() => run((c) => c.toggleTaskList())} />
      <Btn icon={IndentDecrease} title="Decrease indent (Shift+Tab)" disabled={!e().can().liftListItem(list())} onClick={() => run((c) => c.liftListItem(list()))} />
      <Btn icon={IndentIncrease} title="Increase indent (Tab)" disabled={!e().can().sinkListItem(list())} onClick={() => run((c) => c.sinkListItem(list()))} />

      <span class="divider" />
      <TableMenu editor={p.editor} />
      <Btn icon={Link} title="Link (Cmd+K)" active={p.linkActive} onClick={p.onLink} />
      <Btn icon={Quote} title="Quote" active={e().isActive("blockquote")} onClick={() => run((c) => c.toggleBlockquote())} />
      <Btn icon={Code} title="Code (Cmd+E)" active={e().isActive("code")} onClick={() => run((c) => c.toggleCode())} />
      <Btn icon={SquareCode} title="Code block" active={e().isActive("codeBlock")} onClick={() => run((c) => c.toggleCodeBlock())} />
      <Btn icon={Minus} title="Divider" onClick={() => run((c) => c.setHorizontalRule())} />
      {/* A wiki page: a board can be shown in it */}
      <Show when={p.editor.extensionManager.extensions.some((x) => x.name === "boardEmbed")}>
        <EmbedMenu editor={p.editor} />
      </Show>

      {/* In a table: its own tools */}
      <Show when={inTable()}>
        <span class="divider" />
        <span class="word-table-tools" role="group" aria-label="Table">
          <Btn icon={BetweenHorizontalStart} title="Insert row above" onClick={() => run((c) => c.addRowBefore())} />
          <Btn icon={BetweenHorizontalEnd} title="Insert row below" onClick={() => run((c) => c.addRowAfter())} />
          <Btn icon={BetweenVerticalStart} title="Insert column left" onClick={() => run((c) => c.addColumnBefore())} />
          <Btn icon={BetweenVerticalEnd} title="Insert column right" onClick={() => run((c) => c.addColumnAfter())} />
          <Btn icon={PanelTop} title="Header row" active={e().isActive("tableHeader")} onClick={() => run((c) => c.toggleHeaderRow())} />
          <Btn icon={TableCellsMerge} title="Merge cells" disabled={!e().can().mergeCells()} onClick={() => run((c) => c.mergeCells())} />
          <Btn icon={TableCellsSplit} title="Split cell" disabled={!e().can().splitCell()} onClick={() => run((c) => c.splitCell())} />
          <Menu
            button={(toggle, open) => (
              <button class="fmt-btn word-btn danger" classList={{ active: open() }} title="Delete" aria-label="Delete in table" onMouseDown={(ev) => ev.preventDefault()} onClick={toggle}>
                <IconDrawing parts={Trash2 as unknown as IconParts} />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem label="Delete row" onClick={() => (close(), run((c) => c.deleteRow()))} />
                <MenuItem label="Delete column" onClick={() => (close(), run((c) => c.deleteColumn()))} />
                <MenuItem label="Delete table" danger onClick={() => (close(), run((c) => c.deleteTable()))} />
              </>
            )}
          </Menu>
        </span>
      </Show>
    </div>
  );
}

function Btn(p: { icon: unknown; title: string; active?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      class="fmt-btn word-btn"
      classList={{ active: !!p.active }}
      title={p.title}
      aria-label={p.title}
      aria-pressed={p.active === undefined ? undefined : p.active}
      disabled={p.disabled}
      // Keep the editor's selection when clicking a button
      onMouseDown={(e) => e.preventDefault()}
      onClick={p.onClick}
    >
      <IconDrawing parts={p.icon as IconParts} />
    </button>
  );
}

function MenuItem(p: { label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button class="menu-item" classList={{ "danger-text": !!p.danger }} onMouseDown={(e) => e.preventDefault()} onClick={p.onClick}>
      {p.label}
    </button>
  );
}

/** A color button: what it is now under the letter, and a menu of colors with the wheel for any other. */
function ColorMenu(p: { title: string; current?: string; swatch: JSX.Element; none: string; colors: string[][]; onPick: (hex: string | null) => void }) {
  const [wheel, setWheel] = createSignal(false);
  return (
    <Menu
      button={(toggle, open) => (
        <button
          class="fmt-btn word-btn word-color"
          classList={{ active: open() }}
          title={p.title}
          aria-label={p.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setWheel(false);
            toggle();
          }}
        >
          {p.swatch}
          <span class="word-color-bar" style={{ background: p.current ?? "transparent" }} />
        </button>
      )}
    >
      {(close) => (
        <div class="word-colors" onMouseDown={(e) => !(e.target as HTMLElement).closest("input") && e.preventDefault()}>
          <button
            class="menu-item"
            onClick={() => {
              close();
              p.onPick(null);
            }}
          >
            {p.none}
          </button>
          <For each={p.colors}>
            {(row) => (
              <div class="word-color-row">
                <For each={row}>
                  {(hex) => (
                    <button
                      class="word-color-swatch"
                      classList={{ active: p.current?.toLowerCase() === hex }}
                      style={{ background: hex }}
                      title={hex}
                      aria-label={hex}
                      onClick={() => {
                        close();
                        p.onPick(hex);
                      }}
                    />
                  )}
                </For>
              </div>
            )}
          </For>
          <Show when={wheel()} fallback={<button class="menu-item" onClick={() => setWheel(true)}>More colors…</button>}>
            <ColorWheel value={p.current && /^#[0-9a-f]{6}$/i.test(p.current) ? p.current : "#0070c0"} onChange={(hex) => p.onPick(hex)} />
          </Show>
        </div>
      )}
    </Menu>
  );
}

/** "Table": a grid to pick how many rows and columns, as in Word. */
function TableMenu(p: { editor: Editor }) {
  const [over, setOver] = createSignal<{ rows: number; cols: number }>({ rows: 0, cols: 0 });
  const ROWS = 8;
  const COLS = 10;
  return (
    <Menu
      button={(toggle, open) => (
        <button class="fmt-btn word-btn" classList={{ active: open() }} title="Insert table" aria-label="Insert table" onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
          <IconDrawing parts={TableIcon as unknown as IconParts} />
        </button>
      )}
    >
      {(close) => (
        <div class="word-table-grid" onMouseDown={(e) => e.preventDefault()} onMouseLeave={() => setOver({ rows: 0, cols: 0 })}>
          <div class="word-table-label">{over().rows ? `${over().rows} × ${over().cols} table` : "Insert table"}</div>
          <div class="word-table-cells" style={{ "grid-template-columns": `repeat(${COLS}, 16px)` }}>
            <For each={Array.from({ length: ROWS * COLS }, (_, i) => ({ r: Math.floor(i / COLS) + 1, c: (i % COLS) + 1 }))}>
              {(cell) => (
                <button
                  class="word-table-cell"
                  classList={{ on: cell.r <= over().rows && cell.c <= over().cols }}
                  aria-label={`${cell.r} by ${cell.c} table`}
                  onMouseEnter={() => setOver({ rows: cell.r, cols: cell.c })}
                  onFocus={() => setOver({ rows: cell.r, cols: cell.c })}
                  onClick={() => {
                    close();
                    p.editor.chain().focus().insertTable({ rows: cell.r, cols: cell.c, withHeaderRow: cell.r > 1 }).run();
                  }}
                />
              )}
            </For>
          </div>
        </div>
      )}
    </Menu>
  );
}

/** "Embed a board": the project's boards to pick from (a wiki page only) */
function EmbedMenu(p: { editor: Editor }) {
  const [q, setQ] = createSignal("");
  const ctx = () =>
    p.editor.extensionManager.extensions.find((x) => x.name === "boardEmbed")?.options.ctx as
      | { docs: () => { id: string; name: string; kind: string; page?: unknown }[]; current?: () => string | undefined }
      | undefined;
  const boards = () => {
    const c = ctx();
    const query = q().trim().toLowerCase();
    return (c?.docs() ?? []).filter((d) => d.id !== c?.current?.() && (!query || d.name.toLowerCase().includes(query))).slice(0, 30);
  };
  return (
    <Menu
      align="right"
      button={(toggle, open) => (
        <button
          class="fmt-btn word-btn"
          classList={{ active: open() }}
          title="Embed a board"
          aria-label="Embed a board"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setQ("");
            toggle();
          }}
        >
          <IconDrawing parts={EmbedIcon as unknown as IconParts} />
        </button>
      )}
    >
      {(close) => (
        <div class="embed-picker">
          <input class="kd-input" placeholder="Board or page to show here…" value={q()} onInput={(e) => setQ(e.currentTarget.value)} ref={(el) => queueMicrotask(() => el.focus())} />
          <For each={boards()} fallback={<p class="wiki-foot-empty">No board with that name</p>}>
            {(d) => (
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  p.editor.chain().focus().insertBoardEmbed(d.id, d.name).run();
                }}
              >
                <span>{d.name}</span>
                <small>{d.page ? "page" : d.kind}</small>
              </button>
            )}
          </For>
        </div>
      )}
    </Menu>
  );
}
