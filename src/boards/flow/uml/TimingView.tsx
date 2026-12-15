// A timing diagram block on the board (drawn as the SVG export draws it, timing.ts),
// and the dialog to change it: its lifelines, their states, and when each goes into which.

import { createSignal, For, Index, Show } from "solid-js";
import type { FlowNode, TimingData, TimingLane } from "../../../core/types";
import { Dialog } from "../../../ui/Dialog";
import { IconTrash } from "../../../ui/icons";
import { board, checkpoint, resizeNode, setNodeText, setNodeTextLive, setTiming, uid } from "../store";
import { AXIS_H, NAME_W, parseStates, statesText, timeLabel, timingLayout, TOP } from "./timing";

export function TimingBody(p: { node: FlowNode }) {
  const geom = () => (p.node.timing ? timingLayout(p.node.timing, p.node.w, p.node.h) : null);
  const title = () => `sd ${p.node.text.trim()}`.trim();
  return (
    <div class="node-body timing-body">
      <svg class="timing-svg" width={p.node.w} height={p.node.h} aria-hidden="true">
        <polygon class="timing-tag" points={`0,0 ${title().length * 7 + 30},0 ${title().length * 7 + 30},14 ${title().length * 7 + 22},24 0,24`} />
        <text class="timing-title" x="9" y="16.5">
          {title()}
        </text>
        <Show when={geom()}>
          {(g) => (
            <>
              <For each={g().lanes}>
                {(lane, i) => (
                  <>
                    <Show when={i() > 0}>
                      <line class="timing-rule" x1="0" y1={lane.top} x2={p.node.w} y2={lane.top} />
                    </Show>
                    <foreignObject x="6" y={lane.top} width={NAME_W - 12} height={lane.height}>
                      <div class="timing-name">{p.node.timing!.lanes[i()]?.name}</div>
                    </foreignObject>
                    <For each={lane.rows}>
                      {(r) => (
                        <>
                          <text class="timing-state" x={g().x0 - 10} y={r.y + 4}>
                            {r.state}
                          </text>
                          <line class="timing-grid" x1={g().x0} y1={r.y} x2={g().x1} y2={r.y} />
                        </>
                      )}
                    </For>
                    <Show when={lane.points.length > 1}>
                      <polyline class="timing-line" points={lane.points.map(([x, y]) => `${x},${y}`).join(" ")} />
                    </Show>
                  </>
                )}
              </For>
              <line class="timing-rule" x1={NAME_W} y1={TOP} x2={NAME_W} y2={g().axisY} />
              <line class="timing-rule" x1={g().x0} y1={g().axisY} x2={g().x1} y2={g().axisY} />
              <For each={g().ticks}>
                {(t) => (
                  <>
                    <line class="timing-rule" x1={t.x} y1={g().axisY} x2={t.x} y2={g().axisY + 5} />
                    <text class="timing-tick" x={t.x} y={g().axisY + 18}>
                      {timeLabel(t.value)}
                    </text>
                  </>
                )}
              </For>
              <Show when={p.node.timing!.unit.trim()}>
                <text class="timing-state" x={g().x0 - 10} y={g().axisY + 18}>
                  time ({p.node.timing!.unit.trim()})
                </text>
              </Show>
            </>
          )}
        </Show>
      </svg>
    </div>
  );
}

/** The timing block whose dialog is open */
const [editing, setEditing] = createSignal<string | null>(null);
export const editTiming = (id: string) => setEditing(id);

/** Mounted once with the board: the dialog of the timing block being changed */
export function TimingDialogHost() {
  const node = () => board.nodes.find((n) => n.id === editing() && n.kind === "timing");
  return (
    <Show when={node()} keyed>
      {(n) => <TimingDialog id={n.id} onClose={() => setEditing(null)} />}
    </Show>
  );
}

