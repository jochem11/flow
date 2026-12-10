// In the top bar of a report: undo and redo, log time, and the time in the
// report's period as CSV.

import { createMemo, createSignal, Show } from "solid-js";
import { canEdit } from "../../core/access";
import { roleCanEdit } from "../../core/roles";
import { IconRedo, IconUndo } from "../../ui/icons";
import { openDoc, projectById } from "../../workspace/workspace";
import { LogTimeDialog } from "../../workspace/time/LogTime";
import { detailedCsv, periodName, pieces } from "../../workspace/time/sums";
import { canRedoReport, canUndoReport, redoReport, report, undoReport } from "./store";
import { periodRange } from "./period";
import { effectivePeriod, useNow, useTimeData } from "./timeData";

export function ReportActions() {
  const projectId = () => openDoc()?.projectId ?? "";
  const canLog = () => roleCanEdit(projectById(projectId())?.role);
  const now = useNow();
  const range = createMemo(() => periodRange(report.period, now()));
  const data = useTimeData(projectId, range);
  const [logging, setLogging] = createSignal(false);

  /** Every session in the report's period, as CSV */
  const download = () => {
    const d = data();
    if (!d) return;
    const period = effectivePeriod(range(), d, now());
    const csv = detailedCsv(pieces(d, period, {}, now()));
    const name = `${openDoc()?.name ?? "Report"} ${periodName(period)}.csv`.replace(/[\\/:*?"<>|]/g, "-");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div class="header-actions">
      <Show when={canEdit()}>
        <button class="icon-btn hdr-undo" title="Undo (Ctrl+Z)" disabled={!canUndoReport()} onClick={undoReport}>
          <IconUndo />
        </button>
        <button class="icon-btn hdr-undo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedoReport()} onClick={redoReport}>
          <IconRedo />
        </button>
      </Show>
      <button class="text-btn" title="Every session in the report's period, as a file for Excel or a spreadsheet" disabled={!data()?.entries.length} onClick={download}>
        <span>Download CSV</span>
      </button>
      <Show when={canLog()}>
        <button class="text-btn primary" title="Time for work that is not a card: research, a meeting, a review" onClick={() => setLogging(true)}>
          <span>Log time</span>
        </button>
      </Show>
      <Show when={logging()}>
        <LogTimeDialog projectId={projectId()} categories={data()?.categories ?? []} onClose={() => setLogging(false)} />
      </Show>
    </div>
  );
}
