// The time spent in a project, for the blocks of a report: read from the server
// (/projects/{id}/time) once per period and shared by the blocks that show that
// period. Read again when time is logged or stopped (timeRev) and when the window
// comes back into view (others logged meanwhile).

import { createResource, createSignal, onCleanup, type Accessor } from "solid-js";
import { get } from "../../core/server";
import type { TimeReport } from "../../core/types";
import { timeRev } from "../../workspace/time/freeTime";
import { addDays, startOfDay, type Period } from "../../workspace/time/sums";

const [focusRev, setFocusRev] = createSignal(0);
/** Moves on when the window comes back into view: others may have changed things meanwhile */
export { focusRev };
if (typeof window !== "undefined") window.addEventListener("focus", () => setFocusRev((n) => n + 1));

/** Requests on their way or done, by path and revision: blocks with the same period share one */
const cache = new Map<string, Promise<TimeReport>>();

function load(path: string, key: string): Promise<TimeReport> {
  let p = cache.get(key);
  if (!p) {
    if (cache.size > 40) cache.clear();
    p = get<TimeReport>(path);
    // A failed request is asked again next time
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** The time of a project in a period (none: all time) */
export function useTimeData(projectId: Accessor<string>, range: Accessor<Period | null>) {
  const [data] = createResource(
    // Text, so it changes only when the period or the time does
    () => {
      const r = range();
      const query = r ? `?from=${r.from}&to=${r.to}` : "";
      return projectId() ? `/projects/${projectId()}/time${query}#${timeRev()}.${focusRev()}` : null;
    },
    (key) => load(key.split("#")[0], key),
  );
  return data;
}

/** "Now", moving on every half minute: running timers count until now */
export function useNow(): Accessor<number> {
  const [now, setNow] = createSignal(Date.now());
  const t = setInterval(() => setNow(Date.now()), 30_000);
  onCleanup(() => clearInterval(t));
  return now;
}

/**
 * The period to count and draw in: the given one, or for all time, from the day of
 * the first session to the end of today (a chart has a bar per day of it).
 */
export function effectivePeriod(range: Period | null, data: TimeReport | undefined, now: number): Period {
  if (range) return range;
  const first = Math.min(now, ...(data?.entries ?? []).map((e) => e.startedAt));
  return { from: startOfDay(first), to: addDays(startOfDay(now), 1) };
}