function TimingDialog(p: { id: string; onClose: () => void }) {
  const node = () => board.nodes.find((n) => n.id === p.id)!;
  const data = (): TimingData => node()?.timing ?? { unit: "s", end: 10, lanes: [] };
  /** A change, while typing: one undo step per field (taken when it gets the focus) */
  const set = (changes: Partial<TimingData>) => setTiming(p.id, { ...data(), ...changes });
  const setLane = (id: string, changes: Partial<TimingLane>) => set({ lanes: data().lanes.map((l) => (l.id === id ? { ...l, ...changes } : l)) });
  const laneIds = () => data().lanes.map((l) => l.id);
  const laneOf = (id: string) => data().lanes.find((l) => l.id === id);
  /** New state names: a state renamed in place keeps its changes */
  const setStates = (lane: TimingLane, text: string) => {
    const next = parseStates(text);
    const renamed = next.length === lane.states.length ? new Map(lane.states.map((s, i) => [s, next[i]])) : new Map<string, string>();
    setLane(lane.id, { states: next, changes: lane.changes.map((c) => ({ ...c, state: renamed.get(c.state) ?? c.state })) });
  };
  const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : fallback);
  return (
    <Dialog title="Timing diagram" onClose={p.onClose}>
      <div class="timing-dialog">
        <div class="timing-fields">
          <label>
            Name
            <input class="panel-field" value={node()?.text ?? ""} placeholder="Login" onInput={(e) => setNodeTextLive(p.id, e.currentTarget.value)} onChange={(e) => setNodeText(p.id, e.currentTarget.value)} />
          </label>
          <label>
            Unit
            <input class="panel-field timing-unit" value={data().unit} placeholder="s" onFocus={checkpoint} onInput={(e) => set({ unit: e.currentTarget.value })} />
          </label>
          <label>
            Ends at
            <input class="panel-field timing-num" type="number" min="0" value={data().end} onFocus={checkpoint} onChange={(e) => set({ end: Math.max(0.001, num(e.currentTarget.value, data().end)) })} />
          </label>
        </div>
        <For each={laneIds()}>
          {(id) => {
            const lane = () => laneOf(id)!;
            return (
              <Show when={laneOf(id)}>
                <section class="timing-lane panel">
                  <div class="timing-fields">
                    <label>
                      Lifeline
                      <input class="panel-field" value={lane().name} placeholder=":Server" onFocus={checkpoint} onInput={(e) => setLane(id, { name: e.currentTarget.value })} />
                    </label>
                    <label class="grow">
                      States, top to bottom
                      <input class="panel-field" value={statesText(lane())} placeholder="Busy, Idle" onFocus={checkpoint} onChange={(e) => setStates(lane(), e.currentTarget.value)} />
                    </label>
                    <button
                      class="icon-btn small"
                      title="Remove this lifeline"
                      onClick={() => {
                        checkpoint();
                        set({ lanes: data().lanes.filter((l) => l.id !== id) });
                      }}
                    >
                      <IconTrash />
                    </button>
                  </div>
                  <table class="timing-table">
                    <thead>
                      <tr>
                        <th>At ({data().unit || "time"})</th>
                        <th>Goes into</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      <Index each={lane().changes}>
                        {(c, i) => (
                          <tr>
                            <td>
                              <input
                                class="panel-field timing-num"
                                type="number"
                                value={c().at}
                                aria-label="At"
                                onFocus={checkpoint}
                                onChange={(e) => setLane(id, { changes: lane().changes.map((x, j) => (j === i ? { ...x, at: num(e.currentTarget.value, x.at) } : x)) })}
                              />
                            </td>
                            <td>
                              <select
                                class="panel-field"
                                aria-label="State"
                                onFocus={checkpoint}
                                onChange={(e) => setLane(id, { changes: lane().changes.map((x, j) => (j === i ? { ...x, state: e.currentTarget.value } : x)) })}
                              >
                                <Show when={!lane().states.includes(c().state)}>
                                  <option selected>{c().state}</option>
                                </Show>
                                <For each={lane().states}>{(s) => <option selected={s === c().state}>{s}</option>}</For>
                              </select>
                            </td>
                            <td>
                              <button
                                class="icon-btn small"
                                title="Remove this change"
                                onClick={() => {
                                  checkpoint();
                                  setLane(id, { changes: lane().changes.filter((_, j) => j !== i) });
                                }}
                              >
                                <IconTrash />
                              </button>
                            </td>
                          </tr>
                        )}
                      </Index>
                    </tbody>
                  </table>
                  <button
                    class="text-btn"
                    disabled={!lane().states.length}
                    onClick={() => {
                      checkpoint();
                      const last = [...lane().changes].sort((a, b) => a.at - b.at).pop();
                      const at = last ? Math.min(data().end, last.at + Math.max(1, Math.round(data().end / 10))) : 0;
                      const state = lane().states.find((s) => s !== last?.state) ?? lane().states[0];
                      setLane(id, { changes: [...lane().changes, { at, state }] });
                    }}
                  >
                    + Change
                  </button>
                </section>
              </Show>
            );
          }}
        </For>
        <button
          class="text-btn"
          onClick={() => {
            checkpoint();
            // The block grows by a lane, so the others keep their room
            const n = node();
            const lane = Math.max(80, (n.h - TOP - AXIS_H) / Math.max(data().lanes.length, 1));
            set({ lanes: [...data().lanes, { id: uid(), name: "", states: ["On", "Off"], changes: [{ at: 0, state: "Off" }] }] });
            resizeNode(p.id, n.w, Math.round(n.h + lane));
          }}
        >
          + Lifeline
        </button>
        <p class="import-note">Sorted by time on the board; the first change is where a lifeline starts.</p>
      </div>
    </Dialog>
  );
}
