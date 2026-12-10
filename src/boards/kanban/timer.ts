// The running timer, across documents: on a kanban card, or for time not on a
// card (research, meetings: workspace/time/freeTime.ts). One at a time.
//
// A card's session is stored on the card (see "time tracking" in kanban.ts);
// time not on a card on the server. This file remembers *where* it runs, so the
// sidebar can show and stop it while you are in another document, and so
// starting a timer stops the one running elsewhere.

import { createSignal } from "solid-js";
import { errMsg } from "../../core/api";
import { closeRunningEntry, kanban, runningEntry, startEntry, stopRunningEntry } from "./kanban";
import { toast } from "../../core/toast";
import { openDoc } from "../../workspace/workspace";
import { changeClosedBoard } from "../../collab";
import { me } from "../../core/auth";
import type { FreeTimeInput } from "../../core/types";
import { changeTime, logTime, runningFreeTime } from "../../workspace/time/freeTime";

export interface ActiveTimer {
  projectId: string;
  /** A card's timer: the board and the card */
  docId?: string;
  docName?: string;
  cardId?: string;
  cardTitle?: string;
  startedAt: number;
  /** A timer for time not on a card: the session on the server, and what it is for */
  free?: { entryId: string; activity: string; category: string; documentId: string | null };
}

const KEY = "flowapp:activeTimer";

function load(): ActiveTimer | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

const [activeTimer, setActiveTimerRaw] = createSignal<ActiveTimer | null>(load());
export { activeTimer };

function setActiveTimer(t: ActiveTimer | null) {
  setActiveTimerRaw(t);
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the timer still works while the app is open */
  }
}

/** Ticks every second, for live timer displays. */
const [now, setNow] = createSignal(Date.now());
setInterval(() => setNow(Date.now()), 1000);
export { now };

const isOpen = (t: ActiveTimer) => !t.free && !!t.docId && openDoc()?.id === t.docId;

/** Starts a timer on a card of the open board, stopping any other running timer first. */
export async function startTimer(cardId: string) {
  const doc = openDoc();
  const card = kanban.columns.flatMap((c) => c.cards).find((c) => c.id === cardId);
  if (!doc || !card) return;
  const current = activeTimer();
  if (current && !isOpen(current)) await stopTimer();
  const startedAt = startEntry(cardId);
  setActiveTimer({
    projectId: doc.projectId,
    docId: doc.id,
    docName: doc.name,
    cardId,
    cardTitle: card.title,
    startedAt,
  });
}

/** Stops the running timer, also when it runs in a board that is not open. */
export async function stopTimer() {
  const t = activeTimer();
  if (!t) return;
  if (t.free) {
    try {
      const { entryId, ...what } = t.free;
      await changeTime(entryId, { startedAt: t.startedAt, endedAt: Math.max(Date.now(), t.startedAt + 1000), ...what });
    } catch (e) {
      toast(`Could not stop the timer: ${errMsg(e)}`, "error");
      return;
    }
  } else if (isOpen(t)) {
    stopRunningEntry();
  } else {
    try {
      const now = Date.now();
      await changeClosedBoard(t.projectId, t.docId!, (content) => {
        if (content.kind !== "kanban") return false;
        const card = content.data.columns.flatMap((c) => c.cards).find((c) => c.id === t.cardId);
        return !!card && closeRunningEntry(card, now);
      });
    } catch (e) {
      toast(`Could not stop the timer: ${errMsg(e)}`, "error");
      return;
    }
  }
  setActiveTimer(null);
}

/** Starts a timer for time not on a card (stopping any other running timer first). */
export async function startFreeTimer(projectId: string, what: Omit<FreeTimeInput, "startedAt" | "endedAt">) {
  await stopTimer();
  if (activeTimer()) return; // the other one could not be stopped
  const saved = await logTime(projectId, { ...what, startedAt: Date.now(), endedAt: null });
  setActiveTimer({
    projectId,
    startedAt: saved.startedAt,
    free: { entryId: saved.id, activity: saved.activity, category: saved.category, documentId: saved.documentId },
  });
}

/**
 * Picks up a timer for time not on a card from the server: started on another
 * device, or stopped there. A card's timer is left as it is.
 */
export async function syncFreeTimer() {
  if (!me()) return;
  const current = activeTimer();
  if (current && !current.free) return;
  try {
    const t = await runningFreeTime();
    if (activeTimer() && !activeTimer()!.free) return;
    setActiveTimer(
      t ? { projectId: t.projectId, startedAt: t.startedAt, free: { entryId: t.id, activity: t.activity, category: t.category, documentId: t.documentId } } : null,
    );
  } catch {
    /* offline: keep what we know */
  }
}

/** Forgets a timer for time not on a card that was changed or removed elsewhere (the report) */
export function forgetFreeTimer(entryId: string) {
  if (activeTimer()?.free?.entryId === entryId) setActiveTimer(null);
}

/**
 * Brings `activeTimer` in line with the open board: picks up a timer that is
 * running there, and forgets one that was stopped or deleted. Called by the
 * kanban editor whenever the board changes.
 */
export function syncTimerWithBoard() {
  const doc = openDoc();
  if (!doc || doc.kind !== "kanban") return;
  const running = runningEntry();
  const current = activeTimer();
  if (running) {
    const next: ActiveTimer = {
      projectId: doc.projectId,
      docId: doc.id,
      docName: doc.name,
      cardId: running.card.id,
      cardTitle: running.card.title,
      startedAt: running.entry.startedAt,
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) setActiveTimer(next);
  } else if (current?.docId === doc.id) {
    setActiveTimer(null);
  }
}
