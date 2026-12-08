// On a project's page: the time spent this week and last week, and the way to its
// time report (TimeReport.tsx).

import { createResource, onCleanup, Show } from "solid-js";
import { get } from "../../core/server";
import type { TimeReport } from "../../core/types";
import { formatHours } from "../../boards/kanban/kanban";
import { openTimeReport } from "../workspace";
import { HOUR, pieces, presetPeriod, totalMs } from "./sums";

export function ProjectTime(p: { projectId: string }) {
  const [weeks, { refetch }] = createResource(
    () => p.projectId,
    async (id) => {
      const now = Date.now();
      const last = presetPeriod("lastWeek", now);
      const thisWeek = presetPeriod("thisWeek", now);
      const r = await get<TimeReport>(`/projects/${id}/time?from=${last.from}&to=${thisWeek.to}`);
      return { thisWeek: totalMs(pieces(r, thisWeek, {}, now)), lastWeek: totalMs(pieces(r, last, {}, now)) };
    },
  );
  const onFocus = () => void refetch();
  window.addEventListener("focus", onFocus);
  onCleanup(() => window.removeEventListener("focus", onFocus));
  const hrs = (ms: number) => (ms ? formatHours(ms / HOUR) : "0h");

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
        <button class="text-btn" onClick={() => void openTimeReport(p.projectId)}>
          Open the time report
        </button>
      </div>
    </>
  );
}
