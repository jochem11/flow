// Time spent on a project that is not on a kanban card (research, meetings,
// reviews): logged afterwards or with a timer, kept on the server
// (server/src/routes/time.rs, the time_entries table). The timer itself is the
// app's one timer (boards/kanban/timer.ts): starting this one stops a card's, and
// the other way round.

import { createSignal } from "solid-js";
import { del, get, post, put } from "../../core/server";
import type { FreeTime, FreeTimeInput } from "../../core/types";

/** Kinds of work to pick from, before the project has its own */
export const DEFAULT_CATEGORIES = ["Research", "Meeting", "Review", "Design", "Support", "Admin"];

/** Bumped when time was logged, changed or stopped: open reports load again */
const [timeRev, setTimeRev] = createSignal(0);
export { timeRev };
export const timeChanged = () => setTimeRev((n) => n + 1);

export async function logTime(projectId: string, t: FreeTimeInput): Promise<FreeTime> {
  const saved = await post<FreeTime>(`/projects/${projectId}/time-entries`, t);
  timeChanged();
  return saved;
}

export async function changeTime(id: string, t: FreeTimeInput): Promise<FreeTime> {
  const saved = await put<FreeTime>(`/time-entries/${id}`, t);
  timeChanged();
  return saved;
}

export async function deleteTime(id: string): Promise<void> {
  await del<void>(`/time-entries/${id}`);
  timeChanged();
}

/** Your running timer not on a card, on the server (another device may have started it) */
export const runningFreeTime = () => get<FreeTime | null>("/time-entries/running");

/** The suggestions for a category: the project's own first, then the defaults */
export const categorySuggestions = (used: string[]) => [...new Set([...used, ...DEFAULT_CATEGORIES])];
