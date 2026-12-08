// Shows the running timer at the bottom of the sidebar, from any document.
// Clicking it opens the card (or, for time not on a card, the project's time
// report); the stop button works even when the board is closed.

import { onCleanup, onMount, Show } from "solid-js";
import { formatClock, setOpenCardId } from "./kanban";
import { activeTimer, now, stopTimer, syncFreeTimer } from "./timer";
import { openDocument, openTimeReport, projectById } from "../../workspace/workspace";
import { IconStop } from "../../ui/icons";

export function TimerIndicator() {
  // A timer for time not on a card may have been started or stopped on another device
  onMount(() => void syncFreeTimer());
  const onFocus = () => void syncFreeTimer();
  window.addEventListener("focus", onFocus);
  onCleanup(() => window.removeEventListener("focus", onFocus));

  return (
    <Show when={activeTimer()}>
      {(t) => (
        <div class="timer-indicator">
          <button
            class="timer-indicator-info"
            title={t().free ? "Open the project's time report" : "Open card"}
            onClick={async () => {
              const timer = t();
              if (timer.free || !timer.docId || !timer.cardId) return openTimeReport(timer.projectId);
              await openDocument(timer.projectId, timer.docId);
              setOpenCardId(timer.cardId);
            }}
          >
            <span class="timer-indicator-dot" />
            <span class="timer-indicator-text">
              <strong>{t().free ? t().free!.activity || t().free!.category : t().cardTitle}</strong>
              <small>{t().free ? [t().free!.activity && t().free!.category, projectById(t().projectId)?.name].filter(Boolean).join(" · ") : t().docName}</small>
            </span>
            <span class="timer-indicator-clock">{formatClock(now() - t().startedAt)}</span>
          </button>
          <button class="timer-indicator-stop" title="Stop timer" onClick={() => stopTimer()}>
            <IconStop />
          </button>
        </div>
      )}
    </Show>
  );
}
