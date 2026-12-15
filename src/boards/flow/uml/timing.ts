// A timing diagram block: per lifeline its states, and a line stepping between them
// over one time axis. Pure: where everything goes (as the SVG export draws it,
// crates/flow-core/src/timing.rs), what is wrong with it, and a starting point.

import type { TimingData, TimingLane } from "../../../core/types";

/** The row with the block's name tag */
export const TOP = 32;
/** The column with the lifelines' names */
export const NAME_W = 96;
/** The column with each lifeline's states */
export const STATE_W = 92;
/** The time axis under the lanes */
export const AXIS_H = 30;
/** Room right of the last tick */
export const RIGHT = 20;
/** Space above the top state and below the bottom one in a lane */
const LANE_PAD = 12;

export interface LaneGeom {
  top: number;
  height: number;
  rows: { state: string; y: number }[];
  /** The step line, from the first change to the end of the axis */
  points: [number, number][];
}

export interface TimingGeom {
  x0: number;
  x1: number;
  axisY: number;
  lanes: LaneGeom[];
  ticks: { x: number; value: number }[];
}

/** A round step between ticks: about eight of them over the axis */
export function niceStep(end: number): number {
  if (!(end > 0) || !Number.isFinite(end)) return 1;
  const raw = end / 8;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw - 1e-12) ?? 10 * pow;
}

/** A time as the axis shows it: no trailing zeros */
export const timeLabel = (v: number) => String(Math.round(v * 1e6) / 1e6);

export function timingLayout(t: TimingData, w: number, h: number): TimingGeom {
  const end = t.end > 0 ? t.end : 1;
  const x0 = NAME_W + STATE_W;
  const x1 = Math.max(w - RIGHT, x0 + 10);
  const axisY = h - AXIS_H;
  const xAt = (at: number) => x0 + (Math.min(Math.max(at, 0), end) / end) * (x1 - x0);
  const laneH = (axisY - TOP) / Math.max(t.lanes.length, 1);
  const lanes = t.lanes.map((lane, i): LaneGeom => {
    const top = TOP + i * laneH;
    const row = (laneH - 2 * LANE_PAD) / Math.max(lane.states.length, 1);
    const rows = lane.states.map((state, j) => ({ state, y: top + LANE_PAD + (j + 0.5) * row }));
    const yOf = (state: string) => rows.find((r) => r.state === state)?.y;
    const changes = lane.changes.filter((c) => yOf(c.state) != null).sort((a, b) => a.at - b.at);
    const points: [number, number][] = [];
    let last: number | undefined;
    for (const c of changes) {
      const [x, y] = [xAt(c.at), yOf(c.state)!];
      if (last != null) points.push([x, last]);
      points.push([x, y]);
      last = y;
    }
    if (last != null) points.push([x1, last]);
    return { top, height: laneH, rows, points };
  });
  const step = niceStep(end);
  const ticks: TimingGeom["ticks"] = [];
  for (let i = 0; i * step <= end + 1e-9; i++) ticks.push({ x: xAt(i * step), value: i * step });
  return { x0, x1, axisY, lanes, ticks };
}

/** What is likely wrong: a change to a state the lifeline does not have, or outside the axis */
export function timingProblems(t: TimingData): string[] {
  const out: string[] = [];
  if (!t.lanes.length) out.push("The timing diagram has no lifelines yet");
  for (const lane of t.lanes) {
    const who = lane.name.trim() ? `“${lane.name.trim()}”` : "A lifeline";
    if (!lane.states.length) out.push(`${who} has no states`);
    else if (!lane.changes.length) out.push(`${who} never says which state it is in`);
    for (const c of lane.changes) {
      if (!lane.states.includes(c.state)) out.push(`${who} goes into “${c.state}” at ${timeLabel(c.at)}, a state it does not have`);
      if (c.at < 0 || c.at > t.end) out.push(`${who} changes at ${timeLabel(c.at)}, outside the axis (0 to ${timeLabel(t.end)})`);
    }
  }
  return out;
}

/** A lifeline's states typed as one line: "Idle, Busy" (top to bottom) */
export const statesText = (lane: TimingLane) => lane.states.join(", ");
export const parseStates = (text: string) => [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];

/** A new timing block's content: two lifelines to change */
export function starterTiming(id: () => string): TimingData {
  return {
    unit: "s",
    end: 10,
    lanes: [
      { id: id(), name: "User", states: ["Busy", "Idle"], changes: [{ at: 0, state: "Idle" }, { at: 3, state: "Busy" }, { at: 7, state: "Idle" }] },
      { id: id(), name: "System", states: ["Working", "Waiting"], changes: [{ at: 0, state: "Waiting" }, { at: 4, state: "Working" }, { at: 6, state: "Waiting" }] },
    ],
  };
}
