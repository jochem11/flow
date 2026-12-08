// On a project's page: the time spent this week and last week, the way to its
// quick overview (TimeReport.tsx) and to a new report board, and logging time
// that is not on a card.

import { createResource, createSignal, onCleanup, Show } from "solid-js";
import { roleCanEdit } from "../../core/roles";
import { timeRev } from "./freeTime";
import { LogTimeDialog } from "./LogTime";
import { get } from "../../core/server";
import type { TimeReport } from "../../core/types";
import { formatHours } from "../../boards/kanban/kanban";
import { openTimeReport, projectById } from "../workspace";
import { HOUR, pieces, presetPeriod, totalMs } from "./sums";
import { newTimeReport } from "./TimeNav";

export function ProjectTime(p: { projectId: string }) {
  const [weeks, { refetch }] = createResource(
    () => [p.projectId, timeRev()] as const,
    async ([id]) => {
      const now = Date.now();
      const last = presetPeriod("lastWeek", now);
      const thisWeek = presetPeriod("thisWeek", now);
      const r = await get<TimeReport>(`/projects/${id}/time?from=${last.from}&to=${thisWeek.to}`);
      return { thisWeek: totalMs(pieces(r, thisWeek, {}, now)), lastWeek: totalMs(pieces(r, last, {}, now)), categories: r.categories };
    },
  );
  const onFocus = () => void refetch();
  window.addEventListener("focus", onFocus);
  onCleanup(() => window.removeEventListener("focus", onFocus));
  const hrs = (ms: number) => (ms ? formatHours(ms / HOUR) : "0h");
  const [logging, setLogging] = createSignal(false);

  return (
    <>
      <h3 class="section-title">Time</h3>
      <div class="project-time panel">
        <Show when={weeks()} fallback={<span class="muted">{weeks.error ? "Could not be loaded" : "Loading…"}</span>}>
          {(w) => (
            <>
              <div>
                <strong>{hrs(w().thisWeek)}</strong>
                <span>this week</span>
              </div>
              <div>
                <strong>{hrs(w().lastWeek)}</strong>
                <span>last week</span>
              </div>
            </>
          )}
        </Show>
        <span class="spacer" />
        <Show when={roleCanEdit(projectById(p.projectId)?.role)}>
          <button class="text-btn" title="Time for work that is not a card: research, a meeting, a review" onClick={() => setLogging(true)}>
            Log time
          </button>
        </Show>
        <Show when={roleCanEdit(projectById(p.projectId)?.role)}>
          <button class="text-btn" title="A report board of the project's time, to keep and add to" onClick={() => void newTimeReport(p.projectId)}>
            New report
          </button>
        </Show>
        <button class="text-btn primary" title="Every session, by person, card or category, per day or week" onClick={() => void openTimeReport(p.projectId)}>
          Open
        </button>
      </div>
      <Show when={logging()}>
        <LogTimeDialog projectId={p.projectId} categories={weeks()?.categories ?? []} onClose={() => setLogging(false)} />
      </Show>
    </>
  );
}
