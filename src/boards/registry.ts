// Every kind of board in one place: how its saved content gets into the store
// its editor works on, and back out. Opening and saving (workspace.ts), version
// history (restoring) and editing together (collab/) go through `boardKind`
// instead of each asking "which kind is it?" themselves.
//
// Adding a kind of board: its store, one entry here, and its editor in
// workspace/editors.tsx (and, to edit it together, a binding in collab/).

import type { Accessor } from "solid-js";
import type { DocContent, DocumentKind } from "../core/types";
import { chartRev, chartSnapshot, replaceChart, restoreChart } from "./chart/store";
import { storedSvg } from "./chart/render";
import { eerRev, eerSnapshot, replaceEer, restoreEer } from "./eer/eer";
import { boardSnapshot, cameraRev, replaceBoard, restoreBoard, rev } from "./flow/store";
import { kanbanRev, kanbanSnapshot, replaceKanban, restoreKanban } from "./kanban/kanban";
import { replaceText, restoreText, textRev, textSnapshot } from "./text/store";
import { replaceReport, reportRev, reportSnapshot, restoreReport } from "./report/store";
import { copyFlow, pasteFlow } from "./flow/copyPaste";
import { copyEer, pasteEerFrom } from "./eer/copyPaste";

type DataOf<K extends DocumentKind> = Extract<DocContent, { kind: K }>["data"];

export interface BoardKind<K extends DocumentKind = DocumentKind> {
  /** Saved content into the store (opening the board). Not a change: nothing is saved */
  load(data: DataOf<K>): void;
  /** The store as content, to save */
  save(): DataOf<K>;
  /** An old version, as a change of ours: saved, and everyone editing it gets it */
  restore(data: DataOf<K>): void;
  /** Goes up on every change of the content: saved, and sent to the others editing */
  rev: Accessor<number>;
  /** Goes up when only the view changes (pan, zoom): saved, not sent */
  viewRev?: Accessor<number>;
  /** A board to move around on, with things on it: find (Cmd+F), comment pins, presenting */
  canvas?: boolean;
  /** Copy (or with `cut`, cut) what is selected; nothing selected: the browser's own copy */
  copy?(e: ClipboardEvent, cut: boolean): void;
  /** Paste onto the board (only for those who may change it) */
  paste?(e: ClipboardEvent): void;
}

// The stores are used only when a board is opened, saved or restored, never
// while the modules load: that keeps imports between them (and the workspace) safe
const KINDS: { [K in DocumentKind]?: BoardKind<K> } = {
  flow: {
    load: (d) => replaceBoard(d),
    save: () => boardSnapshot(),
    restore: (d) => restoreBoard(d),
    rev: () => rev(),
    viewRev: () => cameraRev(),
    canvas: true,
    copy: (e, cut) => copyFlow(e, cut),
    paste: (e) => pasteFlow(e),
  },
  kanban: { load: (d) => replaceKanban(d), save: () => kanbanSnapshot(), restore: (d) => restoreKanban(d), rev: () => kanbanRev() },
  eer: {
    load: (d) => replaceEer(d),
    save: () => eerSnapshot(),
    restore: (d) => restoreEer(d),
    rev: () => eerRev(),
    canvas: true,
    copy: (e, cut) => copyEer(e, cut),
    paste: (e) => pasteEerFrom(e),
  },
  text: { load: (d) => replaceText(d), save: () => textSnapshot(), restore: (d) => restoreText(d), rev: () => textRev() },
  // A chart keeps its drawing with it (light theme), for exports and chart blocks on a flowchart
  chart: { load: (d) => replaceChart(d), save: () => ({ ...chartSnapshot(), svg: storedSvg(chartSnapshot()) }), restore: (d) => restoreChart(d), rev: () => chartRev() },
  report: { load: (d) => replaceReport(d), save: () => reportSnapshot(), restore: (d) => restoreReport(d), rev: () => reportRev() },
};

/** How a kind of board is loaded, saved and restored (none: a kind this app has no editor for) */
export const boardKind = <K extends DocumentKind>(kind: K): BoardKind<K> | undefined => KINDS[kind] as BoardKind<K> | undefined;

/** A board to move around on (flowchart, EER diagram): find, comment pins, presenting */
export const isCanvas = (kind: DocumentKind | undefined) => !!kind && !!boardKind(kind)?.canvas;

/** Every kind there is an editor for */
export const editableKinds = () => Object.keys(KINDS) as DocumentKind[];

/** Puts saved content into its kind's store; false for a kind without an editor here */
export function loadContent(content: DocContent): boolean {
  const k = boardKind(content.kind);
  if (!k) return false;
  k.load(content.data as never);
  return true;
}

/** The open board's store as content, of the given kind */
export function saveContent(kind: DocumentKind): DocContent | null {
  const k = boardKind(kind);
  return k ? ({ kind, data: k.save() } as DocContent) : null;
}

/** An old version onto the open board, as a change of ours */
export function restoreContent(content: DocContent) {
  boardKind(content.kind)?.restore(content.data as never);
}
