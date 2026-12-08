// A small burn-down of the active sprint, in the kanban Summary (KanbanSummary.tsx),
// and the way to a full sprint report. Only for boards on the server: it keeps
// the board's progress (server/src/routes/burn.rs).

import { createMemo, Show } from "solid-js";
import type { Sprint } from "../../core/types";
import { createDocument, openDoc, projectById } from "../../workspace/workspace";
import { roleCanEdit } from "../../core/roles";
import { sprintReport } from "../../templates";
import { addDays } from "../../workspace/time/sums";
import { amount, burnDays, dayStart, eventsOf, pickUnit, sprintSpan } from "../report/burn";
import { BurnChart } from "../report/BurnChart";
import { useBurnData } from "../report/burnData";
import { useNow } from "../report/timeData";

export function SprintBurn(p: { sprint: Sprint }) {
  const doc = () => openDoc();
  const project = () => projectById(doc()?.projectId ?? "");
  const data = useBurnData(() => (project()?.role ? doc()?.id : null));
  const now = useNow();
  const shown = createMemo(() => {
    const d = data();
    if (!d) return null;
    const sprint = d.sprints.find((s) => s.id === p.sprint.id);
    if (!sprint) return null;
    const events = eventsOf(d, sprint.id);
    const { period, dated } = sprintSpan(sprint, events, now());
    const until = sprint.completedOn ? addDays(dayStart(sprint.completedOn), 1) - 1 : undefined;
    const unit = pickUnit(events);
    const burn = burnDays(events, period, unit, "down", now(), { ideal: dated, until });
    return burn.days.some((x) => x.value != null) ? { burn, unit } : null;
  });
  const newReport = () => {
    const d = doc();
    if (!d) return;
    void createDocument(d.projectId, null, "report", {
      name: `${p.sprint.name} report`,
      content: sprintReport({ board: d.id, sprint: { id: p.sprint.id, name: p.sprint.name, startDate: p.sprint.startDate ?? undefined, endDate: p.sprint.endDate ?? undefined } }),
    });
  };
  return (
    <Show when={project()?.role}>
      <div class="sum-burn">
        <div class="sum-burn-head">
          <span>Burn-down</span>
          <Show when={shown()}>{(s) => <span class="muted">{amount(s().burn.total - s().burn.done, s().unit)} left</span>}</Show>
          <span class="spacer" />
          <Show when={roleCanEdit(project()?.role)}>
            <button class="text-btn small" title="A report board of this sprint: burn-down, burn-up, the time per person" onClick={newReport}>
              Sprint report
            </button>
          </Show>
        </div>
        <Show when={shown()} fallback={<p class="sum-note">{data.loading ? "Loading…" : "The sprint's progress shows here from when the board is saved."}</p>}>
          {(s) => <BurnChart burn={s().burn} kind="down" unit={s().unit} now={now()} compact />}
        </Show>
      </div>
    </Show>
  );
}
