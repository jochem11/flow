// The ways into time from the sidebar: a "Time" row under each project on the
// server (its quick overview, and + to log time), and "Track time" at the bottom
// when no timer runs (log or time work in any project you may change).

import { createSignal, Show } from "solid-js";
import { roleCanEdit } from "../../core/roles";
import type { Project } from "../../core/types";
import { IconClock, IconPlus } from "../../ui/icons";
import { activeTimer } from "../../boards/kanban/timer";
import { BUILT_IN } from "../../templates";
import { Row } from "../Sidebar";
import { createDocument, openTimeReport, projects, view } from "../workspace";
import { LogTimeDialog } from "./LogTime";

/** A new report board with the time of the project: totals, a chart, per person, each session */
export function newTimeReport(projectId: string) {
  const t = BUILT_IN.find((b) => b.id === "time-report")!;
  return createDocument(projectId, null, "report", { name: t.name, content: t.make() });
}

/** The "Time" row of a project on the server */
export function TimeNode(p: { project: Project; depth: number }) {
  const [logging, setLogging] = createSignal(false);
  const active = () => {
    const v = view();
    return v.type === "time" && v.projectId === p.project.id;
  };
  return (
    <>
      <Row
        key={`time:${p.project.id}`}
        depth={p.depth}
        active={active()}
        onClick={() => void openTimeReport(p.project.id)}
        icon={<IconClock />}
        name="Time"
        title="The time spent in the project"
        actions={
          <Show when={roleCanEdit(p.project.role)}>
            <button class="icon-btn small" title="Log time: research, a meeting, a review" onClick={() => setLogging(true)}>
              <IconPlus />
            </button>
          </Show>
        }
      />
      <Show when={logging()}>
        <LogTimeDialog projectId={p.project.id} onClose={() => setLogging(false)} />
      </Show>
    </>
  );
}

/** At the bottom of the sidebar while no timer runs: log time or start a timer, in any project */
export function TrackTimeButton() {
  const [logging, setLogging] = createSignal<string | null>(null);
  const choices = () => projects().filter((x) => x.role && roleCanEdit(x.role));
  /** The project you are in, else the first you may log in */
  const current = () => {
    const v = view();
    const here = v.type === "empty" ? undefined : choices().find((x) => x.id === v.projectId);
    return (here ?? choices()[0])?.id;
  };
  return (
    <Show when={!activeTimer() && current()}>
      {(id) => (
        <>
          <button class="track-time" title="Log time, or start a timer, for work that is not a card" onClick={() => setLogging(id())}>
            <IconClock />
            <span>Track time</span>
          </button>
          <Show when={logging()}>{(pid) => <LogTimeDialog projectId={pid()} pickProject onClose={() => setLogging(null)} />}</Show>
        </>
      )}
    </Show>
  );
}
