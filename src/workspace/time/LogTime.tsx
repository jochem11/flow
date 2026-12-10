// Logging time that is not on a kanban card: research, a meeting, a review.
// What it was, what kind of work, optionally the board it was about, and when;
// or start a timer for it. Also changes or removes a session logged before.

import { createResource, createSignal, For, Show } from "solid-js";
import { errMsg } from "../../core/api";
import { toast } from "../../core/toast";
import { roleCanEdit } from "../../core/roles";
import { get } from "../../core/server";
import type { TimeEntryRow, TimeReport } from "../../core/types";
import { Dialog } from "../../ui/Dialog";
import { forgetFreeTimer, startFreeTimer, syncFreeTimer } from "../../boards/kanban/timer";
import { docsOf, projects } from "../workspace";
import { categorySuggestions, changeTime, deleteTime, logTime } from "./freeTime";
import { dayKey, startOfDay } from "./sums";

const pad = (n: number) => String(n).padStart(2, "0");
const timeField = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** A date field and a time field together, as ms (local time) */
const join = (date: string, time: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
};
/** Now, rounded down to a quarter of an hour */
const quarter = (t: number) => t - (t % (15 * 60_000));

export function LogTimeDialog(p: {
  /** The project to log in (with `pickProject`: the one picked first) */
  projectId: string;
  /** Lets the project be chosen: the projects on the server you may change */
  pickProject?: boolean;
  /** The categories the project uses (none: read from the server) */
  categories?: string[];
  /** A session to change; none: a new one */
  entry?: TimeEntryRow;
  onClose: () => void;
}) {
  const e = p.entry;
  const running = !!e && e.endedAt == null;
  const end0 = e?.endedAt ?? quarter(Date.now());
  const start0 = e?.startedAt ?? end0 - 3_600_000;
  const [project, setProject] = createSignal(p.projectId);
  const choices = () => projects().filter((x) => x.role && roleCanEdit(x.role)).sort((a, b) => a.name.localeCompare(b.name));
  const [loaded] = createResource(
    () => (p.categories ? null : project()),
    // An empty period: only the categories the project uses
    (id) => get<TimeReport>(`/projects/${id}/time?from=0&to=1`).then((r) => r.categories),
  );
  const categories = () => p.categories ?? loaded() ?? [];
  const [activity, setActivity] = createSignal(e?.activity ?? "");
  const [category, setCategory] = createSignal(e?.category ?? "");
  const [board, setBoard] = createSignal(e?.boardId ?? "");
  const [date, setDate] = createSignal(dayKey(start0));
  const [from, setFrom] = createSignal(timeField(start0));
  const [to, setTo] = createSignal(timeField(end0));
  const [busy, setBusy] = createSignal(false);
  const boards = () => [...docsOf(project())].sort((a, b) => a.name.localeCompare(b.name));
  const what = () => ({ activity: activity().trim(), category: category().trim(), documentId: board() || null });
  const filled = () => !!(activity().trim() || category().trim());

  /** Start and end; an end before the start is the next morning (worked past midnight) */
  const span = () => {
    const start = join(date(), from());
    let end = join(date(), to());
    if (end <= start) end = join(dayKey(startOfDay(start) + 36 * 3_600_000), to());
    return { start, end };
  };
  const hours = () => {
    const { start, end } = span();
    const m = Math.round((end - start) / 60_000);
    return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
  };

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
      p.onClose();
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      if (running) {
        await changeTime(e!.id, { ...what(), startedAt: join(date(), from()), endedAt: null });
        await syncFreeTimer();
      } else {
        const { start, end } = span();
        await (e ? changeTime(e.id, { ...what(), startedAt: start, endedAt: end }) : logTime(project(), { ...what(), startedAt: start, endedAt: end }));
      }
    });
  const remove = () =>
    run(async () => {
      await deleteTime(e!.id);
      forgetFreeTimer(e!.id);
    });

  return (
    <Dialog title={e ? "Logged time" : "Log time"} onClose={p.onClose}>
      <form
        class="log-time"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (filled()) void save();
        }}
      >
        <p class="log-time-hint">For work that is not a card on a board: research, a meeting, a review. Time on a card is logged on the card.</p>
        <Show when={p.pickProject && !e}>
          <label>
            <span>Project</span>
            <select
              class="panel-field"
              onChange={(ev) => {
                setProject(ev.currentTarget.value);
                setBoard("");
              }}
            >
              <For each={choices()}>
                {(x) => (
                  <option value={x.id} selected={x.id === project()}>
                    {x.name}
                  </option>
                )}
              </For>
            </select>
          </label>
        </Show>
        <label>
          <span>What did you do?</span>
          <input class="panel-field" value={activity()} placeholder="Compared payment providers" autofocus onInput={(ev) => setActivity(ev.currentTarget.value)} />
        </label>
        <div class="log-time-row">
          <label>
            <span>Category</span>
            <input class="panel-field" list="log-time-categories" value={category()} placeholder="Research" onInput={(ev) => setCategory(ev.currentTarget.value)} />
            <datalist id="log-time-categories">
              <For each={categorySuggestions(categories())}>{(c) => <option value={c} />}</For>
            </datalist>
          </label>
          <label>
            <span>About a board (optional)</span>
            <select class="panel-field" onChange={(ev) => setBoard(ev.currentTarget.value)}>
              <option value="" selected={!board()}>
                No board
              </option>
              <For each={boards()}>
                {(d) => (
                  <option value={d.id} selected={d.id === board()}>
                    {d.name}
                  </option>
                )}
              </For>
            </select>
          </label>
        </div>
        <div class="log-time-row log-time-when">
          <label>
            <span>Date</span>
            <input class="panel-field" type="date" value={date()} onInput={(ev) => ev.currentTarget.value && setDate(ev.currentTarget.value)} />
          </label>
          <label>
            <span>From</span>
            <input class="panel-field" type="time" value={from()} onInput={(ev) => ev.currentTarget.value && setFrom(ev.currentTarget.value)} />
          </label>
          <Show
            when={!running}
            fallback={
              <p class="log-time-running">
                <span class="timer-indicator-dot" /> Running: stop it in the sidebar
              </p>
            }
          >
            <label>
              <span>To</span>
              <input class="panel-field" type="time" value={to()} onInput={(ev) => ev.currentTarget.value && setTo(ev.currentTarget.value)} />
            </label>
            <span class="log-time-hours">{hours()}</span>
          </Show>
        </div>
        <div class="log-time-actions">
          <Show when={e}>
            <button type="button" class="text-btn danger" disabled={busy()} onClick={() => void remove()}>
              Delete
            </button>
          </Show>
          <span class="spacer" />
          <button type="button" class="text-btn" onClick={p.onClose}>
            Cancel
          </button>
          <Show when={!e}>
            <button
              type="button"
              class="text-btn"
              title="Start a timer for this now (it stops any other timer)"
              disabled={busy() || !filled()}
              onClick={() => void run(() => startFreeTimer(project(), what()))}
            >
              Start timer
            </button>
          </Show>
          <button type="submit" class="text-btn primary" disabled={busy() || !filled()} title={filled() ? undefined : "Say what it was, or pick a category"}>
            {e ? "Save" : "Log time"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
