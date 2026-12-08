// The open report board: its period and its blocks. Like the chart store: every
// change bumps `reportRev` (autosave, editing together) and can be undone. What a
// block shows is read when it is shown (src/boards/report/blocks.tsx), not stored.

import { batch, createSignal } from "solid-js";
import { createStore, reconcile, unwrap } from "solid-js/store";
import type { ReportBlock, ReportDoc, ReportPeriod } from "../../core/types";

export const uid = () => crypto.randomUUID();

/** A report as the editor works on it: every field there */
export type Report = Required<ReportDoc>;

export const emptyReport = (): Report => ({ period: { kind: "preset", preset: "thisWeek" }, blocks: [] });

/** Saved content (fields may be missing: an older or a new report) as a whole report */
export const normalize = (doc: ReportDoc): Report => ({ ...emptyReport(), ...doc, blocks: [...(doc.blocks ?? [])] });

export const [report, setReport] = createStore<Report>(emptyReport());

const [reportRev, setReportRev] = createSignal(0);
export { reportRev };
const touch = () => setReportRev((r) => r + 1);

export const reportSnapshot = (): Report => JSON.parse(JSON.stringify(unwrap(report)));

// ---------- undo ----------

const undoStack: Report[] = [];
const redoStack: Report[] = [];
const [histRev, setHistRev] = createSignal(0);
export const canUndoReport = () => (histRev(), undoStack.length > 0);
export const canRedoReport = () => (histRev(), redoStack.length > 0);

function checkpoint() {
  undoStack.push(reportSnapshot());
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  setHistRev((v) => v + 1);
}

export function undoReport() {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(reportSnapshot());
  setReport(reconcile(prev));
  setHistRev((v) => v + 1);
  touch();
}

export function redoReport() {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(reportSnapshot());
  setReport(reconcile(next));
  setHistRev((v) => v + 1);
  touch();
}

/** Opening a report: its content, a fresh history. Not a change. */
export function replaceReport(doc: ReportDoc) {
  setReport(reconcile(normalize(doc)));
  undoStack.length = 0;
  redoStack.length = 0;
  setHistRev((v) => v + 1);
}

/** Someone else changed it (editing together): not a change of ours. */
export function applyRemoteReport(doc: ReportDoc) {
  setReport(reconcile(normalize(doc)));
}

/** An older version back (version history): one undoable change. */
export function restoreReport(doc: ReportDoc) {
  change(() => setReport(reconcile(normalize(doc))));
}

/** One undoable change. */
function change(fn: () => void) {
  checkpoint();
  batch(fn);
  touch();
}

// ---------- changes ----------

export const setReportPeriod = (period: ReportPeriod) => change(() => setReport("period", period));

/** Adds a block, after `afterId` (none: at the end) */
export function addBlock(block: ReportBlock, afterId?: string) {
  change(() =>
    setReport("blocks", (bs) => {
      const at = afterId ? bs.findIndex((b) => b.id === afterId) + 1 : bs.length;
      return [...bs.slice(0, at || bs.length), block, ...bs.slice(at || bs.length)];
    }),
  );
}

/** Changes a block (its fields as given), in place: what shows it stays (an open settings panel) */
export function updateBlock(id: string, changes: Partial<ReportBlock>) {
  change(() => setReport("blocks", (b) => b.id === id, changes as never));
}

export function removeBlock(id: string) {
  change(() => setReport("blocks", (bs) => bs.filter((b) => b.id !== id)));
}

/** Moves a block one place up (-1) or down (1) */
export function moveBlock(id: string, by: -1 | 1) {
  const i = report.blocks.findIndex((b) => b.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= report.blocks.length) return;
  change(() =>
    setReport("blocks", (bs) => {
      const next = [...bs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    }),
  );
}

/** A copy of a block right under it */
export function duplicateBlock(id: string) {
  const b = report.blocks.find((x) => x.id === id);
  if (b) addBlock({ ...JSON.parse(JSON.stringify(unwrap(b))), id: uid() }, id);
}
